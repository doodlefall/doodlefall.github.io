// Heat and fire, the sums (docs/fire-and-materials.md, stage 1): how much heat a body holds, how thick it is and
// how much surface it has, how much of it is open to the air, and finding what is near a fire. materials.js
// keeps the state (what burns, what is hot) and runs the step; this module only measures and finds.
//
// Heat is a temperature: 0 is the room, 1 about 1,000 °C. What a body holds is its heat times its heat store,
// mass times the material's specific heat, counted in 40x40 blocks of wood (heatStoreOf).
import { engine } from '../core/engine.js';
import { SKIN_BURNS } from '../matter/tables.js';

export const DT = 2 / 60; // seconds a materials tick stands for (it runs every second physics step)

// ---- Size --------------------------------------------------------------------------------------------
const PANE = 12; // px: a body too odd to measure counts as this thick
const BLOCK = 1600; // px²: a 40x40 block, the unit sizes are counted in
const WOOD_STORE = 0.4 * 1.7; // wood's density x specific heat: a 40x40 block of wood holds 1
// A stretch of terrain ground is one body however long it is: it takes heat like the patch of it that is
// near the heat, no more than this many blocks of wood (it doesn't pass heat on either: materials.js)
const TERRAIN_STORE = 6;

// A body keeps its shape (or is scaled as a whole: scaleThickness), so this is worked out once: kept on its
// customMeta (fireThick) with the body's id (fireThickOf), as a piece broken off it starts with a copy of its meta;
// a body with no meta, in a WeakMap. (The fire model asks thousands of times a tick in a burning heap: a WeakMap
// look-up costs more than the sum.)
const thicknesses = new WeakMap();

// How thick a body is, about: a stroke's own thickness, otherwise its area over its longest span (a 200x12
// pane: 12, a 40x40 block: 28)
export function thicknessOf(b, keep = true) {
    const meta = b.customMeta;
    if (meta && meta.isStroke && meta.thickness) return meta.thickness;
    if (b.circleRadius) return b.circleRadius * 1.6;
    if (meta && meta.fireThickOf === b.id) return meta.fireThick;
    let thick = meta ? undefined : thicknesses.get(b);
    if (thick === undefined) {
        // The longest span is a diagonal of the box around it, near enough (measured unturned)
        const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
        const cos = Math.cos(-b.angle);
        const sin = Math.sin(-b.angle);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const part of parts) {
            for (const v of part.vertices) {
                const x = (v.x - b.position.x) * cos - (v.y - b.position.y) * sin;
                const y = (v.x - b.position.x) * sin + (v.y - b.position.y) * cos;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
        const span = Math.hypot(maxX - minX, maxY - minY);
        thick = span > 0 ? b.area / span : PANE;
        if (!keep) return thick;
        if (meta) {
            meta.fireThick = thick;
            meta.fireThickOf = b.id;
        } else thicknesses.set(b, thick);
    }
    return thick;
}

// b has been made k times as wide about its middle (burning.js scaleBody: a burning body shrinking, acid eating
// it, glass melting): its thickness goes with it. (A stroke's own thickness and a circle's radius are scaled with
// the body.)
export function scaleThickness(b, k) {
    const meta = b.customMeta;
    if (meta) {
        if (meta.fireThickOf === b.id) meta.fireThick *= k;
    } else if (thicknesses.has(b)) thicknesses.set(b, thicknesses.get(b) * k);
}

// Its outline's length, about: a strip as long as its area over its thickness (a 16 px square: 68, its true
// outline 64)
export function surfaceOf(b) {
    if (b.customMeta && b.customMeta.terrain) return 4 * sideOf(b); // (the patch of it near the heat)
    const t = thicknessOf(b);
    return 2 * (b.area / t + t);
}

// How long one side of it is, about: two things touch along at most the smaller one's side
export function sideOf(b) {
    return Math.sqrt(b.customMeta && b.customMeta.terrain ? Math.min(b.area, TERRAIN_STORE * BLOCK) : b.area);
}

// A thick piece of something that chars heats, lights, burns and cools by its skin: wood conducts so little that
// past a few cm its inside plays no part in how soon its surface gets hot (a beam lights about as soon as a log
// does). Past THICK_FROM px a piece of these counts as a skin SKIN px deep (heatStoreOf, materials.js cookShare;
// burning.js burns it back from the surface). Pieces up to THICK_FROM are unchanged.
export const THICK_FROM = 48;
const SKIN = THICK_FROM / 2;
const CHARS = SKIN_BURNS; // (the kinds with skinBurns: wood, coal and charcoal)
export function chars(b) {
    return !!(b.customMeta && CHARS.has(b.customMeta.material));
}

// The heat a body holds at heat 1, in 40x40 blocks of wood: its mass times its material's specific heat. No
// cap but for terrain ground and thick pieces of what chars (their skin): a big stone takes long to heat and stays
// hot long after, a pebble cools at once.
export function heatStoreOf(b, mat) {
    // (no piece thinner than its area allows for: area/span <= sqrt(area / 2). Measured without being kept, so
    // when a body's thickness is first kept stays as it was: what is kept is scaled as it burns, not measured again)
    // A thick thing burning holds its fire's heat in its skin. Not yet lit, it holds heat all through: its cells
    // (grid.js) keep the heat where it went in.
    let area = b.area;
    if (area > 2 * THICK_FROM * THICK_FROM && chars(b) && !b.circleRadius && b.customMeta.burning && !b._grid) {
        const t = thicknessOf(b, false);
        if (t > THICK_FROM) area = Math.min(area, 2 * (area / t + t) * SKIN);
    }
    const store = (area / BLOCK) * (mat.density * mat.specificHeat) / WOOD_STORE;
    return b.customMeta && b.customMeta.terrain ? Math.min(TERRAIN_STORE, store) : store;
}


// ---- Gravity -----------------------------------------------------------------------------------------
// Which way is up, along the axis gravity mostly pulls on: { vertical, up } with up -1 (towards smaller y) or
// +1, or null with no gravity. Hot air rises this way.
export function upward() {
    const g = engine.gravity;
    if (!g.x && !g.y) return null;
    const vertical = Math.abs(g.y) >= Math.abs(g.x);
    return { vertical, up: -Math.sign(vertical ? g.y : g.x) };
}

// ---- Finding what is near: a grid of bodies by their bounds -------------------------------------------
// The grid keeps each body's place in the list it was filed from, so the caller can keep what it works out per
// body in arrays (nothing is written on the bodies themselves: new fields on a body slow the physics' own code).
// The cells are an array over the box the bodies lie in (cell by cell, each cell's bodies in the order filed: a
// look-up is an index, not a hash), or, for bodies strewn too far apart for that, a map.
const CELL = 40; // px
const WIDE = 256; // a body over more cells than this (a stretch of ground) is kept on a list of its own
const DENSE_MOST = 1 << 16; // cells in the array at most (a world of 1600x900 px has 900)
const cells = new Map();
const wide = [];
let filed = [];
let seen = new Int32Array(1024);
let stamp = 0;
let dense = false;
let gx0 = 0, gy0 = 0, gw = 0, gh = 0; // the array's first cell and its size, in cells
let cellStart = new Int32Array(1024); // where each cell's bodies start in cellBodies (one more: the end)
let cellBodies = new Int32Array(1024);
let span = new Float64Array(4096); // each body's cells as filed: x0, x1, y0, y1 (x0 > x1: on the wide list)

const keyOf = (cx, cy) => cx * 100003 + cy;

// Files the bodies in the grid (anew each time)
export function fileBodies(list) {
    cells.clear();
    wide.length = 0;
    filed = list;
    const n = list.length;
    if (seen.length < n) seen = new Int32Array(n * 2);
    seen.fill(0, 0, n);
    stamp = 0;
    if (span.length < n * 4) span = new Float64Array(n * 8);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let entries = 0;
    for (let i = 0; i < n; i++) {
        const bb = list[i].bounds;
        const x0 = Math.floor(bb.min.x / CELL), x1 = Math.floor(bb.max.x / CELL);
        const y0 = Math.floor(bb.min.y / CELL), y1 = Math.floor(bb.max.y / CELL);
        const o = i * 4;
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > WIDE) {
            wide.push(i);
            span[o] = 1;
            span[o + 1] = 0;
            continue;
        }
        span[o] = x0;
        span[o + 1] = x1;
        span[o + 2] = y0;
        span[o + 3] = y1;
        entries += (x1 - x0 + 1) * (y1 - y0 + 1);
        if (x0 < minX) minX = x0;
        if (x1 > maxX) maxX = x1;
        if (y0 < minY) minY = y0;
        if (y1 > maxY) maxY = y1;
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    dense = entries > 0 && w * h <= DENSE_MOST;
    if (dense) {
        gx0 = minX;
        gy0 = minY;
        gw = w;
        gh = h;
        const count = w * h;
        if (cellStart.length < count + 1) cellStart = new Int32Array((count + 1) * 2);
        cellStart.fill(0, 0, count + 1);
        if (cellBodies.length < entries) cellBodies = new Int32Array(entries * 2);
        // How many in each cell, then where each cell ends, then the bodies in their cells: filled from the last
        // body back, each cell's end moving down to its start, so each cell lists its bodies in the order filed
        // and cellStart[c] ends where cell c starts (cellStart[c + 1]: where it ends)
        for (let i = 0; i < n; i++) {
            const o = i * 4;
            if (span[o] > span[o + 1]) continue;
            for (let cy = span[o + 2]; cy <= span[o + 3]; cy++) {
                const row = (cy - gy0) * gw - gx0;
                for (let cx = span[o]; cx <= span[o + 1]; cx++) cellStart[row + cx]++;
            }
        }
        for (let c = 1; c < count; c++) cellStart[c] += cellStart[c - 1];
        cellStart[count] = entries;
        for (let i = n - 1; i >= 0; i--) {
            const o = i * 4;
            if (span[o] > span[o + 1]) continue;
            for (let cy = span[o + 2]; cy <= span[o + 3]; cy++) {
                const row = (cy - gy0) * gw - gx0;
                for (let cx = span[o]; cx <= span[o + 1]; cx++) cellBodies[--cellStart[row + cx]] = i;
            }
        }
        return;
    }
    for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (span[o] > span[o + 1]) continue;
        for (let cx = span[o]; cx <= span[o + 1]; cx++) {
            for (let cy = span[o + 2]; cy <= span[o + 3]; cy++) {
                const k = keyOf(cx, cy);
                const cell = cells.get(k);
                if (cell) cell.push(i);
                else cells.set(k, [i]);
            }
        }
    }
}

// The filed bodies whose bounds may come within the box x0..x1, y0..y1, each once: their places in the list filed
// are in nearList[0 .. the count returned]. (A list rather than a function called for each: the fire model goes
// over the bodies near every fire and every hot thing, thousands a tick in a burning heap.)
export let nearList = new Int32Array(256);
let nearCount = 0;

function noteNear(i) {
    if (seen[i] === stamp) return;
    seen[i] = stamp;
    if (nearCount === nearList.length) {
        const grown = new Int32Array(nearList.length * 2);
        grown.set(nearList);
        nearList = grown;
    }
    nearList[nearCount++] = i;
}

export function gatherNear(x0, y0, x1, y1) {
    stamp++;
    nearCount = 0;
    let cx0 = Math.floor(x0 / CELL), cx1 = Math.floor(x1 / CELL);
    let cy0 = Math.floor(y0 / CELL), cy1 = Math.floor(y1 / CELL);
    if (dense) {
        if (cx0 < gx0) cx0 = gx0;
        if (cy0 < gy0) cy0 = gy0;
        if (cx1 > gx0 + gw - 1) cx1 = gx0 + gw - 1;
        if (cy1 > gy0 + gh - 1) cy1 = gy0 + gh - 1;
        for (let cy = cy0; cy <= cy1; cy++) {
            const row = (cy - gy0) * gw - gx0;
            for (let cx = cx0; cx <= cx1; cx++) {
                const c = row + cx;
                for (let n = cellStart[c], end = cellStart[c + 1]; n < end; n++) noteNear(cellBodies[n]);
            }
        }
    } else {
        for (let cx = cx0; cx <= cx1; cx++) {
            for (let cy = cy0; cy <= cy1; cy++) {
                const cell = cells.get(keyOf(cx, cy));
                if (!cell) continue;
                for (let n = 0; n < cell.length; n++) noteNear(cell[n]);
            }
        }
    }
    for (let n = 0; n < wide.length; n++) {
        const bb = filed[wide[n]].bounds;
        if (bb.max.x >= x0 && bb.min.x <= x1 && bb.max.y >= y0 && bb.min.y <= y1) noteNear(wide[n]);
    }
    return nearCount;
}

// The gap between a box and a body's bounds (0 when they overlap)
export function boxGap(x0, y0, x1, y1, bb) {
    const dx = Math.max(0, bb.min.x - x1, x0 - bb.max.x);
    const dy = Math.max(0, bb.min.y - y1, y0 - bb.max.y);
    return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : dx + dy;
}

// ---- Fires as a whole ---------------------------------------------------------------------------------
// Burning bodies are gathered in cells of FIRE_CELL px; cells that touch (side or corner) make one fire. A fire's
// size is how much of it burns: the area of its bodies, each by how strongly it burns (fireSize). Returns the
// cells: { size, heat (the cell's bodies' heat, by their size), x0, y0, x1, y1 (their bounds), fire (the size of
// the whole fire the cell is part of) }, and sets around (a Map) to each burning body's fire's size.
export const FIRE_CELL = 40; // px (plumeAt is the same all over a cell: physics/sparks.js keeps it by the cell)
const fireCells = new Map();
const cellList = [];

function rootOf(c) {
    while (c.parent !== c) {
        c.parent = c.parent.parent;
        c = c.parent;
    }
    return c;
}

export function gatherFires(burning, around) {
    around.clear();
    fireCells.clear();
    cellList.length = 0;
    for (const b of burning) {
        const meta = b.customMeta;
        const size = meta.fireSize || 0;
        const cx = Math.floor(b.position.x / FIRE_CELL);
        const cy = Math.floor(b.position.y / FIRE_CELL);
        const k = keyOf(cx, cy);
        let c = fireCells.get(k);
        const bb = b.bounds;
        if (!c) {
            c = { cx, cy, size: 0, heatSum: 0, heat: 0, x0: bb.min.x, y0: bb.min.y, x1: bb.max.x, y1: bb.max.y, fire: 0, parent: null, bodies: [] };
            c.parent = c;
            fireCells.set(k, c);
            cellList.push(c);
        }
        c.size += size;
        c.heatSum += (meta.heat || 0) * Math.max(1, size);
        c.heat += Math.max(1, size); // (the weights, for now)
        if (bb.min.x < c.x0) c.x0 = bb.min.x;
        if (bb.min.y < c.y0) c.y0 = bb.min.y;
        if (bb.max.x > c.x1) c.x1 = bb.max.x;
        if (bb.max.y > c.y1) c.y1 = bb.max.y;
        c.bodies.push(b);
    }
    for (const c of cellList) {
        c.heat = c.heatSum / c.heat;
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (!dx && !dy) continue;
                const n = fireCells.get(keyOf(c.cx + dx, c.cy + dy));
                if (!n) continue;
                const a = rootOf(c);
                const z = rootOf(n);
                if (a !== z) z.parent = a;
            }
        }
    }
    for (const c of cellList) rootOf(c).fire += c.size;
    for (const c of cellList) {
        c.fire = rootOf(c).fire;
        for (const b of c.bodies) around.set(b, c.fire);
    }
    return cellList;
}

// The cells gatherFires found last (none once there are no fires): fires warm drops of fuel by them (fuels.js)
export function lastFireCells() {
    return cellList;
}

// Does fire burn in the cell right above c (against gravity; up: upward())? Sparks fly from the top of a fire
// (physics/sparks.js).
export function fireCellAbove(c, up) {
    const n = up.vertical ? fireCells.get(keyOf(c.cx, c.cy + up.up)) : fireCells.get(keyOf(c.cx + up.up, c.cy));
    return !!(n && n.size > 0);
}

// No fires any more: plumeAt finds none
export function forgetFires() {
    fireCells.clear();
    cellList.length = 0;
}

// How strongly the plume of a fire below (x, y) rises there, 0 to 1, from the cells gatherFires found last:
// up is upward()'s. Light things in it (ash) rise with the hot air. reach: how far a plume rises per
// square root of its fire's size (materials.js PLUME); full: px² burning in a cell that makes a full plume. The hot
// air slows as it rises, cools and spreads: the plume is weaker the higher it is, and none past PLUME_CELLS cells
// up, however big the fire. out.side, when out is given: which way across the plume (-1 to 1, along x when gravity
// is vertical, else along y) its middle lies, by how much stronger it rises on that side of (x, y).
const PLUME_CELLS = 8; // cells below a point that are looked at (320 px)
export function plumeAt(x, y, up, reach, full, out = null) {
    if (out) out.side = 0;
    if (!up || cellList.length === 0) return 0;
    const cx = Math.floor(x / FIRE_CELL);
    const cy = Math.floor(y / FIRE_CELL);
    const down = -up.up;
    const top = PLUME_CELLS * FIRE_CELL;
    let best = 0;
    let before = 0; // the strongest at side -1, and at side 1
    let after = 0;
    for (let k = 0; k <= PLUME_CELLS; k++) {
        for (let side = -1; side <= 1; side++) {
            const c = up.vertical ? fireCells.get(keyOf(cx + side, cy + k * down)) : fireCells.get(keyOf(cx + k * down, cy + side));
            if (!c || c.size <= 0) continue;
            const rise = Math.min(top, reach * Math.sqrt(c.fire));
            const along = k * FIRE_CELL;
            if (along >= rise) continue;
            const s = (1 - along / rise) * Math.min(1, c.size / full);
            if (side < 0 && s > before) before = s;
            if (side > 0 && s > after) after = s;
            const here = side === 0 ? s : s * 0.5; // (at the side of a column of fire, half)
            if (here > best) best = here;
        }
    }
    if (out) out.side = after - before;
    return best;
}

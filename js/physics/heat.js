// Heat and fire, the sums (docs/fire-and-materials.md, stage 1): how much heat a body holds, how thick it is and
// how much surface it has, how much of it is open to the air, and finding what is near a fire. materials.js
// keeps the state (what burns, what is hot) and runs the step; this module only measures and finds.
//
// Heat is a temperature: 0 is the room, 1 about 1,000 °C. What a body holds is its heat times its heat store,
// mass times the material's specific heat, counted in 40x40 blocks of wood (heatStoreOf).
import { engine } from '../core/engine.js';

export const DT = 2 / 60; // seconds a materials tick stands for (it runs every second physics step)

// ---- Size --------------------------------------------------------------------------------------------
const PANE = 12; // px: a body too odd to measure counts as this thick
const BLOCK = 1600; // px²: a 40x40 block, the unit sizes are counted in
const WOOD_STORE = 0.4 * 1.7; // wood's density x specific heat: a 40x40 block of wood holds 1
// A stretch of terrain ground is one body however long it is: it takes heat like the patch of it that is
// near the heat, no more than this many blocks of wood (it doesn't pass heat on either: materials.js)
const TERRAIN_STORE = 6;

const thicknesses = new WeakMap(); // a body keeps its shape, so this is worked out once

// How thick a body is, about: a stroke's own thickness, otherwise its area over its longest span (a 200x12
// pane: 12, a 40x40 block: 28)
export function thicknessOf(b) {
    const meta = b.customMeta;
    if (meta && meta.isStroke && meta.thickness) return meta.thickness;
    if (b.circleRadius) return b.circleRadius * 1.6;
    let thick = thicknesses.get(b);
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
        thicknesses.set(b, thick);
    }
    return thick;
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

// The heat a body holds at heat 1, in 40x40 blocks of wood: its mass times its material's specific heat. No
// cap but for terrain ground: a big stone takes long to heat and stays hot long after, a pebble cools at once.
export function heatStoreOf(b, mat) {
    const store = (b.area / BLOCK) * (mat.density * mat.specificHeat) / WOOD_STORE;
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
const CELL = 40; // px
const WIDE = 256; // a body over more cells than this (a stretch of ground) is kept on a list of its own
const cells = new Map();
const wide = [];
let filed = [];
let seen = new Int32Array(1024);
let stamp = 0;

const keyOf = (cx, cy) => cx * 100003 + cy;

// Files the bodies in the grid (anew each time)
export function fileBodies(list) {
    cells.clear();
    wide.length = 0;
    filed = list;
    if (seen.length < list.length) seen = new Int32Array(list.length * 2);
    seen.fill(0, 0, list.length);
    stamp = 0;
    for (let i = 0; i < list.length; i++) {
        const bb = list[i].bounds;
        const x0 = Math.floor(bb.min.x / CELL), x1 = Math.floor(bb.max.x / CELL);
        const y0 = Math.floor(bb.min.y / CELL), y1 = Math.floor(bb.max.y / CELL);
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > WIDE) {
            wide.push(i);
            continue;
        }
        for (let cx = x0; cx <= x1; cx++) {
            for (let cy = y0; cy <= y1; cy++) {
                const k = keyOf(cx, cy);
                const cell = cells.get(k);
                if (cell) cell.push(i);
                else cells.set(k, [i]);
            }
        }
    }
}

// fn(body, i) once for each filed body (i: its place in the list filed) whose bounds may come within the box
// x0..x1, y0..y1
export function eachNear(x0, y0, x1, y1, fn) {
    stamp++;
    const cx0 = Math.floor(x0 / CELL), cx1 = Math.floor(x1 / CELL);
    const cy0 = Math.floor(y0 / CELL), cy1 = Math.floor(y1 / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
            const cell = cells.get(keyOf(cx, cy));
            if (!cell) continue;
            for (let n = 0; n < cell.length; n++) {
                const i = cell[n];
                if (seen[i] === stamp) continue;
                seen[i] = stamp;
                fn(filed[i], i);
            }
        }
    }
    for (let n = 0; n < wide.length; n++) {
        const bb = filed[wide[n]].bounds;
        if (bb.max.x >= x0 && bb.min.x <= x1 && bb.max.y >= y0 && bb.min.y <= y1) fn(filed[wide[n]], wide[n]);
    }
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
const FIRE_CELL = 40; // px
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

// No fires any more: plumeAt finds none
export function forgetFires() {
    fireCells.clear();
    cellList.length = 0;
}

// How strongly the plume of a fire below (x, y) rises there, 0 to 1, from the cells gatherFires found last:
// up is upward()'s. Light things in it (ash) rise with the hot air. reach: how far a plume rises per
// square root of its fire's size (materials.js PLUME); full: px² burning in a cell that makes a full plume.
const PLUME_CELLS = 6; // cells below a point that are looked at (240 px)
export function plumeAt(x, y, up, reach, full) {
    if (!up || cellList.length === 0) return 0;
    const cx = Math.floor(x / FIRE_CELL);
    const cy = Math.floor(y / FIRE_CELL);
    const down = -up.up;
    let best = 0;
    for (let k = 0; k <= PLUME_CELLS; k++) {
        for (let side = -1; side <= 1; side++) {
            const c = up.vertical ? fireCells.get(keyOf(cx + side, cy + k * down)) : fireCells.get(keyOf(cx + k * down, cy + side));
            if (!c || c.size <= 0) continue;
            const rise = reach * Math.sqrt(c.fire);
            const along = k * FIRE_CELL;
            if (along > rise) continue;
            const s = (1 - along / rise) * Math.min(1, c.size / full) * (side === 0 ? 1 : 0.5);
            if (s > best) best = s;
        }
    }
    return best;
}

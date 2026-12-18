// The material grid (docs/material-grid.md): every body is a grid of square cells in its own frame (unrotated, about
// its centre of mass, as its rough outline and acid pits are kept), each with its own heat. A grid is *uniform* while
// all its cells are alike: then it holds no cells at all, and the body's own meta.heat is every cell's heat. It takes
// cells where something heats or cools one spot of it (a contact, lava, a spark, a fire across a gap: addHeatAt),
// spreads that heat inside by its material's conduct (stepGrids), and goes uniform again once its cells have evened
// out. So a cold scene keeps no cells, and a big block under lava gets hot where the lava is.
//
// meta.heat stays the body's mean heat, so the code that reads or sets a body's heat as a whole keeps working: a
// change to meta.heat made as a whole (meta.heat = ...) is spread over all the cells (syncGrid); heat that goes in at
// a point goes through addHeatAt, which keeps the mean in step. meta.hottest is its hottest cell (what lights first).
//
// So far heat (stage 1), fire, char and the shape (stage 2), strength (stage 3), wet (stage 5b), ice melting
// (stage 5c), acid (stage 5d) and glass melting (stage 5e) are per cell (physics/cell-rules.js has the rules for
// things that char).

import { cellRulesOf } from './cell-rules.js';
import { NO_CELLS } from '../matter/tables.js';
import { CELL_PLANES } from '../matter/state.js';

// px: the side of a cell. setCellSize changes it (the lab compares 4, 8 and 16 px); a body that would need more than
// MAX_CELLS takes cells twice as big, and again, so a huge block costs no more than a big one.
let CELL = 8;
let MAX_CELLS = 4096;
// Cells inside a body even out by its material's spreads (or conduct): that x DIFFUSE px² a second (wood 0.04: a hot
// spot spreads about 30 px in 10 s; metal 3: a hot end warms a 300 px bar in about 15 s)
const DIFFUSE = 2000;
const MOST_K = 0.24; // the most one pass may even out neighbours (above 0.25 the sums go unstable): more passes then
const MOST_PASSES = 12;
const EVEN = 0.004; // a grid whose cells all lie within this of each other is uniform again
// px: heat put in at a point goes into the cells within this of it (at least the one it is in), whatever their size,
// so a thing heats and lights the same with small cells or big
const SPOT = 12;
const WHOLE = NO_CELLS; // (the kinds with noCells: balloons)
const SMALLEST = 8 * SPOT * SPOT; // px²: smaller things hold no cells (about 34x34)

// For the lab: how often each costly thing happens (builds, points read, heat put in at a point, cells stepped)
export const gridCount = { builds: 0, points: 0, spots: 0, stepped: 0, dropped: 0, cracks: 0 };

const cells = []; // (reused: the cells a point's heat goes into)
let gen = 0; // bumped by setCellSize: every grid is made again
const active = new Set(); // bodies whose grids hold cells

export function cellSize() {
    return CELL;
}

// For the lab: every grid is dropped (bodies keep their mean heat) and made again at the new size when next needed.
// most: the most cells a body takes before its cells double in size.
export function setCellSize(px, most = 4096) {
    CELL = Math.max(2, px);
    MAX_CELLS = most;
    gen++;
    for (const b of active) b._grid = null;
    active.clear();
}

// px: how big the spot is that heat put in at a point heats (what lights first), or null while it is even
export function hotPatch(b) {
    return b._grid ? 2 * SPOT : null;
}

// Can it hold cells at all? Drops and grains are a cell each; terrain spans the world (it gets cells along its
// surface in a later stage); a thing smaller than two cells is one.
export function gridable(b) {
    const meta = b.customMeta;
    if (!meta || meta.isFluid || meta.terrain || meta.consumed) return false;
    // (what melts, goes off or pops by its heat as a whole stays whole until its stage: docs/material-grid.md)
    if (WHOLE.has(meta.material)) return false;
    // (a thing that fits in the spot heat goes into heats all over anyway: it gains nothing from cells)
    return b.area >= Math.max(SMALLEST, 2 * CELL * CELL);
}

function toLocal(b, x, y) {
    const dx = x - b.position.x;
    const dy = y - b.position.y;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

// How far point (x, y) lies outside convex poly (negative: inside), poly wound either way
function outside(poly, x, y) {
    let area = 0;
    for (let i = 0, n = poly.length; i < n; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % n];
        area += p.x * q.y - q.x * p.y;
    }
    const sign = area > 0 ? 1 : -1;
    let most = -Infinity;
    for (let i = 0, n = poly.length; i < n; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % n];
        const ex = q.x - p.x;
        const ey = q.y - p.y;
        const len = Math.hypot(ex, ey) || 1;
        // outward normal for a counter-clockwise (area > 0) poly is (ey, -ex)
        const d = (sign * ((x - p.x) * ey - (y - p.y) * ex)) / len;
        if (d > most) most = d;
    }
    return most;
}

// The grid of b at its shape now, all cells at heat
// b's grid at its shape now, all cells at heat: its cells' layout is kept on it (_cells) while its shape stays, so
// a thing that evens out and then heats in one spot again needn't lay them out again
function build(b, heat) {
    let g = b._cells;
    if (!g || g.gen !== gen || Math.abs(g.area - b.area) > 1e-6 * g.area) {
        // (a shape too thin for two cells is kept as that, too)
        g = layout(b) || { gen, area: b.area, none: true };
        b._cells = g;
    }
    if (g.none) return null;
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        g.heat[c] = heat;
        g.fuel[c] = 1;
        g.state[c] = UNLIT;
    }
    g.burnt = false;
    g.gone = 0;
    g.mean = heat;
    g.hot = heat;
    return g;
}

function layout(b) {
    gridCount.builds++;
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    const polys = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const r = b.circleRadius && b.parts.length <= 1 ? b.circleRadius : 0;
    if (r) {
        minX = minY = -r;
        maxX = maxY = r;
    } else {
        for (const part of parts) {
            const poly = part.vertices.map(v => toLocal(b, v.x, v.y));
            for (const p of poly) {
                if (p.x < minX) minX = p.x;
                if (p.x > maxX) maxX = p.x;
                if (p.y < minY) minY = p.y;
                if (p.y > maxY) maxY = p.y;
            }
            polys.push(poly);
        }
    }
    const w = maxX - minX;
    const h = maxY - minY;
    let cell = CELL;
    while (Math.ceil(w / cell) * Math.ceil(h / cell) > MAX_CELLS) cell *= 2;
    // (as many cells across as fit best, not one more: an 80.3 px box takes 10 cells of 8 px over its middle, not 11
    // whose outer ones' middles fall on its rough edge and leave 9, so a body remade from its cells keeps its size)
    const cols = Math.max(1, Math.round(w / cell));
    const rows = Math.max(1, Math.round(h / cell));
    const x0 = minX + (w - cols * cell) / 2;
    const y0 = minY + (h - rows * cell) / 2;
    const mask = new Uint8Array(cols * rows);
    // A cell is in it if its middle is; a thin thing (a stroke thinner than a cell) takes the cells its middle line
    // passes through instead
    const fill = slack => {
        let n = 0;
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < cols; i++) {
                const x = x0 + (i + 0.5) * cell;
                const y = y0 + (j + 0.5) * cell;
                let inside = false;
                if (r) inside = Math.hypot(x, y) <= r + slack;
                else for (const poly of polys) if (outside(poly, x, y) <= slack) { inside = true; break; }
                if (inside) {
                    mask[j * cols + i] = 1;
                    n++;
                }
            }
        }
        return n;
    };
    let n = fill(0);
    if (n < 2) n = fill(cell * 0.71);
    if (n < 2) return null;
    // A bent stroke's parts leave the outside of each bend uncovered, and a cell's middle can fall there: the cells
    // either side of the bend then meet only at a corner, and heat, which passes between cells side by side, can't
    // get round it (a tray's bottom, sides and top were four strips). Where two cells meet only at a corner, the
    // nearer of the two cells beside both joins them.
    if (!r) {
        const away = (i, j) => {
            const x = x0 + (i + 0.5) * cell;
            const y = y0 + (j + 0.5) * cell;
            let best = Infinity;
            for (const poly of polys) best = Math.min(best, outside(poly, x, y));
            return best;
        };
        for (let j = 0; j < rows - 1; j++) {
            for (let i = 0; i < cols - 1; i++) {
                const a = j * cols + i;
                const b = a + 1;
                const c = a + cols;
                const d = c + 1;
                let join = -1;
                if (mask[a] && mask[d] && !mask[b] && !mask[c]) join = away(i + 1, j) <= away(i, j + 1) ? b : c;
                else if (mask[b] && mask[c] && !mask[a] && !mask[d]) join = away(i, j) <= away(i + 1, j + 1) ? a : d;
                if (join >= 0) {
                    mask[join] = 1;
                    n++;
                }
            }
        }
    }
    const idx = new Int32Array(n);
    const surf = new Uint8Array(cols * rows);
    let k = 0;
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const c = j * cols + i;
            if (!mask[c]) continue;
            idx[k++] = c;
            if (i === 0 || j === 0 || i === cols - 1 || j === rows - 1 || !mask[c - 1] || !mask[c + 1] || !mask[c - cols] || !mask[c + cols]) surf[c] = 1;
        }
    }
    const skin = new Int32Array(idx.filter(c => surf[c]));
    return { gen, area: b.area, cell, cols, rows, x0, y0, box: [minX, minY, maxX, maxY], mask, surf, skin, idx, n, heat: new Float32Array(cols * rows), mean: 0, hot: 0, spare: new Float32Array(cols * rows),
        fuel: new Float32Array(cols * rows), state: new Uint8Array(cols * rows), wet: null, burnt: false, gone: 0 };
}

// Makes b's grid uniform again: it keeps its mean heat (the Select tool's mirror, physics/transform.js, whose cells
// would lie the wrong way round)
export function dropGrid(b) {
    if (!b._grid) return;
    b._grid = null;
    active.delete(b);
    if (b.customMeta) b.customMeta.hottest = b.customMeta.heat || 0;
}

// b's grid if it holds cells (null while uniform). A grid made at another shape or cell size is dropped: the body
// keeps its mean heat, uniform.
export function gridOf(b) {
    const g = b._grid;
    if (!g) return null;
    if (g.gen !== gen || Math.abs(g.area - b.area) > 1e-6 * g.area) {
        gridCount.dropped++;
        b._grid = null;
        active.delete(b);
        if (b.customMeta) b.customMeta.hottest = b.customMeta.heat || 0;
        return null;
    }
    return g;
}

let ringBest = -1;
let ringD = Infinity;
function ringTry(g, ii, jj, i, j) {
    const cc = jj * g.cols + ii;
    if (!g.mask[cc]) return;
    const d = (ii - i) * (ii - i) + (jj - j) * (jj - j);
    if (d < ringD) {
        ringD = d;
        ringBest = cc;
    }
}

// The cell of g nearest local point p (it may lie just outside the outline: a contact point is on the edge)
function cellAt(g, p) {
    let i = Math.floor((p.x - g.x0) / g.cell);
    let j = Math.floor((p.y - g.y0) / g.cell);
    i = Math.min(g.cols - 1, Math.max(0, i));
    j = Math.min(g.rows - 1, Math.max(0, j));
    const c = j * g.cols + i;
    if (g.mask[c]) return c;
    // (in rings round it, nearest first: a point on the edge finds a cell in the first ring or two)
    const far = Math.max(g.cols, g.rows);
    for (let r = 1; r <= far; r++) {
        ringBest = -1;
        ringD = Infinity;
        for (let jj = Math.max(0, j - r); jj <= Math.min(g.rows - 1, j + r); jj++) {
            if (jj === j - r || jj === j + r) {
                for (let ii = Math.max(0, i - r); ii <= Math.min(g.cols - 1, i + r); ii++) ringTry(g, ii, jj, i, j);
            } else {
                if (i - r >= 0) ringTry(g, i - r, jj, i, j);
                if (i + r < g.cols) ringTry(g, i + r, jj, i, j);
            }
        }
        if (ringBest >= 0) return ringBest;
    }
    return g.idx[0];
}

// Its heat at world point (x, y): the cell there, or its heat as a whole while uniform
export function heatAtPoint(b, x, y) {
    const g = gridOf(b);
    if (!g) return b.customMeta.heat || 0;
    syncGrid(b);
    return g.heat[cellAt(g, toLocal(b, x, y))];
}

// A change to meta.heat made to the body as a whole goes to every cell
export function syncGrid(b) {
    const g = gridOf(b);
    if (!g) return;
    const want = b.customMeta.heat || 0;
    const d = want - g.mean;
    if (Math.abs(d) < 1e-9) return;
    let sum = 0;
    let hot = 0;
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        const h = Math.max(0, g.heat[c] + d);
        g.heat[c] = h;
        sum += h;
        if (h > hot) hot = h;
    }
    g.mean = sum / g.n;
    g.hot = hot;
    b.customMeta.heat = g.mean;
    b.customMeta.hottest = hot;
}

// Heat put into b at world point (x, y): as much as would change its mean heat by dMean, all of it into the cells
// round that point (so a big thing gets hot there, not all over a little). limit: no cell there goes past it
// (heated) or below it (cooled), as a contact never makes a thing hotter than what touches it. Returns the change
// in its mean heat that it took. A thing that can't hold cells takes it as a whole.
export function addHeatAt(b, x, y, dMean, limit = dMean > 0 ? 1.5 : 0) {
    const meta = b.customMeta;
    if (!dMean) return 0;
    let g = gridOf(b);
    if (!g) {
        if (!gridable(b)) {
            const was = meta.heat || 0;
            const now = dMean > 0 ? Math.min(Math.max(was, limit), was + dMean) : Math.max(Math.min(was, limit), was + dMean);
            meta.heat = now;
            meta.hottest = now;
            return now - was;
        }
        g = build(b, meta.heat || 0);
        if (!g) {
            b._grid = null;
            const was = meta.heat || 0;
            meta.heat = Math.max(0, was + dMean);
            meta.hottest = meta.heat;
            return meta.heat - was;
        }
        b._grid = g;
        active.add(b);
    } else syncGrid(b);
    gridCount.spots++;
    const p = toLocal(b, x, y);
    const c0 = cellAt(g, p);
    // (the point itself may lie just outside the outline: from the middle of the cell nearest it)
    const px = g.x0 + ((c0 % g.cols) + 0.5) * g.cell;
    const py = g.y0 + (Math.floor(c0 / g.cols) + 0.5) * g.cell;
    const reach = Math.ceil(SPOT / g.cell);
    const ci = c0 % g.cols;
    const cj = Math.floor(c0 / g.cols);
    const spot = SPOT * SPOT;
    const near = cells;
    near.length = 0;
    for (let j = Math.max(0, cj - reach); j <= Math.min(g.rows - 1, cj + reach); j++) {
        for (let i = Math.max(0, ci - reach); i <= Math.min(g.cols - 1, ci + reach); i++) {
            const c = j * g.cols + i;
            if (!g.mask[c]) continue;
            const dx = g.x0 + (i + 0.5) * g.cell - px;
            const dy = g.y0 + (j + 0.5) * g.cell - py;
            if (c === c0 || dx * dx + dy * dy <= spot) near.push(c);
        }
    }
    const each = (dMean * g.n) / near.length; // (heat units of one cell)
    let took = 0;
    for (let k = 0; k < near.length; k++) {
        const c = near[k];
        const was = g.heat[c];
        const now = each > 0 ? Math.min(Math.max(was, limit), was + each) : Math.max(Math.min(was, limit), was + each, 0);
        g.heat[c] = now;
        took += now - was;
        if (now > g.hot) g.hot = now;
    }
    g.mean += took / g.n;
    meta.heat = g.mean;
    meta.hottest = g.hot;
    return took / g.n;
}

// Air cooling: b loses share 1 - f of its heat
export function scaleHeat(b, f) {
    const g = gridOf(b);
    const meta = b.customMeta;
    if (!g) {
        meta.heat = (meta.heat || 0) * f;
        meta.hottest = meta.heat;
        return;
    }
    // (it gives its heat to the air from its surface: the cells there lose all of it, each by its own heat, as the
    // whole would at its mean, so a hot spot on its surface cools fast and the heat inside stays)
    syncGrid(b);
    const { skin, heat, n } = g;
    const k = Math.min(0.5, ((1 - f) * n) / skin.length);
    let lost = 0;
    let hot = 0;
    for (let q = 0; q < skin.length; q++) {
        const c = skin[q];
        const d = heat[c] * k;
        heat[c] -= d;
        lost += d;
    }
    for (let q = 0; q < n; q++) if (heat[g.idx[q]] > hot) hot = heat[g.idx[q]];
    g.mean -= lost / n;
    g.hot = hot;
    meta.heat = g.mean;
    meta.hottest = hot;
}

// b goes uniform at its mean heat (it caught fire: its fire is one fire, for now)
export function evenOut(b) {
    if (!b._grid) return;
    b._grid = null;
    active.delete(b);
    if (b.customMeta) b.customMeta.hottest = b.customMeta.heat || 0;
}

// Heat spreads inside every grid that holds cells, and a grid that has evened out goes uniform. conductOf(b): its
// material's conduct. dt: seconds this pass stands for.
let calls = 0;
export function stepGrids(conductOf, dt, all) {
    // (now and then, the grids of what has left the world go: set aside on it, for Undo to put back: rejoinGrid)
    if (++calls % 30 === 0 && active.size > 0) {
        const live = new Set(all);
        for (const b of active) {
            if (!live.has(b)) {
                b._gridAside = b._grid;
                b._grid = null;
                active.delete(b);
            }
        }
    }
    for (const b of active) {
        const g = gridOf(b);
        if (!g || !b.customMeta || b.customMeta.consumed) {
            if (g && b.customMeta) b._gridAside = g;
            b._grid = null;
            active.delete(b);
            continue;
        }
        syncGrid(b);
        if (g.burnt && !b.customMeta.burning) quenchCells(b);
        if (g.wet && !b.customMeta.burning) dryCells(g, cellRulesOf(b.customMeta.material).wet, dt);
        gridCount.stepped += g.n;
        const k = (conductOf(b) * DIFFUSE * dt) / (g.cell * g.cell);
        const passes = Math.min(MOST_PASSES, Math.max(1, Math.ceil(k / MOST_K)));
        const kp = Math.min(MOST_K, k / passes);
        const { cols, mask, idx, n } = g;
        let h = g.heat;
        let o = g.spare;
        for (let p = 0; p < passes; p++) {
            for (let q = 0; q < n; q++) {
                const c = idx[q];
                const hc = h[c];
                let flow = 0;
                const i = c % cols;
                if (i > 0 && mask[c - 1]) flow += h[c - 1] - hc;
                if (i < cols - 1 && mask[c + 1]) flow += h[c + 1] - hc;
                if (c >= cols && mask[c - cols]) flow += h[c - cols] - hc;
                if (c + cols < mask.length && mask[c + cols]) flow += h[c + cols] - hc;
                o[c] = hc + kp * flow;
            }
            const t = h;
            h = o;
            o = t;
        }
        g.heat = h;
        g.spare = o;
        let lo = Infinity, hi = -Infinity, sum = 0;
        for (let q = 0; q < n; q++) {
            const v = h[idx[q]];
            if (v < lo) lo = v;
            if (v > hi) hi = v;
            sum += v;
        }
        g.mean = sum / n;
        g.hot = hi;
        const meta = b.customMeta;
        meta.heat = g.mean;
        meta.hottest = hi;
        if (hi - lo < EVEN && !g.burnt) evenOut(b);
    }
}

// How many grids hold cells, and how many cells in all (the lab's meter)
export function gridStats() {
    let cells = 0;
    for (const b of active) if (b._grid) cells += b._grid.n;
    return { grids: active.size, cells, cell: CELL, most: MAX_CELLS };
}

export function activeGrids() {
    return active;
}

// Rewind: the cells of every grid that holds them, by body. What is kept is declared in js/matter/state.js
// (CELL_FIELDS): a run of [body, grid, the planes kept always, those kept once it has burnt (or null), those kept
// where the grid has them (or null), its own numbers]
const blankOf = v => (v === 'UNLIT' ? UNLIT : v); // (a blank named in the declarations)
function rowSize() {
    return 2 + CELL_PLANES.always.length + CELL_PLANES.ifBurnt.length + CELL_PLANES.ifThere.length + CELL_PLANES.perGrid.length;
}

export function gridSnapshot() {
    if (active.size === 0) return null;
    const out = [];
    for (const b of active) {
        const g = gridOf(b);
        if (!g) continue;
        out.push(b, g);
        for (const k of CELL_PLANES.always) out.push(g[k].slice());
        for (const [k] of CELL_PLANES.ifBurnt) out.push(g.burnt ? g[k].slice() : null);
        for (const k of CELL_PLANES.ifThere) out.push(g[k] ? g[k].slice() : null);
        for (const k of CELL_PLANES.perGrid) out.push(g[k] || 0);
    }
    return out;
}

export function restoreGridSnapshot(snap) {
    for (const b of active) b._grid = null;
    active.clear();
    if (!snap) return;
    const row = rowSize();
    const burnt0 = 2 + CELL_PLANES.always.length; // (where the planes kept once it has burnt start)
    for (let i = 0; i < snap.length; i += row) {
        const b = snap[i];
        const g = snap[i + 1];
        if (g.gen !== gen || Math.abs(g.area - b.area) > 1e-6 * g.area) continue;
        let o = i + 2;
        for (const k of CELL_PLANES.always) g[k] = snap[o++].slice();
        o += CELL_PLANES.ifBurnt.length;
        for (const k of CELL_PLANES.ifThere) {
            g[k] = snap[o] ? snap[o].slice() : null;
            o++;
        }
        for (const k of CELL_PLANES.perGrid) g[k] = snap[o++];
        g.burnt = !!snap[i + burnt0];
        CELL_PLANES.ifBurnt.forEach(([k, blank], j) => {
            if (g.burnt) g[k] = snap[i + burnt0 + j].slice();
            else g[k].fill(blankOf(blank));
        });
        let sum = 0, hot = 0;
        g.gone = 0; // (the cells gone then, not yet made away: counted again)
        for (let q = 0; q < g.n; q++) {
            if (g.state[g.idx[q]] === GONE) g.gone++;
            const v = g.heat[g.idx[q]];
            sum += v;
            if (v > hot) hot = v;
        }
        g.mean = sum / g.n;
        g.hot = hot;
        b._grid = g;
        active.add(b);
        if (b.customMeta) {
            b.customMeta.heat = g.mean;
            b.customMeta.hottest = hot;
        }
    }
}

// Retry, Clear: no body keeps cells
export function resetGrids() {
    for (const b of active) b._grid = null;
    active.clear();
}

export function gridShape(b) {
    const g = gridOf(b);
    return g ? { cols: g.cols, rows: g.rows, x0: g.x0, y0: g.y0, cell: g.cell, mask: g.mask, heat: g.heat, state: g.state, fuel: g.fuel, burnt: g.burnt } : null;
}

// ---- Fire in the cells (stage 2a) ---------------------------------------------------------------------------------
// A body that holds cells and chars (wood, coal, charcoal) burns cell by cell. Each cell has its fuel (1 fresh, 0
// spent) and a state: unlit, burning, spent (char, smouldering: its fuel counts on below 0 while it does) or gone
// (burnt away: the body is made again without it, burning.js reshapeFromCells). A cell burns only while it is open to
// the air: at the outline or next to a spent or gone cell. Fire spreads to a cell next to a burning or smouldering one
// once that cell is past its lighting point; the flames lick it, upward fast, sideways slower, down slowest. These
// rates are in px a second, so fire travels as fast with small cells as with big ones.

export const UNLIT = 0;
export const BURNING = 1;
export const SPENT = 2;
export const GONE = 3;
// (how fast: physics/cell-rules.js, by material)

function open(g, c) {
    if (g.surf[c]) return true;
    const st = g.state;
    const { cols, mask } = g;
    const i = c % cols;
    return (i > 0 && st[c - 1] >= SPENT) || (i < cols - 1 && st[c + 1] >= SPENT)
        || (c >= cols && st[c - cols] >= SPENT) || (c + cols < mask.length && st[c + cols] >= SPENT);
}

function afire(g, c) {
    const st = g.state[c];
    return st === BURNING || (st === SPENT && g.mask[c] && !(g.wet && g.wet[c] > WET_OUT));
}
let WET_OUT = 0.15; // (the rules' wet.blocks: set by burnCells)

// A body that holds cells and has just caught: the open cells within SPOT of (x, y), or else its open cells at its
// hottest, start burning. A burning body with no grid (lit as a whole, a piece broken off a fire) gets one with all of
// its open cells burning and its fuel as its burn left. Returns false if it can't hold cells.
export function lightCells(b, x, y, fuelLeft = 1) {
    const meta = b.customMeta;
    let g = gridOf(b);
    if (!g) {
        if (!gridable(b)) return false;
        g = build(b, meta.heat || 0);
        if (!g) return false;
        b._grid = g;
        active.add(b);
        for (let q = 0; q < g.n; q++) g.fuel[g.idx[q]] = fuelLeft;
        x = NaN;
    }
    g.burnt = true;
    let lit = 0;
    if (x === x) {
        const p = toLocal(b, x, y);
        const spot = Math.max(SPOT, g.cell) ** 2;
        for (let q = 0; q < g.n; q++) {
            const c = g.idx[q];
            if (g.state[c] !== UNLIT || g.fuel[c] <= 0 || !open(g, c)) continue;
            const dx = g.x0 + ((c % g.cols) + 0.5) * g.cell - p.x;
            const dy = g.y0 + (Math.floor(c / g.cols) + 0.5) * g.cell - p.y;
            if (dx * dx + dy * dy <= spot) {
                g.state[c] = BURNING;
                lit++;
            }
        }
    }
    if (lit === 0) {
        // (its hottest open cells: within 0.05 of the hottest, or all of them when lit as a whole)
        let top = -1;
        for (let q = 0; q < g.n; q++) {
            const c = g.idx[q];
            if (g.state[c] === UNLIT && g.fuel[c] > 0 && open(g, c) && g.heat[c] > top) top = g.heat[c];
        }
        const whole = x !== x;
        for (let q = 0; q < g.n; q++) {
            const c = g.idx[q];
            if (g.state[c] === UNLIT && g.fuel[c] > 0 && open(g, c) && (whole || g.heat[c] >= top - 0.05)) {
                g.state[c] = BURNING;
                lit++;
            }
        }
    }
    return lit > 0;
}

// One tick of b's fire, cell by cell: burning cells hold the fire's heat and spend their fuel (rate: the share of
// a full-strength fire it burns at), lick the cells round them, and the open ones past ignite catch. up: the way up
// (against gravity, a unit vector; none in zero gravity). Returns { burning, smoulder (cells), fuel (share left of all
// of it), area (px² burning) }, or null if b holds no cells.
const sum = { burning: 0, smoulder: 0, fuel: 0, area: 0 };
// Each cell burns and smoulders at its own pace, PACE_LEAST to PACE_LEAST + PACE_SPREAD times the rest (by where it is
// in its layout, so a piece remade from a body keeps its cells' paces), so cells lit together don't all burn out and
// fall away together: a surface wears away unevenly, a few cells at a time
const PACE_LEAST = 0.55;
const PACE_SPREAD = 0.9;
function paceOf(c, salt) {
    let s = Math.imul(c + 1, 2654435761) ^ salt;
    s ^= s >>> 15;
    s = Math.imul(s, 2246822519);
    s ^= s >>> 13;
    return PACE_LEAST + PACE_SPREAD * ((s >>> 0) / 4294967296);
}
export function burnCells(b, fireHeat, ignite, burnTime, rate, dt, up) {
    const g = gridOf(b);
    if (!g) return null;
    syncGrid(b);
    g.burnt = true;
    const { cols, rows, mask, state, fuel, heat, idx, n } = g;
    const rules = cellRulesOf(b.customMeta.material);
    const { eat, lick: reach } = rules.burning;
    const wet = g.wet;
    const blocks = (WET_OUT = rules.wet.blocks);
    if (wet) dryCells(g, rules.wet, dt);
    const spend = (rate * dt) / (burnTime * g.cell * eat);
    // (which way up is in its own frame, as a neighbour: the one above, below, and the two beside)
    let du = 0;
    if (up) {
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        const lx = up.x * c + up.y * s;
        const ly = -up.x * s + up.y * c;
        du = Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? 1 : -1) : ly > 0 ? cols : -cols;
    }
    const kUp = Math.min(0.5, (reach.up * dt) / g.cell);
    const kSide = Math.min(0.5, (reach.side * dt) / g.cell);
    const kDown = Math.min(0.5, ((up ? reach.down : reach.side) * dt) / g.cell);
    const fireDries = wet ? (rules.wet.fireDries * dt) / g.cell : 0;
    const lick = (c, k) => {
        if (wet && wet[c] > 0) wet[c] = Math.max(0, wet[c] - fireDries); // (a wet cell boils dry first)
        else if (state[c] === UNLIT && heat[c] < fireHeat) heat[c] += (fireHeat - heat[c]) * k;
    };
    let burningNow = 0;
    const fall = dt / rules.spent.seconds;
    const smoulderHeat = rules.spent.heat;
    const alone = rules.unlit.catchesAlone;
    let smoulder = 0;
    for (let q = 0; q < n; q++) {
        const c = idx[q];
        if (state[c] === SPENT) {
            if (wet && wet[c] > blocks) continue; // (put out: wet char doesn't smoulder)
            heat[c] = Math.max(heat[c], fireHeat * smoulderHeat);
            fuel[c] -= fall * paceOf(c, 0x5bd1e995); // (below 0: how far it has smouldered away)
            if (fuel[c] <= -1) {
                state[c] = GONE;
                g.gone++;
            } else smoulder++;
            continue;
        }
        if (state[c] !== BURNING) continue;
        if (!open(g, c) || (wet && wet[c] > blocks)) {
            state[c] = UNLIT; // (closed in: no air; or put out by water)
            continue;
        }
        fuel[c] -= spend * paceOf(c, 0x27d4eb2f);
        heat[c] = Math.max(heat[c], fireHeat);
        if (fuel[c] <= 0) {
            fuel[c] = 0;
            state[c] = SPENT;
            continue;
        }
        burningNow++;
        const i = c % cols;
        const nb = [i > 0 ? c - 1 : -1, i < cols - 1 ? c + 1 : -1, c >= cols ? c - cols : -1, c + cols < mask.length ? c + cols : -1];
        for (const o of nb) {
            if (o < 0 || !mask[o]) continue;
            const d = o - c;
            lick(o, !up ? kSide : d === du ? kUp : d === -du ? kDown : kSide);
        }
    }
    // Catching: an open cell past its lighting point, next to a burning one
    let fuelSum = 0;
    let s2 = 0, hot = 0;
    for (let q = 0; q < n; q++) {
        const c = idx[q];
        if (state[c] === UNLIT && fuel[c] > 0 && heat[c] >= ignite && !(wet && wet[c] > blocks) && open(g, c)) {
            const i = c % cols;
            // (one heated far past its lighting point catches by itself: lava on another part of it)
            // (from a burning cell, or one just burnt out and still smouldering)
            if (heat[c] >= ignite + alone || (i > 0 && afire(g, c - 1)) || (i < cols - 1 && afire(g, c + 1))
                || (c >= cols && afire(g, c - cols)) || (c + cols < mask.length && afire(g, c + cols))) {
                state[c] = BURNING;
                burningNow++;
            }
        }
        if (fuel[c] > 0) fuelSum += fuel[c];
        s2 += heat[c];
        if (heat[c] > hot) hot = heat[c];
    }
    g.mean = s2 / n;
    g.hot = hot;
    b.customMeta.heat = g.mean;
    b.customMeta.hottest = hot;
    sum.burning = burningNow;
    sum.smoulder = smoulder;
    sum.fuel = fuelSum / n;
    sum.area = burningNow * g.cell * g.cell;
    return sum;
}

// Its fire went out (water, sand, no air): no cell burns on; their fuel stays
export function quenchCells(b) {
    const g = b._grid;
    if (!g) return;
    for (let q = 0; q < g.n; q++) if (g.state[g.idx[q]] === BURNING) g.state[g.idx[q]] = UNLIT;
}

// ---- Wet per cell (stage 5b) --------------------------------------------------------------------------------------
// A drop of water lands on b at (x, y): the cells within SPOT of it get wetter by the rules' wet.drop, and those
// burning there go out. Returns how many of its cells still burn or smoulder, or -1 if b doesn't burn in cells.
export function wetCellsAt(b, x, y) {
    const g = b._grid;
    if (!g || !g.burnt) return -1;
    const rules = cellRulesOf(b.customMeta.material).wet;
    if (!g.wet) g.wet = new Float32Array(g.cols * g.rows);
    const p = toLocal(b, x, y);
    const c0 = cellAt(g, p);
    const px = g.x0 + ((c0 % g.cols) + 0.5) * g.cell;
    const py = g.y0 + (Math.floor(c0 / g.cols) + 0.5) * g.cell;
    const reach = Math.ceil(SPOT / g.cell);
    const ci = c0 % g.cols;
    const cj = Math.floor(c0 / g.cols);
    for (let j = Math.max(0, cj - reach); j <= Math.min(g.rows - 1, cj + reach); j++) {
        for (let i = Math.max(0, ci - reach); i <= Math.min(g.cols - 1, ci + reach); i++) {
            const c = j * g.cols + i;
            if (!g.mask[c]) continue;
            const dx = g.x0 + (i + 0.5) * g.cell - px;
            const dy = g.y0 + (j + 0.5) * g.cell - py;
            if (c !== c0 && dx * dx + dy * dy > SPOT * SPOT) continue;
            g.wet[c] = Math.min(1, g.wet[c] + rules.drop);
            if (g.heat[c] > rules.cools) g.heat[c] = rules.cools;
            if (g.state[c] === BURNING && g.wet[c] > rules.blocks) g.state[c] = UNLIT;
        }
    }
    let alight = 0;
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        const st = g.state[c];
        if (st === BURNING || (st === SPENT && g.fuel[c] > -1 && !(g.wet[c] > rules.blocks))) alight++;
    }
    return alight;
}

// ---- Melting per cell (stage 5c) ---------------------------------------------------------------------------------
// Ice melts cell by cell. A cell's fuel is the share of its ice left (1 whole): a cell past its melting point melts by
// how far it is over it (latent: the heat over it that melts a cell through) and stays at its melting point, as the
// whole-body model does, and a cell melted through is gone. Lava lying on it melts the cells under it (meltAt).
// Returns the cells that melted through just now (a shared list), or null if b holds no cells.
const melted = [];
export function meltCells(b, meltsAt, latent) {
    const g = b._grid;
    if (!g) return null;
    melted.length = 0;
    const { heat, fuel, state, idx, n } = g;
    let sum = 0, hot = 0;
    for (let q = 0; q < n; q++) {
        const c = idx[q];
        if (state[c] !== GONE) {
            if (heat[c] > meltsAt) {
                if (!g.burnt) g.burnt = true; // (its cells' fuel and state now matter: kept, and saved for Rewind)
                fuel[c] -= (heat[c] - meltsAt) / latent;
                heat[c] = meltsAt;
            }
            if (fuel[c] <= 0) {
                fuel[c] = 0;
                state[c] = GONE;
                g.gone++;
                (g.eaten || (g.eaten = new Uint8Array(g.cols * g.rows)))[c] = 1; // (melted: no embers or ash)
                melted.push(c);
            }
        }
        sum += heat[c];
        if (heat[c] > hot) hot = heat[c];
    }
    g.mean = sum / n;
    g.hot = hot;
    b.customMeta.heat = g.mean;
    b.customMeta.hottest = hot;
    return melted;
}

// Glass (stage 5e): its cells open to the air and past meltsAt melt inward at px a second, at full speed `full`
// above it, so a thing melts from its surface in, as fast at any cell size; what melts through is gone (marked as
// eaten: no embers or ash). Returns how many cells went (0 if b holds no cells).
export function meltSurface(b, meltsAt, full, px, dt) {
    const g = b._grid;
    if (!g) return 0;
    const { heat, fuel, state, idx, n } = g;
    const was = g.gone;
    const step = (px * dt) / g.cell;
    const open0 = [];
    for (let q = 0; q < n; q++) {
        const c = idx[q];
        if (state[c] !== GONE && heat[c] > meltsAt && open(g, c)) open0.push(c);
    }
    const { cols, rows, cell, x0, y0, mask, box } = g;
    for (const c of open0) {
        if (!g.burnt) g.burnt = true; // (its cells' fuel and state now matter: kept, and saved for Rewind)
        // (a cell at the edge holds only as much of it as it covers: an 8 px pane in 16 px cells melts through in the
        // time 8 px takes, the way it is open)
        let ext = 1;
        if (box) {
            const i = c % cols;
            const j = (c - i) / cols;
            const gap = o => !mask[o] || state[o] === GONE;
            const ex = i === 0 || i === cols - 1 || gap(c - 1) || gap(c + 1);
            const ey = j === 0 || j === rows - 1 || gap(c - cols) || gap(c + cols);
            const lx = x0 + i * cell, ly = y0 + j * cell;
            if (ex) ext = Math.min(ext, (Math.min(lx + cell, box[2]) - Math.max(lx, box[0])) / cell);
            if (ey) ext = Math.min(ext, (Math.min(ly + cell, box[3]) - Math.max(ly, box[1])) / cell);
            ext = Math.max(0.1, ext);
        }
        fuel[c] -= (step / ext) * Math.min(1, (heat[c] - meltsAt) / full);
        if (fuel[c] <= 0) {
            fuel[c] = 0;
            state[c] = GONE;
            g.gone++;
            (g.eaten || (g.eaten = new Uint8Array(g.cols * g.rows)))[c] = 1;
        }
    }
    return g.gone - was;
}

// The mean heat of b's cells open to the air (its surface: what touches things): its own heat if it holds no cells
export function surfaceHeat(b) {
    const g = b._grid;
    if (!g) return b.customMeta.heat || 0;
    let sum = 0, k = 0;
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        if (g.state[c] !== GONE && open(g, c)) {
            sum += g.heat[c];
            k++;
        }
    }
    return k > 0 ? sum / k : g.mean;
}

// Rubber burning in its cells (stage 5e): the px² of fuel its cells have left, and the world middles of those burning,
// furthest along (dx, dy) first (it drips tar from its lowest: fuels.js)
export function fuelLeftPx(b) {
    const g = b._grid;
    if (!g) return 0;
    let sum = 0;
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        if (g.state[c] !== GONE && g.fuel[c] > 0) sum += g.fuel[c];
    }
    return sum * g.cell * g.cell;
}

export function burningCellsAlong(b, dx, dy) {
    const g = b._grid;
    if (!g) return [];
    const out = [];
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        if (g.state[c] === BURNING) {
            const p = cellPoint(b, c);
            out.push({ x: p.x, y: p.y, d: p.x * dx + p.y * dy });
        }
    }
    return out.sort((u, v) => v.d - u.d);
}

// share of the whole of b melted (ice under lava or acid) or eaten (acid, stage 5d) at (x, y): out of the cells
// within SPOT of it, and a cell with nothing left is gone. They are marked eaten (g.eaten), so a rebuild leaves no
// embers or ash for them (burning.js). False if b holds no cells.
export function meltAt(b, x, y, share) {
    let g = gridOf(b);
    if (!g) {
        if (!gridable(b)) return false;
        g = build(b, b.customMeta.heat || 0);
        if (!g) return false;
        b._grid = g;
        active.add(b);
    }
    g.burnt = true;
    if (!g.eaten) g.eaten = new Uint8Array(g.cols * g.rows); // (it is eaten by its cells now: acid.js flushAcid)
    // (eaten is owed (g.owed) by b as a whole, and taken in whole cells, the one nearest the drop first, then the next
    // nearest, as soon as more than half of one is owed: what shows stays within half a cell of what was eaten, at any
    // cell size, however many drops bite it in how many places. Ice part melted by heat (meltCells) counts as part.)
    let owed = (g.owed || 0) + share * g.n;
    const p = toLocal(b, x, y);
    const far = c => {
        const dx = g.x0 + ((c % g.cols) + 0.5) * g.cell - p.x;
        const dy = g.y0 + (Math.floor(c / g.cols) + 0.5) * g.cell - p.y;
        return dx * dx + dy * dy;
    };
    for (let reach = SPOT; reach <= 8 * SPOT; reach *= 2) {
        const near = spotCells(g, b, x, y, reach).filter(c => g.fuel[c] > 0).sort((u, v) => far(u) - far(v));
        let k = 0;
        for (; k < near.length && owed >= g.fuel[near[k]] / 2; k++) {
            const c = near[k];
            owed -= g.fuel[c];
            g.fuel[c] = 0;
            g.state[c] = GONE;
            g.gone++;
            g.eaten[c] = 1;
        }
        if (k < near.length || g.gone >= g.n) break;
    }
    g.owed = owed; // (below 0 when more was taken than eaten: the next bites pay it back)
    return true;
}

// The cells within reach (px) of world point (x, y), at least the one nearest it (a shared list), cells gone left out
const spotList = [];
function spotCells(g, b, x, y, spot = SPOT) {
    const p = toLocal(b, x, y);
    const c0 = cellAt(g, p);
    const px = g.x0 + ((c0 % g.cols) + 0.5) * g.cell;
    const py = g.y0 + (Math.floor(c0 / g.cols) + 0.5) * g.cell;
    const reach = Math.ceil(spot / g.cell);
    const ci = c0 % g.cols;
    const cj = Math.floor(c0 / g.cols);
    spotList.length = 0;
    for (let j = Math.max(0, cj - reach); j <= Math.min(g.rows - 1, cj + reach); j++) {
        for (let i = Math.max(0, ci - reach); i <= Math.min(g.cols - 1, ci + reach); i++) {
            const c = j * g.cols + i;
            if (!g.mask[c] || g.state[c] === GONE) continue;
            const dx = g.x0 + (i + 0.5) * g.cell - px;
            const dy = g.y0 + (j + 0.5) * g.cell - py;
            if (c === c0 || dx * dx + dy * dy <= spot * spot) spotList.push(c);
        }
    }
    if (spotList.length === 0) spotList.push(c0);
    return spotList;
}

// Where b's meltwater can go when it is remade without its gone cells (materials.js): points in those cells, one for
// each `per` px² of them (a drop's worth), each moved clear of the cells that stay by a drop's radius r. World points.
export function meltSpots(b, r, per) {
    const g = b._grid;
    const out = [];
    if (!g) return out;
    const { cols, rows, cell, x0, y0, mask, state } = g;
    const k = Math.max(1, Math.round(cell / Math.sqrt(per)));
    const reach = Math.ceil(r / cell) + 1;
    const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        if (state[c] !== GONE) continue;
        const ci = c % cols;
        const cj = Math.floor(c / cols);
        for (let u = 0; u < k; u++) {
            for (let v = 0; v < k; v++) {
                let lx = x0 + (ci + (u + 0.5) / k) * cell;
                let ly = y0 + (cj + (v + 0.5) / k) * cell;
                // (away from the cells that stay and overlap it: by the deepest of them)
                let px = 0, py = 0, deep = 0;
                for (let j = Math.max(0, cj - reach); j <= Math.min(rows - 1, cj + reach); j++) {
                    for (let i = Math.max(0, ci - reach); i <= Math.min(cols - 1, ci + reach); i++) {
                        const o = j * cols + i;
                        if (!mask[o] || state[o] === GONE) continue;
                        const nx = Math.max(x0 + i * cell, Math.min(lx, x0 + (i + 1) * cell));
                        const ny = Math.max(y0 + j * cell, Math.min(ly, y0 + (j + 1) * cell));
                        const dx = lx - nx, dy = ly - ny;
                        const d = Math.hypot(dx, dy);
                        if (d < r && r - d > deep) {
                            deep = r - d;
                            const away = d > 1e-6 ? 1 / d : 0;
                            px = dx * away;
                            py = dy * away;
                            if (!away) { // (its middle inside a cell that stays: out from that cell's middle)
                                const mx = lx - (x0 + (i + 0.5) * cell), my = ly - (y0 + (j + 0.5) * cell);
                                const m = Math.hypot(mx, my) || 1;
                                px = mx / m;
                                py = my / m;
                            }
                        }
                    }
                }
                lx += px * (deep + 0.5);
                ly += py * (deep + 0.5);
                out.push({ x: b.position.x + lx * ca - ly * sa, y: b.position.y + lx * sa + ly * ca });
            }
        }
    }
    return out;
}

// World middle of cell c of b
export function cellPoint(b, c) {
    const g = b._grid;
    const lx = g.x0 + ((c % g.cols) + 0.5) * g.cell;
    const ly = g.y0 + (Math.floor(c / g.cols) + 0.5) * g.cell;
    const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
    return { x: b.position.x + lx * ca - ly * sa, y: b.position.y + lx * sa + ly * ca };
}

// Wet cells dry: slowly in the air, fast when hot, and the drying cools them. The array goes once all are dry.
function dryCells(g, rules, dt) {
    const { wet, heat, idx, n } = g;
    let any = false;
    for (let q = 0; q < n; q++) {
        const c = idx[q];
        if (!(wet[c] > 0)) continue;
        const boiled = Math.min(wet[c], heat[c] * rules.heat * dt);
        heat[c] = Math.max(0, heat[c] - boiled * 4);
        wet[c] = Math.max(0, wet[c] - boiled - rules.drying * dt);
        if (wet[c] > 0) any = true;
    }
    if (!any) g.wet = null;
}

// b, put back in the world by Undo (scene/editing.js), gets back the cells it had when it left: where it burnt,
// charred or was hot. (Gone, if the cells have since been laid out anew: a new cell size.)
export function rejoinGrid(b) {
    const g = b._gridAside;
    if (!g) return;
    b._gridAside = null;
    if (b._grid) return;
    b._grid = g;
    if (gridOf(b)) active.add(b);
}

// For drawing: fn(x, y, size, state, heat, fuel) for every cell of b in its own frame
export function eachCellState(b, fn) {
    const g = gridOf(b);
    if (!g) return false;
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        fn(g.x0 + (c % g.cols) * g.cell, g.y0 + Math.floor(c / g.cols) * g.cell, g.cell, g.state[c], g.heat[c], g.fuel[c]);
    }
    return true;
}

export function burnsInCells(b) {
    const g = b._grid;
    return !!(g && g.burnt);
}

// ---- The shape follows the cells (stage 2b) -----------------------------------------------------------------------

// The pieces b's cells left make (4-connected): for each, rectangles covering its cells in b's own frame
// ([x0, y0, x1, y1], rows of cells merged downward where they line up) and the cells; and as .gone, the cells that
// have burnt away. Null if it holds no cells.
const MOST_RECTS = 48;
export function cellPieces(b) {
    const g = gridOf(b);
    if (!g) return null;
    const { cols, rows, idx, n, state } = g;
    const seen = new Int32Array(cols * rows).fill(-1);
    const pieces = [];
    const gone = [];
    for (let q = 0; q < n; q++) {
        const c0 = idx[q];
        if (state[c0] === GONE) gone.push(c0);
        if (state[c0] === GONE || seen[c0] >= 0) continue;
        const id = pieces.length;
        const list = [c0];
        seen[c0] = id;
        for (let k = 0; k < list.length; k++) {
            const c = list[k];
            const i = c % cols;
            for (const o of [i > 0 ? c - 1 : -1, i < cols - 1 ? c + 1 : -1, c - cols, c + cols]) {
                if (o < 0 || o >= cols * rows || !g.mask[o] || state[o] === GONE || seen[o] >= 0) continue;
                seen[o] = id;
                list.push(o);
            }
        }
        pieces.push({ cells: Int32Array.from(list), rects: rectsOf(g, seen, id) });
    }
    pieces.gone = gone;
    return pieces;
}

// These cells of b (those burnt away, say) in chunks of up to `most` cells that hang together, each with rectangles
// covering it in b's own frame, as cellPieces gives them
export function cellChunks(b, cells, most) {
    const g = b._grid;
    if (!g || cells.length === 0) return [];
    const { cols, rows } = g;
    const pick = new Uint8Array(cols * rows);
    for (const c of cells) pick[c] = 1;
    const seen = new Int32Array(cols * rows).fill(-1);
    const chunks = [];
    for (const c0 of cells) {
        if (seen[c0] >= 0) continue;
        const id = chunks.length;
        const list = [c0];
        seen[c0] = id;
        let j0 = Math.floor(c0 / cols), j1 = j0;
        for (let k = 0; k < list.length && list.length < most; k++) {
            const c = list[k];
            const i = c % cols;
            for (const o of [i > 0 ? c - 1 : -1, i < cols - 1 ? c + 1 : -1, c - cols, c + cols]) {
                if (o < 0 || o >= cols * rows || !pick[o] || seen[o] >= 0 || list.length >= most) continue;
                seen[o] = id;
                list.push(o);
                const j = Math.floor(o / cols);
                if (j < j0) j0 = j;
                if (j > j1) j1 = j;
            }
        }
        chunks.push({ cells: list, rects: rectsOf(g, seen, id, j0, j1) });
    }
    return chunks;
}

// Rectangles covering the cells marked id: runs along each row, a run carried down while the row below has the
// same run. Past MOST_RECTS, the smallest are dropped (bits too small to matter to how it moves).
function rectsOf(g, seen, id, j0 = 0, j1 = g.rows - 1) {
    const { cols, cell, x0, y0 } = g;
    const open = new Map(); // "i0,i1" -> the rectangle being carried down
    const out = [];
    for (let j = j0; j <= j1 + 1; j++) {
        const runs = new Set();
        if (j <= j1) {
            let i = 0;
            while (i < cols) {
                if (seen[j * cols + i] !== id) {
                    i++;
                    continue;
                }
                const a = i;
                while (i < cols && seen[j * cols + i] === id) i++;
                runs.add(`${a},${i}`);
            }
        }
        for (const [key, r] of open) {
            if (!runs.has(key)) {
                out.push(r);
                open.delete(key);
            }
        }
        for (const key of runs) {
            const r = open.get(key);
            if (r) r[3] = y0 + (j + 1) * cell;
            else {
                const [a, z] = key.split(',').map(Number);
                open.set(key, [x0 + a * cell, y0 + j * cell, x0 + z * cell, y0 + (j + 1) * cell]);
            }
        }
    }
    if (out.length > MOST_RECTS) {
        out.sort((p, q) => (q[2] - q[0]) * (q[3] - q[1]) - (p[2] - p[0]) * (p[3] - p[1]));
        out.length = MOST_RECTS;
    }
    // (no further out than the thing it was made from: a whole cell at its edge may reach past it, into the floor say)
    const box = g.box;
    if (box) {
        let k = 0;
        for (const r of out) {
            r[0] = Math.max(r[0], box[0]);
            r[1] = Math.max(r[1], box[1]);
            r[2] = Math.min(r[2], box[2]);
            r[3] = Math.min(r[3], box[3]);
            if (r[2] - r[0] > 0.5 && r[3] - r[1] > 0.5) out[k++] = r;
        }
        out.length = k;
    }
    return out;
}

// piece, made from these cells of `from` (its own frame is from's moved by (dx, dy), not turned), takes them over:
// their heat, fuel and state
export function adoptCells(piece, from, cells, dx, dy) {
    const g = from._grid;
    if (!g) return;
    const { cols, rows } = g;
    const mask = new Uint8Array(cols * rows);
    for (const c of cells) mask[c] = 1;
    const surf = new Uint8Array(cols * rows);
    for (const c of cells) {
        const i = c % cols;
        const j = Math.floor(c / cols);
        if (i === 0 || j === 0 || i === cols - 1 || j === rows - 1 || !mask[c - 1] || !mask[c + 1] || !mask[c - cols] || !mask[c + cols]) surf[c] = 1;
    }
    const heat = new Float32Array(cols * rows);
    const fuel = new Float32Array(cols * rows);
    const state = new Uint8Array(cols * rows);
    const wet = g.wet ? new Float32Array(cols * rows) : null;
    let sum = 0, hot = 0;
    for (const c of cells) {
        if (wet) wet[c] = g.wet[c];
        heat[c] = g.heat[c];
        fuel[c] = g.fuel[c];
        state[c] = g.state[c];
        sum += heat[c];
        if (heat[c] > hot) hot = heat[c];
    }
    const list = Array.from(cells);
    const ng = {
        gen, area: piece.area, cell: g.cell, cols, rows, x0: g.x0 - dx, y0: g.y0 - dy, mask, surf,
        box: g.box ? [g.box[0] - dx, g.box[1] - dy, g.box[2] - dx, g.box[3] - dy] : null,
        skin: Int32Array.from(list.filter(c => surf[c])), idx: Int32Array.from(list), n: list.length, heat, mean: sum / list.length, hot,
        spare: new Float32Array(cols * rows), fuel, state, wet, burnt: g.burnt, gone: 0,
        // (a piece of something acid ate is still one: acid.js remakes it from its cells, not by shrinking it. It
        // keeps the marks of the cells eaten round it, outside its own: render/cells.js darkens wood near them)
        eaten: g.eaten ? g.eaten.slice() : null, owed: g.owed && list.length > 0 ? g.owed * list.length / g.n : 0
    };
    piece._grid = ng;
    piece._cells = ng;
    active.add(piece);
    piece.customMeta.heat = ng.mean;
    piece.customMeta.hottest = hot;
}

// The share of fuel left in these cells of b (for a piece too small to burn in cells)
export function fuelOf(b, cells) {
    const g = b._grid;
    if (!g || cells.length === 0) return 1;
    let f = 0;
    for (const c of cells) f += Math.max(0, g.fuel[c]);
    return f / cells.length;
}

// piece, cut out of `from` along any line (the laser, drill and hammer: tools/swap.js), takes over what from's cells
// held where it lies: each of its own cells (laid out afresh) gets the heat, fuel, state and wetness of from's cell at
// the same place, so a fire burns on where it was and char stays char. Returns { lit (a cell of it burns or
// smoulders), fuel (the share left in its cells) }, or null if either holds no cells (it is then as from was, whole).
export function inheritCells(piece, from) {
    const g = gridOf(from);
    if (!g || !gridable(piece)) return null;
    syncGrid(from);
    const ng = build(piece, 0);
    if (!ng) return null;
    ng.wet = g.wet ? new Float32Array(ng.cols * ng.rows) : null;
    ng.burnt = g.burnt;
    const ca = Math.cos(piece.angle), sa = Math.sin(piece.angle);
    let sum = 0, hot = 0, fuel = 0, lit = false;
    for (let q = 0; q < ng.n; q++) {
        const c = ng.idx[q];
        const lx = ng.x0 + ((c % ng.cols) + 0.5) * ng.cell;
        const ly = ng.y0 + (Math.floor(c / ng.cols) + 0.5) * ng.cell;
        const fc = cellAt(g, toLocal(from, piece.position.x + lx * ca - ly * sa, piece.position.y + lx * sa + ly * ca));
        const h = g.heat[fc];
        ng.heat[c] = h;
        ng.fuel[c] = g.fuel[fc];
        ng.state[c] = g.state[fc];
        if (ng.wet) ng.wet[c] = g.wet[fc];
        if (g.state[fc] === BURNING || (g.state[fc] === SPENT && from.customMeta.burning)) lit = true; // (smouldering counts)
        sum += h;
        if (h > hot) hot = h;
        fuel += Math.max(0, g.fuel[fc]);
    }
    ng.mean = sum / ng.n;
    ng.hot = hot;
    piece._grid = ng;
    active.add(piece);
    piece.customMeta.heat = ng.mean;
    piece.customMeta.hottest = hot;
    return { lit, fuel: fuel / ng.n };
}

// ---- Strength (stage 3) -------------------------------------------------------------------------------------------
// What a cell holds, as a share of fresh: char holds next to nothing, a burning cell as much as its fuel left (char
// forms as it burns), a cell burnt away nothing. Breaks run along the weakest cells, and a joint holds by its cell.

export function cellStrength(g, c, rules = cellRulesOf(null)) {
    const holds = rules.spent.holds;
    if (!g.mask[c]) return 0;
    const st = g.state[c];
    if (st === GONE) return 0;
    if (st === SPENT) return holds;
    if (!g.burnt) return 1;
    const f = Math.max(0, Math.min(1, g.fuel[c]));
    return holds + (1 - holds) * f;
}

// What the cell nearest world point (x, y) holds (1 for a thing without cells)
export function strengthAt(b, x, y) {
    const g = gridOf(b);
    if (!g) return 1;
    return cellStrength(g, cellAt(g, toLocal(b, x, y)), cellRulesOf(b.customMeta.material));
}

function heatStep(g, c) {
    const { cols, mask, heat } = g;
    const i = c % cols;
    let most = 0;
    for (const o of [i > 0 ? c - 1 : -1, i < cols - 1 ? c + 1 : -1, c - cols, c + cols]) {
        if (o < 0 || o >= mask.length || !mask[o]) continue;
        const d = Math.abs(heat[o] - heat[c]);
        if (d > most) most = d;
    }
    return most;
}

// The weakest straight way across b through world point `at`: lines through it (and through points `shifts` cells
// either side of it along `along`, a world unit vector) at `tries` angles from `angle` (world radians) over `spread`.
// Each line's cells are those it passes through (8-connected, so that taking them away parts what is either side).
// Returns { cells, sound (px of fresh wood it amounts to), across (px of b it crosses), angle }, or null.
// stress: heat steps between cells weaken them too (a quench).
export function weakestCut(b, at, { angle = 0, spread = Math.PI, tries = 12, shifts = 0, along = null, stress = false } = {}) {
    const g = gridOf(b);
    if (!g) return null;
    syncGrid(b);
    const { cols, rows, cell, x0, y0, mask } = g;
    const rules = cellRulesOf(b.customMeta.material);
    const reach = Math.hypot(cols, rows) * cell;
    const step = cell / 3;
    const seen = new Int32Array(cols * rows).fill(-1);
    let best = null;
    let mark = 0;
    for (let k = -shifts; k <= shifts; k++) {
        const ax = at.x + (along ? along.x * k * cell : 0);
        const ay = at.y + (along ? along.y * k * cell : 0);
        const p = toLocal(b, ax, ay);
        for (let n = 0; n < tries; n++) {
            const th = angle + (tries > 1 ? (spread * n) / tries - (spread < Math.PI ? spread / 2 : 0) : 0) - b.angle;
            const dx = Math.cos(th);
            const dy = Math.sin(th);
            mark++;
            const cells = [];
            let sum = 0, score = 0, t0 = Infinity, t1 = -Infinity;
            for (let t = -reach; t <= reach; t += step) {
                const i = Math.floor((p.x + dx * t - x0) / cell);
                const j = Math.floor((p.y + dy * t - y0) / cell);
                if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
                const c = j * cols + i;
                if (!mask[c] || g.state[c] === GONE) continue;
                if (t < t0) t0 = t;
                if (t > t1) t1 = t;
                if (seen[c] === mark) continue;
                seen[c] = mark;
                cells.push(c);
                const s = cellStrength(g, c, rules);
                sum += s;
                score += stress ? s / (1 + rules.stress * heatStep(g, c)) : s;
            }
            if (cells.length === 0) continue;
            const across = t1 - t0 + step;
            const mean = sum / cells.length;
            const rank = across * (score / cells.length);
            if (!best || rank < best.rank) best = { cells, sound: across * mean, across, angle: th + b.angle, rank };
        }
    }
    return best;
}

// These cells of b crack through: they are gone, and b is to be made again from what is left (burning.js)
export function crackCells(b, cells) {
    const g = gridOf(b);
    if (!g) return;
    for (const c of cells) {
        if (g.state[c] === GONE) continue;
        g.state[c] = GONE;
        g.gone++;
    }
    g.burnt = true;
    gridCount.cracks++;
}

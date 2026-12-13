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
// Stage 1 of the plan: only heat is per cell. A burning body is uniform (its fire is one fire, burning.js); burning,
// char, wet and acid per cell come in later stages.

// px: the side of a cell. setCellSize changes it (the lab compares 4, 8 and 16 px); a body that would need more than
// MAX_CELLS takes cells twice as big, and again, so a huge block costs no more than a big one.
let CELL = 8;
let MAX_CELLS = 4096;
// Cells inside a body even out by its material's conduct: conduct x DIFFUSE px² a second (wood 0.04: a hot spot
// spreads about 30 px in 10 s; metal 0.5: a hot end warms a 300 px bar in about a minute and a half)
const DIFFUSE = 2000;
const MOST_K = 0.24; // the most one pass may even out neighbours (above 0.25 the sums go unstable): more passes then
const MOST_PASSES = 12;
const EVEN = 0.004; // a grid whose cells all lie within this of each other is uniform again
// px: heat put in at a point goes into the cells within this of it (at least the one it is in), whatever their size,
// so a thing heats and lights the same with small cells or big
const SPOT = 12;
const WHOLE = new Set(['glass', 'ice', 'tnt', 'balloon']);
const SMALLEST = 8 * SPOT * SPOT; // px²: smaller things hold no cells (about 34x34)

// For the lab: how often each costly thing happens (builds, points read, heat put in at a point, cells stepped)
export const gridCount = { builds: 0, points: 0, spots: 0, stepped: 0, dropped: 0 };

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
    // (a fire is one fire, for now: burning.js; its cells come in a later stage)
    if (!meta || meta.isFluid || meta.terrain || meta.consumed || meta.burning) return false;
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
    for (let q = 0; q < g.n; q++) g.heat[g.idx[q]] = heat;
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
    const cols = Math.max(1, Math.ceil(w / cell));
    const rows = Math.max(1, Math.ceil(h / cell));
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
    return { gen, area: b.area, cell, cols, rows, x0, y0, mask, surf, skin, idx, n, heat: new Float32Array(cols * rows), mean: 0, hot: 0, spare: new Float32Array(cols * rows) };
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
    // (now and then, the grids of what has left the world go)
    if (++calls % 30 === 0 && active.size > 0) {
        const live = new Set(all);
        for (const b of active) {
            if (!live.has(b)) {
                b._grid = null;
                active.delete(b);
            }
        }
    }
    for (const b of active) {
        const g = gridOf(b);
        if (!g || !b.customMeta || b.customMeta.consumed || b.customMeta.burning) {
            b._grid = null;
            active.delete(b);
            continue;
        }
        syncGrid(b);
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
        if (hi - lo < EVEN) evenOut(b);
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

// Rewind: the cells of every grid that holds them, by body
export function gridSnapshot() {
    if (active.size === 0) return null;
    const out = [];
    for (const b of active) {
        const g = gridOf(b);
        if (g) out.push(b, g, g.heat.slice());
    }
    return out;
}

export function restoreGridSnapshot(snap) {
    for (const b of active) b._grid = null;
    active.clear();
    if (!snap) return;
    for (let i = 0; i < snap.length; i += 3) {
        const b = snap[i];
        const g = snap[i + 1];
        if (g.gen !== gen || Math.abs(g.area - b.area) > 1e-6 * g.area) continue;
        g.heat = snap[i + 2].slice();
        let sum = 0, hot = 0;
        for (let q = 0; q < g.n; q++) {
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

// For drawing: calls fn(x, y, size, heat) for every cell of b in its own frame
export function eachCell(b, fn) {
    const g = gridOf(b);
    if (!g) return false;
    for (let q = 0; q < g.n; q++) {
        const c = g.idx[q];
        fn(g.x0 + (c % g.cols) * g.cell, g.y0 + Math.floor(c / g.cols) * g.cell, g.cell, g.heat[c], g.surf[c]);
    }
    return true;
}

export function gridShape(b) {
    const g = gridOf(b);
    return g ? { cols: g.cols, rows: g.rows, x0: g.x0, y0: g.y0, cell: g.cell, mask: g.mask, heat: g.heat } : null;
}

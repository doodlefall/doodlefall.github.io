// The outline of a thing remade from its cells (physics/burning.js reshapeFromCells): its shape in the world is
// rectangles of cells, but it is drawn with a rough, burnt-looking edge round the cells it has left, the cells burnt
// away (GONE) left out at once, before it is remade. The edge is traced round the cells (through the middles of their
// sides, cutting their corners), rounded off a little, broken into short steps and pushed in and out by noise fixed to
// where it is in the layout of cells: a piece remade from a body keeps the body's layout, so its edge keeps its shape
// where its cells didn't change. Mostly bitten in (char crumbles away), a little out. In the body's own frame, as a
// Path2D (render/materials.js fills, clips and outlines with it as with acid's bitten outline). What hasn't burnt
// (glass and ice melting, anything acid ate) is drawn smooth instead: its edge round its cells' outer sides, its corners
// rounded, a gentle wave.
import { BURNING, GONE, SPENT } from '../physics/grid.js';

const STEP_PX = 2; // px: the rough edge's steps, crumbly to JAG px in and out...
const JAG = 1.4;
const BITE = 0.55; // cells: ...bitten in up to this...
const BULGE = 0.12; // ...and out up to this
const WIDE = 1.1; // the bites' noise: this many a cell, wide...
const NARROW = 3.5; // ...and narrow, a third as deep
const SMOOTH_OUT = 0.45; // cells: a smooth edge is pushed out this far, to about its cells' outer sides...
const SMOOTH_WAVE = 0.08; // ...and waves in and out this much

function hash2(x, y) {
    let s = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    s = Math.imul(s ^ (s >>> 13), 1274126177);
    s ^= s >>> 16;
    return (s >>> 0) / 4294967296;
}

// Smooth noise, 0..1, at lattice point (x, y) in cells: blends the hashes of a lattice `f` a cell round it
function noiseAt(x, y, f, salt) {
    const qx = x * f + salt;
    const qy = y * f - salt;
    const ix = Math.floor(qx);
    const iy = Math.floor(qy);
    const fx = qx - ix;
    const fy = qy - iy;
    const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// Marching squares over the cell middles: which sides of a square of four cell middles the edge joins, by which of
// them are in (1 top left, 2 top right, 4 bottom right, 8 bottom left). Sides: 0 top, 1 right, 2 bottom, 3 left.
// Diagonal pairs are kept apart (cells touching only at a corner are different pieces: grid.js cellPieces).
const SIDES = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [2, 3], [0, 2], [0, 1, 2, 3], [1, 2],
    [3, 1], [0, 1], [3, 0], []];

// The loops round the cells of g that are in (in its mask and not burnt away), in cells from the middle of cell 0
function loopsOf(g) {
    const { cols, rows, mask, state } = g;
    const inside = (i, j) => i >= 0 && j >= 0 && i < cols && j < rows && mask[j * cols + i] && state[j * cols + i] !== GONE;
    // (points on a doubled lattice: a side's middle, between two cell middles)
    const W = 2 * cols + 4;
    const key = (X, Y) => (Y + 2) * W + (X + 2);
    const links = new Map(); // point -> the points it joins
    const join = (p, q) => {
        let l = links.get(p);
        if (!l) links.set(p, (l = []));
        l.push(q);
    };
    const pointOf = (i, j, side) =>
        side === 0 ? key(2 * i + 1, 2 * j) : side === 1 ? key(2 * i + 2, 2 * j + 1) : side === 2 ? key(2 * i + 1, 2 * j + 2) : key(2 * i, 2 * j + 1);
    for (let j = -1; j < rows; j++) {
        for (let i = -1; i < cols; i++) {
            const m = (inside(i, j) ? 1 : 0) | (inside(i + 1, j) ? 2 : 0) | (inside(i + 1, j + 1) ? 4 : 0) | (inside(i, j + 1) ? 8 : 0);
            const s = SIDES[m];
            for (let k = 0; k < s.length; k += 2) {
                const p = pointOf(i, j, s[k]);
                const q = pointOf(i, j, s[k + 1]);
                join(p, q);
                join(q, p);
            }
        }
    }
    const loops = [];
    const done = new Set();
    for (const start of links.keys()) {
        if (done.has(start)) continue;
        const loop = [];
        let prev = -1;
        let at = start;
        while (!done.has(at)) {
            done.add(at);
            loop.push({ x: ((at % W) - 2) / 2, y: (Math.floor(at / W) - 2) / 2 });
            const l = links.get(at);
            const next = l[0] !== prev ? l[0] : l[1];
            prev = at;
            at = next;
        }
        if (loop.length >= 3) loops.push(loop);
    }
    return { loops, inside };
}

// One round of corner cutting (Chaikin): the 45° steps of the trace become a rounder line
function cutCorners(loop) {
    const out = [];
    for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    return out;
}

function roughPath(g, smooth) {
    const { loops, inside } = loopsOf(g);
    const path = new Path2D();
    const cell = g.cell;
    const ox = g.x0 + cell / 2;
    const oy = g.y0 + cell / 2;
    for (const raw of loops) {
        const loop = cutCorners(raw);
        // (which way is in, for this loop: try a little to the left of its first side)
        const a0 = loop[0], b0 = loop[1];
        const l0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
        const tx = (a0.x + b0.x) / 2 + ((b0.y - a0.y) / l0) * 0.3;
        const ty = (a0.y + b0.y) / 2 - ((b0.x - a0.x) / l0) * 0.3;
        const leftIn = inside(Math.round(tx), Math.round(ty));
        let first = true;
        for (let i = 0; i < loop.length; i++) {
            const a = loop[i];
            const b = loop[(i + 1) % loop.length];
            const ex = b.x - a.x;
            const ey = b.y - a.y;
            const len = Math.hypot(ex, ey);
            if (len < 1e-6) continue;
            // (the normal into the cells)
            let nx = ey / len, ny = -ex / len;
            if (!leftIn) {
                nx = -nx;
                ny = -ny;
            }
            const steps = Math.max(1, Math.round((len * cell) / STEP_PX));
            for (let k = 0; k < steps; k++) {
                const t = k / steps;
                const x = a.x + ex * t;
                const y = a.y + ey * t;
                let d;
                if (smooth) d = -SMOOTH_OUT + SMOOTH_WAVE * (noiseAt(x, y, WIDE, 0) - 0.5) * 2;
                else {
                    const n = 0.7 * noiseAt(x, y, WIDE, 0) + 0.3 * noiseAt(x, y, NARROW, 17);
                    d = n < 0.3 ? -BULGE * (1 - n / 0.3) : BITE * Math.pow((n - 0.3) / 0.5, 1.3); // (in: positive)
                    // (crumbs: fixed to where the step is on the lattice, a px-sized grid, so they hold still)
                    d += ((hash2(Math.round(x * cell), Math.round(y * cell) + 911) - 0.35) * JAG) / cell;
                }
                const px = ox + (x + nx * d) * cell;
                const py = oy + (y + ny * d) * cell;
                if (first) {
                    path.moveTo(px, py);
                    first = false;
                } else path.lineTo(px, py);
            }
        }
        path.closePath();
    }
    return path;
}

// Has fire been in its cells (any burning, or burnt out and still there)?
function fired(g) {
    const { idx, state } = g;
    for (let q = 0; q < g.n; q++) {
        const st = state[idx[q]];
        if (st === BURNING || st === SPENT) return true;
    }
    return false;
}

// The cells a piece covers that holds none (too small, or its grid was dropped): its parts are rectangles of cells,
// so its layout is read back off them, at its cell size (meta.cellSize, scaled as the piece has been since:
// meta.cellsArea), in its own frame
function layoutOf(b) {
    const meta = b.customMeta;
    const k = meta.cellsArea > 0 ? Math.sqrt(b.area / meta.cellsArea) : 1;
    const cell = (meta.cellSize || 8) * k;
    const ca = Math.cos(b.angle);
    const sa = Math.sin(b.angle);
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const polys = parts.map(p => p.vertices.map(v => {
        const dx = v.x - b.position.x;
        const dy = v.y - b.position.y;
        const q = { x: dx * ca + dy * sa, y: -dx * sa + dy * ca };
        if (q.x < minX) minX = q.x;
        if (q.x > maxX) maxX = q.x;
        if (q.y < minY) minY = q.y;
        if (q.y > maxY) maxY = q.y;
        return q;
    }));
    if (!(maxX > minX) || !(maxY > minY)) return null;
    const cols = Math.max(1, Math.round((maxX - minX) / cell));
    const rows = Math.max(1, Math.round((maxY - minY) / cell));
    const x0 = minX + (maxX - minX - cols * cell) / 2;
    const y0 = minY + (maxY - minY - rows * cell) / 2;
    const mask = new Uint8Array(cols * rows);
    const inPoly = (poly, x, y) => {
        let sign = 0;
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i];
            const c = poly[(i + 1) % poly.length];
            const cross = (c.x - a.x) * (y - a.y) - (c.y - a.y) * (x - a.x);
            if (Math.abs(cross) < 1e-9) continue;
            const s = cross > 0 ? 1 : -1;
            if (sign === 0) sign = s;
            else if (s !== sign) return false;
        }
        return true;
    };
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const x = x0 + (i + 0.5) * cell;
            const y = y0 + (j + 0.5) * cell;
            for (const poly of polys) if (inPoly(poly, x, y)) { mask[j * cols + i] = 1; break; }
        }
    }
    return { cell, cols, rows, x0, y0, mask, state: new Uint8Array(cols * rows) };
}

// b's outline, in its own frame, or null when it holds no cells: rough once fire has been in it, else smooth. Made
// again when cells go, or when fire first reaches it. One that holds none (layoutOf) is rough when it has burnt.
const made = new WeakMap(); // body -> { mask, gone, cell, rough, path } (or { loose, area, rough, path })
export function cellOutline(b) {
    const g = b._grid;
    if (!g) {
        const meta = b.customMeta;
        const rough = meta.burnTotal > 0 || !!meta.burning;
        const o = made.get(b);
        if (o && o.loose && o.area === b.area && o.rough === rough) return o.path;
        const lay = layoutOf(b);
        if (!lay) return null;
        const path = roughPath(lay, !rough);
        made.set(b, { loose: true, area: b.area, rough, path });
        return path;
    }
    const o = made.get(b);
    const same = o && o.mask === g.mask && o.gone === g.gone && o.cell === g.cell;
    if (same && o.rough) return o.path;
    const rough = fired(g);
    if (same && !rough) return o.path;
    const path = roughPath(g, !rough);
    made.set(b, { mask: g.mask, gone: g.gone, cell: g.cell, rough, path });
    return path;
}

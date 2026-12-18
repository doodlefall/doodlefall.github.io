// Cutting round bites out of the ground. The earth under a stretch of ground is a polygon, and a black hole
// that eats ground (toys/holes/ground.js) takes a disc out of it: a dent in its outline, a cave, a tunnel
// that splits it in two. Pure geometry, no world access, so it can be tried on its own.
//
// A polygon is a list of corners { x, y, f }. f says what the edge from that corner to the next one is:
export const INSIDE = 0; // a cut through solid earth (the seam with the next stretch, the bottom of the world)
export const SURFACE = 1; // the land's own surface
export const DUG = 2; // the wall of something a hole dug out

const TOUCH = 1e-7; // px: a crossing closer than this to a corner can't be told from one through the corner
const SAME_POINT = 0.02; // px: corners closer than this are one corner
const BIG = 1e5; // px: further than anything in the world

const cross = (ax, ay, bx, by) => ax * by - ay * bx;

// Twice the area, positive or negative by which way round the corners go
function twiceArea(poly) {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        a += p.x * q.y - q.x * p.y;
    }
    return a;
}

export function areaOf(poly) {
    return Math.abs(twiceArea(poly)) / 2;
}

function lengthAround(poly) {
    let len = 0;
    for (let i = 0; i < poly.length; i++) {
        const q = poly[(i + 1) % poly.length];
        len += Math.hypot(q.x - poly[i].x, q.y - poly[i].y);
    }
    return len;
}

// The same polygon with its corners the other way round (each edge keeps its f)
function reversed(poly) {
    const n = poly.length;
    const out = [];
    for (let k = 0; k < n; k++) {
        const v = poly[n - 1 - k];
        out.push({ x: v.x, y: v.y, f: poly[(2 * n - 2 - k) % n].f });
    }
    return out;
}

const positive = poly => (twiceArea(poly) < 0 ? reversed(poly) : poly);

export function pointInPoly(poly, x, y) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if ((a.y > y) !== (b.y > y) && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) inside = !inside;
    }
    return inside;
}

// A polygon around the circle (its sides touch it), with corners close enough to look round. turn: radians
export function discPoly(cx, cy, r, turn = 0) {
    const n = Math.max(10, Math.min(40, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - 1.2 / r)))));
    const out = [];
    const reach = r / Math.cos(Math.PI / n);
    for (let i = 0; i < n; i++) {
        const a = turn + (i / n) * Math.PI * 2;
        out.push({ x: cx + Math.cos(a) * reach, y: cy + Math.sin(a) * reach });
    }
    return positive(out);
}

// Where the edges of P cross the edges of C: [{ i, j, t, u, x, y, enters }], with enters saying whether P
// goes into C there. null when a crossing is too close to a corner to call, or two edges lie along each other.
function crossings(P, C) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const v of C) {
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
    }
    const hits = [];
    for (let i = 0; i < P.length; i++) {
        const a = P[i];
        const b = P[(i + 1) % P.length];
        if (Math.max(a.x, b.x) < minX || Math.min(a.x, b.x) > maxX || Math.max(a.y, b.y) < minY || Math.min(a.y, b.y) > maxY) continue;
        const rx = b.x - a.x;
        const ry = b.y - a.y;
        const lenP = Math.hypot(rx, ry);
        if (lenP < 1e-9) return null;
        for (let j = 0; j < C.length; j++) {
            const c = C[j];
            const d = C[(j + 1) % C.length];
            const sx = d.x - c.x;
            const sy = d.y - c.y;
            const lenC = Math.hypot(sx, sy);
            const qx = c.x - a.x;
            const qy = c.y - a.y;
            const den = cross(rx, ry, sx, sy);
            if (Math.abs(den) < 1e-12 * lenP * lenC) {
                // Side by side: only trouble when they lie on one line and overlap
                if (Math.abs(cross(qx, qy, rx, ry)) > TOUCH * lenP) continue;
                const t0 = (qx * rx + qy * ry) / (lenP * lenP);
                const t1 = ((d.x - a.x) * rx + (d.y - a.y) * ry) / (lenP * lenP);
                if (Math.max(t0, t1) < 0 || Math.min(t0, t1) > 1) continue;
                return null;
            }
            const t = cross(qx, qy, sx, sy) / den;
            const u = cross(qx, qy, rx, ry) / den;
            const tt = TOUCH / lenP;
            const uu = TOUCH / lenC;
            if (t < -tt || t > 1 + tt || u < -uu || u > 1 + uu) continue;
            if (t < tt || t > 1 - tt || u < uu || u > 1 - uu) return null;
            hits.push({ i, j, t, u, x: a.x + rx * t, y: a.y + ry * t, enters: den < 0, p: -1, c: -1, used: false });
        }
    }
    return hits;
}

// P and C as rings of corners with the crossings set in where they fall
function rings(P, C, hits) {
    const onP = P.map(() => []);
    const onC = C.map(() => []);
    hits.forEach(h => {
        onP[h.i].push(h);
        onC[h.j].push(h);
    });
    const ringP = [];
    const ringC = [];
    P.forEach((v, i) => {
        ringP.push({ x: v.x, y: v.y, f: v.f, hit: null });
        onP[i].sort((a, b) => a.t - b.t).forEach(h => {
            h.p = ringP.length;
            ringP.push({ x: h.x, y: h.y, f: v.f, hit: h });
        });
    });
    C.forEach((v, j) => {
        ringC.push({ x: v.x, y: v.y, hit: null });
        onC[j].sort((a, b) => a.u - b.u).forEach(h => {
            h.c = ringC.length;
            ringC.push({ x: h.x, y: h.y, hit: h });
        });
    });
    return { ringP, ringC };
}

// P cut by the convex polygon C (both with positive area): what of P lies outside C (keep: 'outside') or
// inside it ('inside'). The new edges, along C, get f = flag. Returns
//     { polys }            the pieces
//     { polys, same }      C doesn't cross P's outline, and what is kept is all of P (same) or none of it
//     { hole: true }       'outside' only: C lies right inside P, so the answer would have a hole in it
//     null                 a crossing too close to call: try again with C a hair different
function cut(P, C, keep, flag) {
    const hits = crossings(P, C);
    if (!hits) return null;
    if (hits.length === 0) {
        const pInC = pointInPoly(C, P[0].x, P[0].y);
        if (keep === 'outside') {
            if (pInC) return { polys: [], same: false };
            if (pointInPoly(P, C[0].x, C[0].y)) return { hole: true };
            return { polys: [P], same: true };
        }
        if (pInC) return { polys: [P], same: true };
        if (pointInPoly(P, C[0].x, C[0].y)) return { polys: [C.map(v => ({ x: v.x, y: v.y, f: flag }))], same: false };
        return { polys: [], same: false };
    }
    if (hits.length % 2) return null;
    const { ringP, ringC } = rings(P, C, hits);
    const outside = keep === 'outside';
    const limit = (ringP.length + ringC.length) * 2 + 8;
    let steps = 0;
    const polys = [];
    for (const start of hits) {
        // A piece's outline starts where P comes into the part that is kept
        if (start.used || start.enters === outside) continue;
        const poly = [];
        let h = start;
        do {
            // Along P, through the part that is kept, to where it leaves it
            h.used = true;
            let k = h.p;
            poly.push({ x: h.x, y: h.y, f: ringP[k].f });
            k = (k + 1) % ringP.length;
            while (!ringP[k].hit) {
                poly.push({ x: ringP[k].x, y: ringP[k].y, f: ringP[k].f });
                k = (k + 1) % ringP.length;
                if (++steps > limit) return null;
            }
            const e = ringP[k].hit;
            if (e.used || e.enters !== outside) return null;
            e.used = true;
            // Along C, inside P, to where P comes back: backwards round C when the outside of C is kept
            poly.push({ x: e.x, y: e.y, f: flag });
            const dir = outside ? ringC.length - 1 : 1;
            let m = (e.c + dir) % ringC.length;
            while (!ringC[m].hit) {
                poly.push({ x: ringC[m].x, y: ringC[m].y, f: flag });
                m = (m + dir) % ringC.length;
                if (++steps > limit) return null;
            }
            h = ringC[m].hit;
            if (h.enters === outside || (h.used && h !== start)) return null;
        } while (h !== start);
        polys.push(poly);
    }
    if (hits.some(h => !h.used)) return null;
    return { polys, same: false };
}

// Corners that sit on top of each other become one
function tidy(poly) {
    const out = [];
    for (const v of poly) {
        const last = out[out.length - 1];
        if (last && Math.hypot(v.x - last.x, v.y - last.y) < SAME_POINT) last.f = v.f;
        else out.push({ x: v.x, y: v.y, f: v.f });
    }
    while (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < SAME_POINT) out.pop();
    return out;
}

// Ramer-Douglas-Peucker over points[from..to]: marks the ones to keep
function keepFar(points, from, to, eps, keep) {
    if (to - from < 2) return;
    const a = points[from];
    const b = points[to];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len2 = ex * ex + ey * ey;
    let far = -1;
    let most = eps;
    for (let i = from + 1; i < to; i++) {
        const p = points[i];
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / len2)) : 0;
        const d = Math.hypot(p.x - a.x - ex * t, p.y - a.y - ey * t);
        if (d > most) {
            most = d;
            far = i;
        }
    }
    if (far < 0) return;
    keep[far] = true;
    keepFar(points, from, far, eps, keep);
    keepFar(points, far, to, eps, keep);
}

// Dug walls are made of many overlapping round bites: corners that add nothing to their shape are dropped,
// or a long tunnel's outline would grow with every bite
const DUG_EPS = 1; // px a dug wall may stray from the bites that made it

function smoothDug(poly) {
    const n = poly.length;
    if (n < 5) return poly;
    // Start at a corner where a dug wall doesn't run through, so no wall wraps round the end of the list
    let first = -1;
    for (let i = 0; i < n && first < 0; i++) {
        if (!(poly[i].f === DUG && poly[(i + n - 1) % n].f === DUG)) first = i;
    }
    if (first < 0) return poly; // dug all the way round: left as it is
    const pts = [];
    for (let k = 0; k < n; k++) pts.push(poly[(first + k) % n]);
    const keep = pts.map(() => false);
    let i = 0;
    while (i < n) {
        keep[i] = true;
        if (pts[i].f !== DUG) {
            i++;
            continue;
        }
        let j = i;
        while (j < n && pts[j].f === DUG) j++;
        // The wall runs from corner i to corner j (the first corner again when j is n)
        const run = pts.slice(i, j);
        run.push(pts[j % n]);
        const kept = run.map(() => false);
        keepFar(run, 0, run.length - 1, DUG_EPS, kept);
        for (let k = 1; k < run.length - 1; k++) if (kept[k]) keep[i + k] = true;
        i = j;
    }
    return pts.filter((_, k) => keep[k]);
}

// What is too small to be left behind goes down with the bite: a scrap of less than `area` px², or a
// sliver thinner than about `width` px
export const SCRAP = { area: 150, width: 5 };

function worthKeeping(poly, scrap) {
    if (poly.length < 3) return false;
    const area = areaOf(poly);
    return area >= scrap.area && (2 * area) / lengthAround(poly) >= scrap.width / 2;
}

const round2 = v => Math.round(v * 100) / 100;

function finish(polys, scrap) {
    return polys
        .map(poly => tidy(smoothDug(tidy(poly)).map(v => ({ x: round2(v.x), y: round2(v.y), f: v.f }))))
        .filter(poly => worthKeeping(poly, scrap));
}

// The two halves of P either side of the upright line at x (their new edges are INSIDE), or null
function splitUpright(P, x) {
    const left = positive([{ x: -BIG, y: -BIG }, { x, y: -BIG }, { x, y: BIG }, { x: -BIG, y: BIG }]);
    const right = positive([{ x, y: -BIG }, { x: BIG, y: -BIG }, { x: BIG, y: BIG }, { x, y: BIG }]);
    const a = cut(P, left, 'inside', INSIDE);
    const b = a && cut(P, right, 'inside', INSIDE);
    if (!a || !b) return null;
    return [...a.polys, ...b.polys].map(tidy).filter(p => p.length >= 3);
}

const TRIES = 8;

// The earth polygon `poly` with a disc taken out of it: { polys, changed }. polys: what is left, each a
// polygon whose new edges are DUG (none when it is all gone; scraps too small to matter are dropped).
// changed: false when the disc doesn't reach the polygon. null when the cut can't be made soundly: then
// nothing should be changed.
export function biteOut(poly, cx, cy, r, scrap = SCRAP) {
    const P = positive(tidy(poly));
    if (P.length < 3) return null;
    for (let attempt = 0; attempt < TRIES; attempt++) {
        // Each try turns the disc a little and makes it a hair bigger, so a corner that fell on an edge doesn't again
        const disc = discPoly(cx, cy, r * (1 + attempt * 2e-4), 0.3711 + attempt * 0.2113);
        const res = cut(P, disc, 'outside', DUG);
        if (!res) continue;
        if (res.same) return { polys: [poly], changed: false };
        if (!res.hole) return { polys: finish(res.polys, scrap), changed: true };
        // The disc lies right inside the earth. A polygon can't have a hole in it, so the earth is split in
        // two down the middle of the disc first: each half then loses half a disc from its cut side.
        const halves = splitUpright(P, cx + 0.137 + attempt * 0.291);
        if (!halves) continue;
        const out = [];
        let ok = true;
        for (const half of halves) {
            const part = cut(positive(half), disc, 'outside', DUG);
            if (!part || part.hole) {
                ok = false;
                break;
            }
            out.push(...part.polys);
        }
        if (ok) return { polys: finish(out, scrap), changed: true };
    }
    return null;
}

// A plain shape (a list of { x, y }) with a disc taken out: the pieces left, as lists of { x, y }. The shape
// itself when the disc misses it or lies right inside it; null when the cut can't be made.
export function shapeMinusDisc(shape, cx, cy, r) {
    const P = positive(tidy(shape.map(v => ({ x: v.x, y: v.y, f: INSIDE }))));
    if (P.length < 3) return null;
    for (let attempt = 0; attempt < TRIES; attempt++) {
        const res = cut(P, discPoly(cx, cy, r * (1 + attempt * 2e-4), 0.3711 + attempt * 0.2113), 'outside', INSIDE);
        if (!res) continue;
        if (res.same || res.hole) return [shape];
        return res.polys.map(tidy).filter(p => p.length >= 3 && areaOf(p) > 20).map(p => p.map(v => ({ x: round2(v.x), y: round2(v.y) })));
    }
    return null;
}

const MIN_TRIANGLE = 0.25; // px²: a thinner triangle than this is left out

function inTriangle(p, a, b, c) {
    return cross(b.x - a.x, b.y - a.y, p.x - a.x, p.y - a.y) >= 0
        && cross(c.x - b.x, c.y - b.y, p.x - b.x, p.y - b.y) >= 0
        && cross(a.x - c.x, a.y - c.y, p.x - c.x, p.y - c.y) >= 0;
}

// A polygon (a list of { x, y }) as triangles that cover it, each a list of three { x, y }: a physics
// body can only be made of shapes without dents. null when the polygon crosses itself.
export function trianglesOf(shape) {
    const pts = positive(tidy(shape.map(v => ({ x: v.x, y: v.y, f: INSIDE }))));
    const left = pts.map((_, i) => i);
    const triangles = [];
    const keep = (a, b, c) => {
        if (cross(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y) / 2 >= MIN_TRIANGLE) {
            triangles.push([{ x: a.x, y: a.y }, { x: b.x, y: b.y }, { x: c.x, y: c.y }]);
        }
    };
    while (left.length > 3) {
        // Cut off a corner that sticks out and has no other corner inside it; of those, the least pointed
        // one, so that few slivers are made
        let best = -1;
        let most = -Infinity;
        for (let k = 0; k < left.length; k++) {
            const a = pts[left[(k + left.length - 1) % left.length]];
            const b = pts[left[k]];
            const c = pts[left[(k + 1) % left.length]];
            const turn = cross(b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y);
            if (turn < 0) continue; // a dent
            if (turn < 1e-9) {
                // On a straight line between its neighbours: it adds nothing
                best = k;
                most = Infinity;
                break;
            }
            let free = true;
            for (let m = 0; m < left.length && free; m++) {
                const p = pts[left[m]];
                if (p !== a && p !== b && p !== c && inTriangle(p, a, b, c)) free = false;
            }
            if (!free) continue;
            // (how square the corner is: twice the area over the product of its two sides)
            const square = turn / (Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) || 1);
            if (square > most) {
                most = square;
                best = k;
            }
        }
        if (best < 0) return null;
        if (most !== Infinity) {
            keep(pts[left[(best + left.length - 1) % left.length]], pts[left[best]], pts[left[(best + 1) % left.length]]);
        }
        left.splice(best, 1);
    }
    if (left.length === 3) keep(pts[left[0]], pts[left[1]], pts[left[2]]);
    return triangles;
}

// How far the point is from the earth in the polygon: 0 inside it. Its surface and dug walls are strokes
// half px thick, so they are met that much sooner; a cut through the earth is no thicker than a line.
export function gapToEarth(poly, x, y, half) {
    if (pointInPoly(poly, x, y)) return 0;
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const len2 = ex * ex + ey * ey;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / len2)) : 0;
        const d = Math.hypot(x - a.x - ex * t, y - a.y - ey * t) - (a.f === INSIDE ? 0 : half);
        if (d < best) best = d;
    }
    return Math.max(0, best);
}

// The stretches of a polygon's outline that are real walls (f other than INSIDE), each a list of corners
// in order; one that goes all the way round ends on the corner it started at. only: just the edges with
// that f.
export function wallsOf(poly, only = null) {
    const n = poly.length;
    const is = i => (only === null ? poly[i].f !== INSIDE : poly[i].f === only);
    let first = -1;
    for (let i = 0; i < n && first < 0; i++) if (is(i) && !is((i + n - 1) % n)) first = i;
    if (first < 0) {
        if (n === 0 || !is(0)) return [];
        return [[...poly, poly[0]]];
    }
    const walls = [];
    let run = null;
    for (let k = 0; k < n; k++) {
        const i = (first + k) % n;
        if (is(i)) {
            if (!run) run = [poly[i]];
            run.push(poly[(i + 1) % n]);
        } else if (run) {
            walls.push(run);
            run = null;
        }
    }
    if (run) walls.push(run);
    return walls;
}

// Where new drawings may go. Two solid bodies created across each other get pushed apart when the world
// runs, so the drawing tools let theirs in wherever they are drawn, except inside a jelly (insideJelly),
// where nothing could push them out again. Spray and rope beads, which come many to a drag, skip a spot
// whose middle is already taken (centreTaken), so holding still doesn't pile them up. Terrain and the
// level editor's ball are still kept out of things (overlapsScene).
import { Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { outlinesOf } from './jelly.js';
import { partsOverlap } from './queries.js';

function convexParts(b) {
    return b.parts.length > 1 ? b.parts.slice(1) : [b];
}

function boundsOverlap(a, b) {
    return a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.y <= b.max.y && a.max.y >= b.min.y;
}

export function bodiesTouch(a, b) {
    if (!boundsOverlap(a.bounds, b.bounds)) return false;
    for (const p of convexParts(a)) {
        for (const q of convexParts(b)) {
            if (!boundsOverlap(p.bounds, q.bounds)) continue;
            if (partsOverlap(p, q)) return true;
        }
    }
    return false;
}

// Distance from a point to a convex part's outline: 0 inside it
function pointGap(pt, part) {
    const vs = part.vertices;
    let pos = false;
    let neg = false;
    let best = Infinity;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const a = vs[j];
        const b = vs[i];
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        // Inside a convex outline the point is on the same side of every edge
        const side = ex * (pt.y - a.y) - ey * (pt.x - a.x);
        if (side > 0) pos = true;
        else if (side < 0) neg = true;
        const len = ex * ex + ey * ey || 1;
        const t = Math.max(0, Math.min(1, ((pt.x - a.x) * ex + (pt.y - a.y) * ey) / len));
        const dx = a.x + ex * t - pt.x;
        const dy = a.y + ey * t - pt.y;
        best = Math.min(best, dx * dx + dy * dy);
    }
    return pos && neg ? Math.sqrt(best) : 0;
}

// How far apart two convex parts are (0 when they touch)
function partGap(p, q) {
    if (p.circleRadius) return Math.max(0, pointGap(p.position, q) - p.circleRadius);
    if (q.circleRadius) return Math.max(0, pointGap(q.position, p) - q.circleRadius);
    // (The fire model asks this for every hot thing and what lies near it, thousands of times a second in a burning
    // heap. Parts whose corners' boxes don't overlap can't overlap: the overlap test is skipped for them. Then the
    // nearest of each one's corners to the other's outline, where a corner further from the other's box than the
    // nearest found so far can't be nearer, and is skipped. The squared gaps are compared and the root taken once:
    // the same number as the nearest of the roots.)
    boxOf(p.vertices, boxP);
    boxOf(q.vertices, boxQ);
    const apart = boxP[2] < boxQ[0] || boxQ[2] < boxP[0] || boxP[3] < boxQ[1] || boxQ[3] < boxP[1];
    if (!apart && partsOverlap(p, q)) return 0;
    const d2 = cornersGap2(p.vertices, q.vertices, boxQ, cornersGap2(q.vertices, p.vertices, boxP, Infinity));
    return d2 === 0 ? 0 : Math.sqrt(d2);
}

const boxP = new Float64Array(4);
const boxQ = new Float64Array(4);

// The box around these corners: x0, y0, x1, y1
function boxOf(vs, out) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < vs.length; i++) {
        const v = vs[i];
        if (v.x < x0) x0 = v.x;
        if (v.x > x1) x1 = v.x;
        if (v.y < y0) y0 = v.y;
        if (v.y > y1) y1 = v.y;
    }
    out[0] = x0;
    out[1] = y0;
    out[2] = x1;
    out[3] = y1;
}

// The least of best2 and the squared gaps from these corners to the outline vs (box: its box) (0: one is inside it)
function cornersGap2(corners, vs, box, best2) {
    const x0 = box[0], y0 = box[1], x1 = box[2], y1 = box[3];
    for (let k = 0; k < corners.length; k++) {
        const pt = corners[k];
        const bx = Math.max(0, x0 - pt.x, pt.x - x1);
        const by = Math.max(0, y0 - pt.y, pt.y - y1);
        // (with room to spare for rounding: a corner as near as the best is always measured)
        if ((bx * bx + by * by) * (1 - 1e-9) > best2) continue;
        let pos = false;
        let neg = false;
        let near = Infinity;
        for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
            const a = vs[j];
            const b = vs[i];
            const ex = b.x - a.x;
            const ey = b.y - a.y;
            const side = ex * (pt.y - a.y) - ey * (pt.x - a.x);
            if (side > 0) pos = true;
            else if (side < 0) neg = true;
            const len = ex * ex + ey * ey || 1;
            const t = Math.max(0, Math.min(1, ((pt.x - a.x) * ex + (pt.y - a.y) * ey) / len));
            const dx = a.x + ex * t - pt.x;
            const dy = a.y + ey * t - pt.y;
            near = Math.min(near, dx * dx + dy * dy);
        }
        if (!(pos && neg)) return 0; // (inside, as pointGap has it)
        if (near < best2) best2 = near;
    }
    return best2;
}

// The gap between two bodies, when it is at most reach; Infinity when they are further apart than that
export function gapWithin(a, b, reach) {
    const ab = a.bounds;
    const bb = b.bounds;
    if (ab.min.x > bb.max.x + reach || ab.max.x < bb.min.x - reach || ab.min.y > bb.max.y + reach || ab.max.y < bb.min.y - reach) {
        return Infinity;
    }
    // (over the parts in place: no lists made)
    const ap = a.parts;
    const bp = b.parts;
    const an = ap.length > 1 ? ap.length : 1;
    const bn = bp.length > 1 ? bp.length : 1;
    let best = Infinity;
    for (let i = an > 1 ? 1 : 0; i < an; i++) {
        const p = an > 1 ? ap[i] : a;
        const pb = p.bounds;
        for (let j = bn > 1 ? 1 : 0; j < bn; j++) {
            const q = bn > 1 ? bp[j] : b;
            const qb = q.bounds;
            if (pb.min.x > qb.max.x + reach || pb.max.x < qb.min.x - reach || pb.min.y > qb.max.y + reach || pb.max.y < qb.min.y - reach) {
                continue;
            }
            best = Math.min(best, partGap(p, q));
            if (best === 0) return 0;
        }
    }
    return best <= reach ? best : Infinity;
}

// Where two bodies within reach of each other meet, about: the middle of where the boxes of their nearest two parts
// overlap (each grown by reach). For two fixed things that pass heat (materials.js findStaticLinks), which the physics
// engine makes no contact for: a beam's end against a post meets it at the end, not at the beam's middle.
export function meetingPoint(a, b, reach) {
    let best = Infinity;
    let p0 = null;
    let q0 = null;
    for (const p of convexParts(a)) {
        for (const q of convexParts(b)) {
            const pb = p.bounds;
            const qb = q.bounds;
            if (pb.min.x > qb.max.x + reach || pb.max.x < qb.min.x - reach || pb.min.y > qb.max.y + reach || pb.max.y < qb.min.y - reach) continue;
            const gap = partGap(p, q);
            if (gap < best) {
                best = gap;
                p0 = pb;
                q0 = qb;
            }
        }
    }
    if (!p0) return null;
    const x0 = Math.max(p0.min.x, q0.min.x - reach);
    const x1 = Math.min(p0.max.x, q0.max.x + reach);
    const y0 = Math.max(p0.min.y, q0.min.y - reach);
    const y1 = Math.min(p0.max.y, q0.max.y + reach);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

// Even-odd ray test: works for the concave outlines of stretched jellies too
function pointInPolygon(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

// Do the segments a-b and c-d cross?
function segmentsCross(a, b, c, d) {
    const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    return (side(c, d, a) > 0) !== (side(c, d, b) > 0) && (side(a, b, c) > 0) !== (side(a, b, d) > 0);
}

// Does a body reach into the space a ring of points encloses? Its middle or a corner of it lies in there,
// its outline crosses the ring's (a long thin line right across a small ring has no corner inside), or
// the ring lies inside the body (a big shape drawn over a whole jelly).
function reachesInto(body, ring) {
    if (pointInPolygon(body.position, ring)) return true;
    for (const part of convexParts(body)) {
        const vs = part.vertices;
        if (ring.some(p => pointInPolygon(p, vs))) return true;
        for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
            if (pointInPolygon(vs[i], ring)) return true;
            for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
                if (segmentsCross(vs[j], vs[i], ring[l], ring[k])) return true;
            }
        }
    }
    return false;
}

function ignored(o) {
    const m = o.customMeta || {};
    return m.isFluid || m.isArenaBound || m.consumed;
}

// A jelly is a ring of beads with empty space inside. Would any of these new bodies (not yet in the world)
// reach into that space, past the middle of the beads? Nothing could push them out of it again.
export function insideJelly(newBodies) {
    const fresh = new Set(newBodies);
    for (const body of newBodies) {
        if (ignored(body)) continue;
        for (const g of state.jellyGroups) {
            if (body.isStatic && g.nodes.every(n => n.isStatic)) continue;
            if (g.perimeter.some(n => fresh.has(n))) continue;
            for (const outline of outlinesOf(g)) {
                const ring = outline.perimeter.map(n => n.position);
                if (ring.length >= 3 && reachesInto(body, ring)) return true;
            }
        }
    }
    return false;
}

// Would these new bodies (not yet in the world) end up inside something that is?
// Static pieces may cross other static pieces: only moving things get shoved apart.
export function overlapsScene(newBodies) {
    const fresh = new Set(newBodies);
    const others = Composite.allBodies(world).filter(o => !fresh.has(o) && !ignored(o));
    for (const body of newBodies) {
        if (ignored(body)) continue;
        for (const o of others) {
            if (body.isStatic && o.isStatic) continue;
            if (bodiesTouch(body, o)) return true;
        }
    }
    return insideJelly(newBodies);
}

// Is the middle of this new body (not yet in the world) inside something that is?
export function centreTaken(body) {
    const pt = body.position;
    return Composite.allBodies(world).some(o => o !== body && !ignored(o)
        && pt.x >= o.bounds.min.x && pt.x <= o.bounds.max.x && pt.y >= o.bounds.min.y && pt.y <= o.bounds.max.y
        && convexParts(o).some(p => pointInPolygon(pt, p.vertices)));
}

// Is this point under any of these new bodies?
export function coversPoint(newBodies, pt) {
    return newBodies.some(b => convexParts(b).some(p => pointInPolygon(pt, p.vertices)));
}

// A new jelly's own inside must be empty too
export function jellyEnclosesScene(jellyGroup) {
    const ring = jellyGroup.perimeter.map(n => n.position);
    const fresh = new Set(jellyGroup.nodes);
    return Composite.allBodies(world).some(o => !fresh.has(o) && !ignored(o) && pointInPolygon(o.position, ring));
}

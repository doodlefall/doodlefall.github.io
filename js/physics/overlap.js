// Keeping new drawings from being created inside things that are already there.
// Two solid bodies created on top of each other get shoved apart violently, so drawing tools check first.
// A drawing that only just overlaps something isn't thrown away for it: it is moved clear (moveClear), and
// a freehand line keeps the stretch of it that is free (freeStretch).
import { Body, Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { outlinesOf } from './jelly.js';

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
            const hit = Matter.Collision.collides(p, q);
            if (hit && hit.collided) return true;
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
    const hit = Matter.Collision.collides(p, q);
    if (hit && hit.collided) return 0;
    let best = Infinity;
    for (const v of p.vertices) best = Math.min(best, pointGap(v, q));
    for (const v of q.vertices) best = Math.min(best, pointGap(v, p));
    return best;
}

// The gap between two bodies, when it is at most reach; Infinity when they are further apart than that
export function gapWithin(a, b, reach) {
    const ab = a.bounds;
    const bb = b.bounds;
    if (ab.min.x > bb.max.x + reach || ab.max.x < bb.min.x - reach || ab.min.y > bb.max.y + reach || ab.max.y < bb.min.y - reach) {
        return Infinity;
    }
    let best = Infinity;
    for (const p of convexParts(a)) {
        for (const q of convexParts(b)) {
            const pb = p.bounds;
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

function samplePoints(body) {
    const pts = [body.position];
    convexParts(body).forEach(p => p.vertices.forEach(v => pts.push(v)));
    return pts;
}

function ignored(o) {
    const m = o.customMeta || {};
    return m.isFluid || m.isArenaBound || m.consumed;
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
        // A jelly is a ring of beads with empty space inside: that space is taken too
        for (const g of state.jellyGroups) {
            if (body.isStatic && g.nodes.every(n => n.isStatic)) continue;
            if (g.perimeter.some(n => fresh.has(n))) continue;
            for (const outline of outlinesOf(g)) {
                const ring = outline.perimeter.map(n => n.position);
                if (ring.length >= 3 && samplePoints(body).some(p => pointInPolygon(p, ring))) return true;
            }
        }
    }
    return false;
}

// A new jelly's own inside must be empty too
export function jellyEnclosesScene(jellyGroup) {
    const ring = jellyGroup.perimeter.map(n => n.position);
    const fresh = new Set(jellyGroup.nodes);
    return Composite.allBodies(world).some(o => !fresh.has(o) && !ignored(o) && pointInPolygon(o.position, ring));
}

// ---- Making room for a drawing that only just overlaps something ------------------------------------
const CLEAR = 0.5; // px left between the two afterwards

// Where a new body is deepest in one that is in the world: how deep, and the way out for the new one
function deepestOverlap(fresh, other) {
    if (!boundsOverlap(fresh.bounds, other.bounds)) return null;
    let worst = null;
    for (const p of convexParts(fresh)) {
        for (const q of convexParts(other)) {
            if (!boundsOverlap(p.bounds, q.bounds)) continue;
            const hit = Matter.Collision.collides(p, q);
            if (!hit || !hit.collided || (worst && hit.depth <= worst.depth)) continue;
            // The shortest way apart is along the normal: the side of it that takes p away from q
            const away = hit.normal.x * (p.position.x - q.position.x) + hit.normal.y * (p.position.y - q.position.y) < 0 ? -1 : 1;
            worst = { depth: hit.depth, x: hit.normal.x * away, y: hit.normal.y * away };
        }
    }
    return worst;
}

// Move new bodies (not yet in the world), all together, out of what they overlap, if that takes no more
// than `give` px in all: true when they are clear. If it takes more, they stay where they were.
export function moveClear(newBodies, give) {
    const fresh = new Set(newBodies);
    const others = Composite.allBodies(world).filter(o => !fresh.has(o) && !ignored(o));
    const shift = (x, y) => newBodies.forEach(b => Body.translate(b, { x, y }));
    let x = 0;
    let y = 0;
    // Out of the deepest overlap first, then out of what that pushed them into, and so on
    for (let turn = 0; turn < 12; turn++) {
        let worst = null;
        for (const body of newBodies) {
            if (ignored(body)) continue;
            for (const o of others) {
                if (body.isStatic && o.isStatic) continue;
                const hit = deepestOverlap(body, o);
                if (hit && (!worst || hit.depth > worst.depth)) worst = hit;
            }
        }
        if (!worst) {
            if (!overlapsScene(newBodies)) return true;
            break; // inside a jelly: there is no short way out of that
        }
        const step = worst.depth + CLEAR;
        if (Math.hypot(x + worst.x * step, y + worst.y * step) > give) break;
        shift(worst.x * step, worst.y * step);
        x += worst.x * step;
        y += worst.y * step;
    }
    shift(-x, -y);
    return false;
}

// Would a brush of this radius at pt touch anything?
function brushTouches(pt, radius, others) {
    for (const o of others) {
        const b = o.bounds;
        if (pt.x < b.min.x - radius || pt.x > b.max.x + radius || pt.y < b.min.y - radius || pt.y > b.max.y + radius) continue;
        for (const part of convexParts(o)) {
            if (pointGap(pt, part) <= radius) return true;
        }
    }
    for (const g of state.jellyGroups) {
        for (const outline of outlinesOf(g)) {
            const ring = outline.perimeter.map(n => n.position);
            if (ring.length >= 3 && pointInPolygon(pt, ring)) return true;
        }
    }
    return false;
}

// The longest stretch of a drawn line that a brush of this radius follows without touching anything, as
// points close together: the part of a freehand line worth keeping when its ends, or a bit in the middle,
// ran into something. shave: this many more steps off each end that was cut (the body made from the points
// is a little wider than the brush at a bend). null when under half of the line is left.
export function freeStretch(points, radius, shave = 0) {
    const others = Composite.allBodies(world).filter(o => !ignored(o));
    const step = Math.max(3, radius * 0.6);
    const dense = [];
    for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
        for (let k = 0; k < n; k++) dense.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    }
    dense.push(points[points.length - 1]);

    let best = null;
    for (let i = 0; i < dense.length; i++) {
        if (brushTouches(dense[i], radius, others)) continue;
        let j = i;
        while (j + 1 < dense.length && !brushTouches(dense[j + 1], radius, others)) j++;
        const from = i > 0 ? i + shave : i;
        const to = j < dense.length - 1 ? j - shave : j;
        if (to > from && (!best || to - from > best.to - best.from)) best = { from, to };
        i = j;
    }
    if (!best || best.to - best.from < (dense.length - 1) / 2) return null;
    const stretch = dense.slice(best.from, best.to + 1);
    if (shave === 0) {
        // A cut end goes on to where the brush first touches, not just to the last step before it
        const upTo = (free, taken) => {
            for (let i = 0; i < 4; i++) {
                const mid = { x: (free.x + taken.x) / 2, y: (free.y + taken.y) / 2 };
                if (brushTouches(mid, radius, others)) taken = mid;
                else free = mid;
            }
            return free;
        };
        if (best.from > 0) stretch.unshift(upTo(dense[best.from], dense[best.from - 1]));
        if (best.to < dense.length - 1) stretch.push(upTo(dense[best.to], dense[best.to + 1]));
    }
    return stretch;
}

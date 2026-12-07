// Keeping new drawings from being created inside things that are already there.
// Two solid bodies created on top of each other get shoved apart violently, so drawing tools check first.
import { Composite, world } from '../core/engine.js';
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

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

// Building rigid bodies: freehand strokes, stars and primitive shapes.
import { Bodies, Body, REALISTIC_AIR_FRICTION, REALISTIC_DENSITY } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from './body-utils.js';

export function getCommonBodyOptions(color, isStatic = false) {
    return {
        isStatic,
        restitution: state.restitution,
        friction: state.friction,
        frictionAir: state.gravityEnabled ? REALISTIC_AIR_FRICTION : 0.14,
        density: REALISTIC_DENSITY,
        slop: 0.06,
        customMeta: { color }
    };
}

// Ramer-Douglas-Peucker simplification so long strokes don't over-segment or jitter
function simplifyPolyline(points, epsilon) {
    if (points.length <= 2) return points.slice();
    let maxDist = 0;
    let index = 0;
    const end = points.length - 1;
    const p1 = points[0];
    const p2 = points[end];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lineLenSq = dx * dx + dy * dy;

    for (let i = 1; i < end; i++) {
        const p = points[i];
        let dist = 0;
        if (lineLenSq === 0) {
            dist = Math.hypot(p.x - p1.x, p.y - p1.y);
        } else {
            const t = Math.max(0, Math.min(1, ((p.x - p1.x) * dx + (p.y - p1.y) * dy) / lineLenSq));
            const projX = p1.x + t * dx;
            const projY = p1.y + t * dy;
            dist = Math.hypot(p.x - projX, p.y - projY);
        }
        if (dist > maxDist) {
            maxDist = dist;
            index = i;
        }
    }

    if (maxDist > epsilon) {
        const left = simplifyPolyline(points.slice(0, index + 1), epsilon);
        const right = simplifyPolyline(points.slice(index), epsilon);
        return left.slice(0, -1).concat(right);
    }
    return [p1, p2];
}

// Creates a smooth compound rigid body from a drawn polyline. epsilon: how far the simplified line may
// stray from the drawn one (by default it grows with the thickness; terrain keeps its curves with less)
export function createStrokeRigidBody(rawPoints, thickness, color, isStatic = false, epsilon = Math.max(3.5, thickness * 0.35)) {
    if (rawPoints.length < 2) return null;

    let pts = simplifyPolyline(rawPoints, epsilon);
    // Cap segments to prevent solver jitter on ultra-long strokes
    if (pts.length > 29) {
        const stride = (pts.length - 1) / 28;
        const capped = [];
        for (let i = 0; i <= 28; i++) {
            capped.push(pts[Math.round(i * stride)]);
        }
        pts = capped;
    }

    const parts = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const segDx = b.x - a.x;
        const segDy = b.y - a.y;
        const len = Math.hypot(segDx, segDy);
        if (len < 1.5) continue;

        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const angle = Math.atan2(segDy, segDx);
        const part = Bodies.rectangle(midX, midY, len + thickness * 0.15, thickness, {
            angle,
            restitution: state.restitution,
            friction: state.friction,
            density: REALISTIC_DENSITY,
            slop: 0.08
        });
        parts.push(part);
    }

    if (parts.length === 0) return null;

    const compound = Body.create({
        parts,
        isStatic,
        restitution: state.restitution,
        friction: state.friction,
        frictionAir: state.gravityEnabled ? REALISTIC_AIR_FRICTION : 0.14,
        slop: 0.08,
        customMeta: {
            color,
            isStroke: true,
            thickness,
            localPoints: [] // Filled after creation relative to center of mass
        }
    });

    // Stabilize rotational inertia on long slender compound bodies
    if (!isStatic && parts.length > 4) {
        Body.setInertia(compound, compound.inertia * 1.45);
    }

    // Store stroke vertices in local body space for seamless capsule rendering
    const cos = Math.cos(-compound.angle);
    const sin = Math.sin(-compound.angle);
    compound.customMeta.localPoints = pts.map(p => {
        const rx = p.x - compound.position.x;
        const ry = p.y - compound.position.y;
        return {
            x: rx * cos - ry * sin,
            y: rx * sin + ry * cos
        };
    });

    recordPoseSnapshot(compound);
    return compound;
}

// Creates a 5-pointed star polygon body
function createStarBody(x, y, radius, color, isStatic = false) {
    const verts = [];
    const spikes = 5;
    const innerR = radius * 0.46;
    for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? radius : innerR;
        const angle = (i * Math.PI) / spikes - Math.PI / 2;
        verts.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
    }
    const body = Bodies.fromVertices(x, y, [verts], {
        ...getCommonBodyOptions(color, isStatic),
        customMeta: { color, shapeKind: 'star', radius }
    }, true);
    if (body) recordPoseSnapshot(body);
    return body;
}

// Creates a single geometric shape (for Spray or MS Paint Single Shape tool)
export function createPrimitiveShape(kind, x, y, w, h, color, isStatic = false) {
    const opts = {
        ...getCommonBodyOptions(color, isStatic),
        customMeta: { color, shapeKind: kind, width: w, height: h }
    };
    let body = null;

    if (kind === 'circle') {
        const r = Math.max(8, Math.min(w, h) / 2);
        body = Bodies.circle(x, y, r, {
            ...opts,
            customMeta: { color, shapeKind: 'circle', radius: r }
        });
    } else if (kind === 'rectangle' || kind === 'square') {
        body = Bodies.rectangle(x, y, Math.max(12, w), Math.max(12, h), {
            ...opts,
            chamfer: { radius: 4 }
        });
    } else if (kind === 'triangle') {
        const r = Math.max(12, Math.max(w, h) * 0.58);
        body = Bodies.polygon(x, y, 3, r, opts);
    } else if (kind === 'pentagon') {
        const r = Math.max(12, Math.max(w, h) * 0.54);
        body = Bodies.polygon(x, y, 5, r, opts);
    } else if (kind === 'star') {
        const r = Math.max(14, Math.max(w, h) * 0.56);
        body = createStarBody(x, y, r, color, isStatic);
        return body;
    }

    if (body) recordPoseSnapshot(body);
    return body;
}

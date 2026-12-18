// Building rigid bodies: freehand strokes, stars and primitive shapes.
import { Bodies, Body, REALISTIC_AIR_FRICTION, REALISTIC_DENSITY } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from './body-utils.js';
import { Vertices } from './model/vertices.js';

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

// The star as it was until 2026-12-16: a five-pointed outline made into one body, which comes out as its convex hull,
// an upright pentagon. Kind 'star-hull': the spray's Pentagon, and every star saved before then (shapeKind 'star'
// without points, scene/serialize.js), so old scenes and the test benches' scenes come out exactly as they did. It
// keeps the size it was made at (w x h), so it is made again at that size; one saved before 2026-12-16 didn't.
function createStarHullBody(x, y, w, h, color, isStatic = false) {
    const radius = starRadius(w, h);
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
        customMeta: { color, shapeKind: 'star', radius, width: w, height: h }
    }, true);
    if (body) recordPoseSnapshot(body);
    return body;
}

// A five-pointed star with a point straight up, around (0, 0): its ten corners, a point first, then an inner corner
const STAR_INNER = 0.46; // the inner corners' distance from the middle, as a share of the points'
export function starOutline(radius) {
    const out = [];
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? radius : radius * STAR_INNER;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return out;
}

// A real star: a pentagon in the middle and a triangle for each point, one body of six parts (a body's parts must be
// convex). Its meta says points: 5, which tells it from a star saved before (see createStarHullBody).
function createStarBody(x, y, w, h, color, isStatic = false) {
    const radius = starRadius(w, h);
    const pts = starOutline(radius).map(p => ({ x: x + p.x, y: y + p.y }));
    const polys = [[1, 3, 5, 7, 9].map(i => pts[i])];
    for (let i = 0; i < 10; i += 2) polys.push([pts[(i + 9) % 10], pts[i], pts[i + 1]]);
    const opts = getCommonBodyOptions(color, isStatic);
    const parts = polys.map(poly => {
        const c = Vertices.centre(poly);
        return Bodies.fromVertices(c.x, c.y, [poly], { density: opts.density });
    });
    const body = Body.create({
        ...opts,
        parts,
        customMeta: { color, shapeKind: 'star', points: 5, width: w, height: h, radius }
    });
    recordPoseSnapshot(body);
    return body;
}

// The sizes createPrimitiveShape gives a shape dragged out w x h, shared with primitiveOutline
// The shapes the Shape tool draws from their centre out, the drag reaching their corners (a circle's edge): how
// far that is for each unit of the shape's size (a circle's smaller side, the others' larger one)
export const CENTRE_DRAWN = { circle: 0.5, triangle: 0.58, pentagon: 0.54, star: 0.56 };
const circleRadius = (w, h) => Math.max(8, Math.min(w, h) / 2);
const triangleRadius = (w, h) => Math.max(12, Math.max(w, h) * CENTRE_DRAWN.triangle);
const pentagonRadius = (w, h) => Math.max(12, Math.max(w, h) * CENTRE_DRAWN.pentagon);
const starRadius = (w, h) => Math.max(14, Math.max(w, h) * CENTRE_DRAWN.star);
const CORNER = 4; // a rectangle's rounded corners

// A regular polygon's corners around (0, 0), as Bodies.polygon places them
function polygonPoints(sides, radius) {
    const theta = (2 * Math.PI) / sides;
    const out = [];
    for (let i = 0; i < sides; i++) {
        const a = theta / 2 + i * theta;
        out.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
    }
    return out;
}

// The outline createPrimitiveShape gives a shape of this kind dragged out w x h, around its centre and unturned:
// { circle: r }, { rect: { w, h }, round } or { points }. The Shape tool's ghost while it is dragged
// (render/overlays.js).
export function primitiveOutline(kind, w, h) {
    if (kind === 'circle') return { circle: circleRadius(w, h) };
    if (kind === 'rectangle' || kind === 'square') return { rect: { w: Math.max(12, w), h: Math.max(12, h) }, round: CORNER };
    if (kind === 'triangle') return { points: polygonPoints(3, triangleRadius(w, h)) };
    if (kind === 'pentagon') return { points: polygonPoints(5, pentagonRadius(w, h)) };
    if (kind === 'star') return { points: starOutline(starRadius(w, h)) };
    if (kind === 'star-hull') return { points: starOutline(starRadius(w, h)).filter((p, i) => i % 2 === 0) };
    return null;
}

// Creates a single geometric shape (for Spray or MS Paint Single Shape tool)
export function createPrimitiveShape(kind, x, y, w, h, color, isStatic = false) {
    const opts = {
        ...getCommonBodyOptions(color, isStatic),
        customMeta: { color, shapeKind: kind, width: w, height: h }
    };
    let body = null;

    if (kind === 'circle') {
        const r = circleRadius(w, h);
        body = Bodies.circle(x, y, r, {
            ...opts,
            customMeta: { color, shapeKind: 'circle', radius: r }
        });
    } else if (kind === 'rectangle' || kind === 'square') {
        body = Bodies.rectangle(x, y, Math.max(12, w), Math.max(12, h), {
            ...opts,
            chamfer: { radius: CORNER }
        });
    } else if (kind === 'triangle') {
        body = Bodies.polygon(x, y, 3, triangleRadius(w, h), opts);
    } else if (kind === 'pentagon') {
        body = Bodies.polygon(x, y, 5, pentagonRadius(w, h), opts);
    } else if (kind === 'star') {
        return createStarBody(x, y, w, h, color, isStatic);
    } else if (kind === 'star-hull') {
        return createStarHullBody(x, y, w, h, color, isStatic);
    }

    if (body) recordPoseSnapshot(body);
    return body;
}

// Pulleys in the world (docs/pulleys.md, section 3): the wheel bodies, the rope as one of the game's joints, and the
// step that hands the world's ropes to the solver (physics/pulleys.js).
//
// A rope is a joint (physics/model/constraint.js) with customMeta.jointType 'pulley': bodyA/pointA and bodyB/pointB
// are its two ties (a point on a body, an offset from its middle turned with it, or a point in the world), length its
// length (always given), via its wheels in order and sides the side it passes each on (physics/joint-bodies.js). It
// has no Box2D joint (box2d/joints.js realizeJoint passes it by), touches nothing and doesn't conduct.
//
// The solver's own form of a rope (pulleys.js makeRope's: ties in their bodies' own frames) is kept on the joint as
// c._rope, a scratch made again from the joint's fields whenever they change: a tie is taken into its body's frame
// (with the cosine and sine Box2D holds for the body, body._b2.c and .s) when its point is new or was changed by
// someone else (Select, a scale, acid wearing the body), and otherwise kept, so a tie doesn't creep as it is turned
// back and forth. After each step turnRopeEnds turns pointA and pointB with their bodies, as box2d/joints.js
// turnJointEnds does for the other joints. A rope waits while one of its bodies is out of the world.
//
// A wheel is a round body of its own (customMeta.pulleyWheel) with no material: fixed, or pinned by its middle to a
// loose body, and then not colliding with it. A wheel on a loose body passes its pull to that body at the pin, found
// from the pin itself (any stiff joint of no length between the wheel and another body), again whenever something
// comes into or leaves the world (worldVersion).
//
// Everything that moves things uses only + − × / and Math.sqrt (pulleys.js); drawing may use the rest.
import { Composite, Constraint, engine, world, worldVersion } from '../core/engine.js';
import { createPrimitiveShape } from './factories.js';
import { isPulley } from './joint-bodies.js';
import { PASSES, ropePath, stepPulleys } from './pulleys.js';
import { linkCollisionGroups } from './queries.js';

export const WHEEL_R = 16; // px: a wheel's radius by default...
export const WHEEL_R_MIN = 10; // ...and the least and most it may be
export const WHEEL_R_MAX = 40;
const WHEEL_COLOR = '#94a3b8';
const PIN_LENGTH = 0.5; // px: a stiff joint shorter than this is a pin (as box2d/joints.js has it)
const STEP_MS2 = (1000 / 60) ** 2;

// The solver's passes a step (the lab may change it to compare)
export const pulleySettings = { passes: PASSES };

// ---- Making them -----------------------------------------------------------------------------------------------

// A wheel of radius r (WHEEL_R_MIN to WHEEL_R_MAX) at (x, y): fixed, or, given a loose body `on`, pinned by its middle to
// it and kept from colliding with it. Returns { wheel, pin } (pin null for a fixed wheel), not yet in the world: put
// in the wheel first, then the pin.
export function makeWheel(x, y, r = WHEEL_R, on = null) {
    const radius = Math.min(WHEEL_R_MAX, Math.max(WHEEL_R_MIN, r));
    const loose = !!on && !on.isStatic;
    const wheel = createPrimitiveShape('circle', x, y, 2 * radius, 2 * radius, WHEEL_COLOR, !loose);
    wheel.customMeta.pulleyWheel = true;
    if (!loose) return { wheel, pin: null };
    linkCollisionGroups(wheel, on);
    const pin = Constraint.create({
        bodyA: wheel, pointA: { x: 0, y: 0 }, bodyB: on, pointB: { x: x - on.position.x, y: y - on.position.y },
        length: 0, stiffness: 1, customMeta: { jointType: 'pin', hidden: true, wheelPin: true }
    });
    return { wheel, pin };
}

export const isWheel = b => !!b && !!b.customMeta && !!b.customMeta.pulleyWheel;

// A rope from tie a over wheels, in order, to tie b. a, b: { body, x, y }, a point in the world (body null: a fixed tie
// there); wheels: [{ body, side }] (side +1: the rope goes round it clockwise on the screen, over the top moving from a
// to b; -1 the other way); length: left out, the length of its path now (its wheels must then be in the world).
// Returns the joint, not yet in the world.
export function makePulley(a, wheels, b, length = undefined) {
    const end = t => (t.body ? { x: t.x - t.body.position.x, y: t.y - t.body.position.y } : { x: t.x, y: t.y });
    const c = Constraint.create({
        bodyA: a.body || undefined, pointA: end(a), bodyB: b.body || undefined, pointB: end(b),
        length: 0, stiffness: 1, damping: 0, customMeta: { jointType: 'pulley' },
        via: wheels.map(w => w.body), sides: wheels.map(w => (w.side < 0 ? -1 : 1))
    });
    if (length === undefined) {
        const path = pulleyPath(c);
        if (!path) throw new Error('makePulley: a wheel of the rope is not in the world');
        length = path.length;
    }
    c.length = length;
    return c;
}

// ---- The world's ropes -----------------------------------------------------------------------------------------

let seenVersion = -1;
let ropes = []; // the pulleys in the world, in its order
const pinnedTo = new Map(); // wheel -> the body it is pinned to
const ropeOver = new Map(); // wheel -> [the first rope over it, its place among the rope's wheels]

function refresh() {
    if (seenVersion === worldVersion()) return;
    seenVersion = worldVersion();
    const all = Composite.allConstraints(world);
    ropes = all.filter(isPulley);
    pinnedTo.clear();
    ropeOver.clear();
    if (ropes.length === 0) return;
    for (const c of ropes) c.via.forEach((w, i) => { if (!ropeOver.has(w)) ropeOver.set(w, [c, i]); });
    for (const c of all) {
        if (!c.bodyA || !c.bodyB || isPulley(c) || !(c.length < PIN_LENGTH) || !(c.stiffness >= 0.5)) continue;
        if (ropeOver.has(c.bodyA) && !pinnedTo.has(c.bodyA)) pinnedTo.set(c.bodyA, c.bodyB);
        if (ropeOver.has(c.bodyB) && !pinnedTo.has(c.bodyB)) pinnedTo.set(c.bodyB, c.bodyA);
    }
}

// The pulley ropes in the world, in its order (the same array until something comes or goes: don't change it)
export function pulleysInWorld() {
    refresh();
    return ropes;
}

function newTie() {
    return { body: null, x: 0, y: 0, lx: 0, ly: 0, seen: null, wx: 0, wy: 0 };
}

// The tie at one end, as the joint has it now: false while its body is out of the world
function syncTie(tie, body, point) {
    if (!body) {
        tie.body = null;
        tie.seen = null;
        tie.x = point.x;
        tie.y = point.y;
        return true;
    }
    const rec = body._b2;
    if (!rec) return false;
    if (tie.body !== body || tie.seen !== point || tie.wx !== point.x || tie.wy !== point.y) {
        // A new point, or one changed since it was last turned: into the body's own frame
        tie.body = body;
        tie.lx = point.x * rec.c + point.y * rec.s;
        tie.ly = -point.x * rec.s + point.y * rec.c;
        tie.seen = point;
        tie.wx = point.x;
        tie.wy = point.y;
    }
    return true;
}

// Joint c as the solver's rope (c._rope, brought up to date), or null while one of its bodies is out of the world
function ropeOf(c) {
    let r = c._rope;
    if (!r) r = c._rope = { a: newTie(), b: newTie(), wheels: [], length: 0, C: 0, lambda: 0, active: 0 };
    if (!syncTie(r.a, c.bodyA, c.pointA) || !syncTie(r.b, c.bodyB, c.pointB)) return null;
    const via = c.via;
    const ws = r.wheels;
    while (ws.length < via.length) ws.push({ body: null, side: 1, on: null });
    ws.length = via.length;
    for (let i = 0; i < via.length; i++) {
        const body = via[i];
        if (!body._b2) return null;
        const w = ws[i];
        w.body = body;
        w.side = c.sides[i] < 0 ? -1 : 1;
        w.on = pinnedTo.get(body) || null;
    }
    r.length = c.length;
    return r;
}

const live = [];
const gStep = { x: 0, y: 0 };

// One step of every rope in the world, in its order: the last thing before Box2D's step (loop.js physicsStep), since
// the pull counts what the step will add (gravity, and the forces already given)
export function stepWorldPulleys() {
    const list = pulleysInWorld();
    if (list.length === 0) return;
    live.length = 0;
    for (let i = 0; i < list.length; i++) {
        const r = ropeOf(list[i]);
        if (r) live.push(r);
    }
    if (live.length === 0) return;
    const g = engine.gravity;
    gStep.x = g.x * g.scale * STEP_MS2;
    gStep.y = g.y * g.scale * STEP_MS2;
    stepPulleys(live, gStep, pulleySettings.passes);
}

// Turns every rope's pointA and pointB with their bodies (after Box2D's step, and after Select moves or turns things),
// as box2d/joints.js turnJointEnds does for the joints Box2D holds
export function turnRopeEnds() {
    const list = pulleysInWorld();
    for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const r = ropeOf(c);
        if (!r) continue;
        turnTie(r.a, c.pointA);
        turnTie(r.b, c.pointB);
        if (c.bodyA) c.angleA = c.bodyA.angle;
        if (c.bodyB) c.angleB = c.bodyB.angle;
    }
}

function turnTie(tie, point) {
    const body = tie.body;
    if (!body) return;
    const rec = body._b2;
    point.x = tie.lx * rec.c - tie.ly * rec.s;
    point.y = tie.lx * rec.s + tie.ly * rec.c;
    tie.wx = point.x;
    tie.wy = point.y;
}

// ---- Its shape, for drawing, the eraser and the level editor ----------------------------------------------------

// Rope c's path as it is drawn: physics/pulleys.js ropePath of its ties where they are now ({ length, points (the ties
// and the tangent points, in order), wheels: [{ index, x, y, r, from, wrap, side }] }), or null while a wheel is out of
// the world. Reads the joint only.
export function pulleyPath(c) {
    const pa = Constraint.pointAWorld(c);
    const pb = Constraint.pointBWorld(c);
    const view = {
        a: { body: null, x: pa.x, y: pa.y },
        b: { body: null, x: pb.x, y: pb.y },
        wheels: c.via.map((body, i) => ({ body, side: c.sides[i] < 0 ? -1 : 1, on: null })),
        length: c.length
    };
    return ropePath(view);
}

// How far point p is from rope c's nearest strand (Infinity while it can't be drawn)
export function distanceToRope(c, p) {
    const path = pulleyPath(c);
    if (!path) return Infinity;
    let best = Infinity;
    const pts = path.points;
    for (let k = 0; k + 1 < pts.length; k += 2) best = Math.min(best, distanceToSegment(p, pts[k], pts[k + 1]));
    return best;
}

function distanceToSegment(p, a, b) {
    const ex = b.x - a.x, ey = b.y - a.y;
    const len2 = ex * ex + ey * ey;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / len2)) : 0;
    return Math.hypot(a.x + ex * t - p.x, a.y + ey * t - p.y);
}

// How far round wheel body has been turned by the rope that runs over it (rad, clockwise on the screen): the length
// of rope on one side of it (from the rope's first tie to where it meets the wheel) over its radius, worked out now,
// so drawing keeps nothing. 0 for a wheel no rope touches.
export function wheelTurn(body) {
    refresh();
    const over = ropeOver.get(body);
    if (!over) return 0;
    const [c, index] = over;
    const path = pulleyPath(c);
    if (!path) return 0;
    let before = 0;
    const pts = path.points;
    for (let j = 0; j < path.wheels.length; j++) {
        const w = path.wheels[j];
        before += Math.hypot(pts[2 * j + 1].x - pts[2 * j].x, pts[2 * j + 1].y - pts[2 * j].y);
        if (w.index === index) return (-w.side * before) / w.r;
        before += w.r * w.wrap;
    }
    return 0;
}

// The level editor, where nothing moves by itself: a rope whose things were moved, turned, scaled or mirrored is
// measured again, so it stays taut as the level is laid out. set: the bodies that were moved.
export function remeasureRopes(set) {
    const list = pulleysInWorld();
    if (list.length === 0) return;
    turnRopeEnds();
    for (const c of list) {
        const touched = (c.bodyA && set.has(c.bodyA)) || (c.bodyB && set.has(c.bodyB)) || c.via.some(w => set.has(w));
        if (!touched) continue;
        const path = pulleyPath(c);
        if (path) c.length = path.length;
    }
}

// A Box2D joint for each of the game's joints in the world. The game's joint (a Matter.js constraint)
// keeps its fields: bodyA/bodyB, pointA/pointB (offsets from each body's position, turned with the body, or
// a point in the world where there is no body), length, stiffness, damping. c._b2 holds its Box2D joint:
// - id: the b2JointId
// - ax, ay, bx, by: the two anchors in their bodies' own frames, to turn pointA/pointB after each step
//
// Matter's joints are corrections of position, so their stiffness has no unit. Here they become:
// - stiff (stiffness 0.5 or more) and of length 0, a pin: a revolute joint
// - stiff and longer, a rod: a distance joint without a spring
// - softer, a spring: a distance joint with a spring of the same frequency and damping (springOf)
// A joint's two bodies still collide with each other, as under Matter (where the game doesn't want that it
// puts them in one collision group).
import { box2d as B } from './load.js';
import { listAdd, listRemove } from './body.js';
import { b2 } from './world.js';

const STIFF = 0.5;
const PIN_LENGTH = 0.5; // px: shorter than this a stiff joint is a pin

// What a Matter spring of stiffness s and damping d does, as a spring Box2D understands: its frequency (Hz)
// and damping ratio. Measured: a ball on a joint 80 px long, stretched 20 px and let go without gravity or
// air friction, stepped 90 times by Matter; then the same in Box2D for a grid of frequencies and damping
// ratios, keeping the pair whose path came closest (within 0.1 px all the way, 0.5 px for the two softest
// undamped ones). Matter's joints lose speed of their own, so even d = 0 is damped, and Box2D's stepping
// damps a little too, which the ratios here leave out. From s = 0.3 up Matter pulls back within a step.
// Rows: s; columns: d = 0, 0.028, 0.05, 0.1.
const SPRING_S = [0.005, 0.007, 0.01, 0.016, 0.02, 0.035, 0.05, 0.07, 0.09, 0.14, 0.18, 0.24, 0.3];
const SPRING_D = [0, 0.028, 0.05, 0.1];
const LOG_S = SPRING_S.map(Math.log);
const SPRING_HZ = [
    [2.48, 2.77, 2.93, 3.29], [2.93, 3.29, 3.48, 3.9], [3.48, 3.9, 4.12, 4.62], [4.49, 5.03, 5.32, 5.79],
    [5.03, 5.63, 5.96, 6.49], [6.87, 7.48, 7.91, 8.61], [8.37, 9.11, 9.38, 10.21], [10.21, 10.8, 11.43, 12.1],
    [11.76, 12.45, 13.17, 13.94], [16.06, 16.53, 17, 17.99], [19.04, 19.59, 20.15, 20.73],
    [25.28, 25.28, 26, 26], [52.8, 52.8, 52.8, 52.8]
];
const SPRING_ZETA = [
    [0.022, 0.41, 0.674, 1.203], [0.039, 0.348, 0.571, 1.019], [0.03, 0.295, 0.484, 0.829],
    [0.039, 0.25, 0.393, 0.646], [0.044, 0.22, 0.348, 0.571], [0.059, 0.179, 0.26, 0.427],
    [0.072, 0.165, 0.22, 0.348], [0.085, 0.146, 0.195, 0.283], [0.092, 0.14, 0.187, 0.25],
    [0.124, 0.146, 0.165, 0.203], [0.134, 0.152, 0.172, 0.187], [0.172, 0.172, 0.187, 0.187],
    [0.028, 0.028, 0.028, 0.028]
];

// Where x falls in the ascending list xs: the index below it and how far towards the next (0 to 1)
function between(xs, x) {
    if (x <= xs[0]) return [0, 0];
    for (let i = 1; i < xs.length; i++) {
        if (x <= xs[i]) return [i - 1, (x - xs[i - 1]) / (xs[i] - xs[i - 1])];
    }
    return [xs.length - 2, 1];
}

function lookUp(table, i, u, j, v) {
    const a = table[i][j] + (table[i][j + 1] - table[i][j]) * v;
    const b = table[i + 1][j] + (table[i + 1][j + 1] - table[i + 1][j]) * v;
    return a + (b - a) * u;
}

export function springOf(stiffness, damping) {
    const s = Math.max(stiffness, 1e-4);
    // Between rows by the logarithm of s; a spring softer than the table slows with √s
    const [i, u] = between(LOG_S, Math.log(Math.max(s, SPRING_S[0])));
    const [j, v] = between(SPRING_D, Math.min(Math.max(damping || 0, 0), 0.1));
    const softer = s < SPRING_S[0] ? Math.sqrt(s / SPRING_S[0]) : 1;
    return { hertz: lookUp(SPRING_HZ, i, u, j, v) * softer, dampingRatio: lookUp(SPRING_ZETA, i, u, j, v) };
}

function anchorIn(body, point) {
    if (!body) return { x: point.x, y: point.y }; // the ground body sits at (0, 0) unturned
    const ca = Math.cos(body.angle), sa = Math.sin(body.angle);
    return { x: point.x * ca + point.y * sa, y: -point.x * sa + point.y * ca };
}

function setFrame(frame, x, y) {
    const t = new B.b2Transform();
    const p = new B.b2Vec2(x, y);
    const q = B.b2MakeRot(0);
    t.p = p;
    t.q = q;
    frame(t);
    t.delete();
    p.delete();
    q.delete();
}

// Gives joint c a Box2D joint. False when one of its bodies isn't in the world yet: it waits for it.
export function realizeJoint(c) {
    if (c._b2) return true;
    const A = c.bodyA, Bd = c.bodyB;
    if ((A && !A._b2) || (Bd && !Bd._b2)) {
        b2.jointsWaiting = true;
        return false;
    }
    if (!A && !Bd) return true;
    const a = anchorIn(A, c.pointA);
    const b = anchorIn(Bd, c.pointB);
    const stiff = c.stiffness >= STIFF;
    const pin = stiff && c.length < PIN_LENGTH;
    const def = pin ? B.b2DefaultRevoluteJointDef() : B.b2DefaultDistanceJointDef();
    const base = def.base; // a reference into def: changing it changes def
    base.bodyIdA = A ? A._b2.id : b2.ground;
    base.bodyIdB = Bd ? Bd._b2.id : b2.ground;
    setFrame(t => { base.localFrameA = t; }, a.x, a.y);
    setFrame(t => { base.localFrameB = t; }, b.x, b.y);
    base.collideConnected = true;
    let id;
    if (pin) {
        id = B.b2CreateRevoluteJoint(b2.world, def);
    } else {
        // Box2D turns down a length of 0 (a soft pin) and makes any length at least its smallest tolerance
        def.length = Math.max(c.length, 0.01);
        if (!stiff) {
            const spring = springOf(c.stiffness, c.damping);
            def.enableSpring = true;
            def.hertz = spring.hertz;
            def.dampingRatio = spring.dampingRatio;
        }
        id = B.b2CreateDistanceJoint(b2.world, def);
    }
    def.delete();
    c._b2 = { id, slot: -1, ax: a.x, ay: a.y, bx: b.x, by: b.y };
    listAdd(b2.joints, c);
    if (A) A._b2.joints.push(c);
    if (Bd) Bd._b2.joints.push(c);
    return true;
}

export function destroyJoint(c) {
    if (!c._b2) return;
    for (const body of [c.bodyA, c.bodyB]) {
        const list = body && body._b2 && body._b2.joints;
        if (!list) continue;
        const at = list.indexOf(c);
        if (at >= 0) list.splice(at, 1);
    }
    if (B.b2Joint_IsValid(c._b2.id)) B.b2DestroyJoint(c._b2.id);
    listRemove(b2.joints, c);
    c._b2 = null;
}

// Makes the joints that were waiting for a body to come into the world. all: the game's joints in the world.
export function realizeWaitingJoints(all) {
    b2.jointsWaiting = false;
    for (let i = 0; i < all.length; i++) {
        if (!all[i]._b2) realizeJoint(all[i]);
    }
}

// Turns each joint's pointA and pointB with its bodies, as Matter does, so the game finds the ends where
// the bodies have carried them
export function turnJointEnds() {
    const joints = b2.joints;
    for (let i = 0; i < joints.length; i++) {
        const c = joints[i];
        const rec = c._b2;
        const A = c.bodyA, Bd = c.bodyB;
        if (A && A._b2) {
            const ca = A._b2.c, sa = A._b2.s;
            c.pointA.x = rec.ax * ca - rec.ay * sa;
            c.pointA.y = rec.ax * sa + rec.ay * ca;
            c.angleA = A.angle;
        }
        if (Bd && Bd._b2) {
            const ca = Bd._b2.c, sa = Bd._b2.s;
            c.pointB.x = rec.bx * ca - rec.by * sa;
            c.pointB.y = rec.bx * sa + rec.by * ca;
            c.angleB = Bd.angle;
        }
    }
}

// A Box2D joint for each of the game's joints in the world. The game's joint (js/physics/model/constraint.js)
// keeps its fields: bodyA/bodyB, pointA/pointB (offsets from each body's position, turned with the body, or
// a point in the world where there is no body), length, stiffness, damping. c._b2 holds its Box2D joint:
// - id: the b2JointId; kind: PIN, WHEEL or ROD
// - ax, ay, bx, by: the two anchors in their bodies' own frames, to turn pointA/pointB after each step
// - torque: the most its motor may turn with; motor: whether its motor is on, and motorTorque and speed:
//   with what and at what
//
// Matter's joints are corrections of position, so their stiffness has no unit. Here they become:
// - stiff (stiffness 0.5 or more) and of length 0, a pin: a revolute joint
// - a car's axle that gives (customMeta.axle, softer than that): a wheel joint, sprung along the car's
//   up and down and nowhere else
// - stiff and longer, a rod: a distance joint without a spring
// - softer, a spring: a distance joint with a spring of the same frequency and damping (springOf)
// Pins and axles have motors (driveJoint): Box2D turns one body against the other, and the other feels it,
// except a car's body (steadyCarBodies).
// A joint's two bodies still collide with each other, as under Matter, except where the game put them in
// one collision group to keep them apart (and jelly beads, body.js).
import { box2d as B } from './load.js';
import { listAdd, listRemove } from './body.js';
import { PER_SECOND, b2 } from './world.js';

const STIFF = 0.5;
const PIN_LENGTH = 0.5; // px: shorter than this a stiff joint is a pin
export const PIN = 1;
export const WHEEL = 2;
export const ROD = 3;
const GRAVITY = 427.5; // px/s², the game's
// A motor turns with at most this many times the torque that would lift both its bodies at the edge of the
// larger one: enough to spin anything it is given, as Matter's motors (which set the spin outright) did.
const MOTOR_STRENGTH = 4;
// A car's axle drives with at most the torque that pushes its wheel and half the car's body along at this
// share of gravity: more than its tyres can grip, so they spin, but not without end.
const AXLE_DRIVE = 1.5;
// A brake holds a wheel with this many times its axle's drive: the tyres slide before it gives
const BRAKE_STRENGTH = 6;
// A car's springs, as the table has them, let a car dropped onto its wheels sink a third deeper than under
// Matter and settle 10 to 17 steps later (dev/compare.js, suspension): this much firmer and better damped,
// they land as they did
const AXLE_HERTZ = 1.2;
const AXLE_DAMPING = 1.5;
// How far a car's wheel may move up into the body or down out of it, in its radius
const AXLE_TRAVEL = 0.5;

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

// Sets a joint frame at (x, y), turned by angle (its x axis is the axis of a wheel joint)
function setFrame(frame, x, y, angle = 0) {
    const t = new B.b2Transform();
    const p = new B.b2Vec2(x, y);
    const q = new B.b2Rot();
    q.c = Math.cos(angle);
    q.s = Math.sin(angle);
    t.p = p;
    t.q = q;
    frame(t);
    t.delete();
    p.delete();
    q.delete();
}

// Two bodies the game put in one collision group so they don't collide (Matter can't keep joined
// bodies apart any other way)
function keptApart(A, Bd) {
    if (!A || !Bd) return false;
    const g = A.collisionFilter.group;
    return g < 0 && g === Bd.collisionFilter.group;
}

function sizeOf(body) {
    return body ? Math.sqrt(body.area || 0) : 0;
}

// Gives joint c a Box2D joint. False when one of its bodies isn't in the world yet: it waits for it. A pulley's rope
// has none: the game solves it itself (physics/pulley-joints.js, docs/pulleys.md).
export function realizeJoint(c) {
    if (c.customMeta && c.customMeta.jointType === 'pulley') return true;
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
    const short = c.length < PIN_LENGTH;
    const meta = c.customMeta || {};
    const kind = short && stiff ? PIN : short && meta.axle && A && Bd ? WHEEL : ROD;
    const def = kind === PIN ? B.b2DefaultRevoluteJointDef() : kind === WHEEL ? B.b2DefaultWheelJointDef() : B.b2DefaultDistanceJointDef();
    const base = def.base; // a reference into def: changing it changes def
    base.bodyIdA = A ? A._b2.id : b2.ground;
    base.bodyIdB = Bd ? Bd._b2.id : b2.ground;
    // A wheel joint's axis is its first frame's x axis: the car's own down, its y axis
    const turn = kind === WHEEL ? Math.PI / 2 : 0;
    setFrame(t => { base.localFrameA = t; }, a.x, a.y, turn);
    setFrame(t => { base.localFrameB = t; }, b.x, b.y, turn);
    base.collideConnected = !keptApart(A, Bd);
    let id;
    let torque = 0;
    if (meta.axle && A && Bd) {
        torque = AXLE_DRIVE * (A.mass / 2 + Bd.mass) * GRAVITY * (Bd.circleRadius || sizeOf(Bd) / 2);
    } else if (kind === PIN) {
        const masses = (A && !A.isStatic ? A.mass : 0) + (Bd && !Bd.isStatic ? Bd.mass : 0);
        torque = MOTOR_STRENGTH * masses * GRAVITY * Math.max(sizeOf(A), sizeOf(Bd)) * 0.5;
    }
    if (kind === PIN) {
        id = B.b2CreateRevoluteJoint(b2.world, def);
    } else if (kind === WHEEL) {
        const spring = springOf(c.stiffness, c.damping);
        def.enableSpring = true;
        def.hertz = spring.hertz * AXLE_HERTZ;
        def.dampingRatio = spring.dampingRatio * AXLE_DAMPING;
        const travel = AXLE_TRAVEL * (Bd.circleRadius || sizeOf(Bd) / 2);
        def.enableLimit = true;
        def.lowerTranslation = -travel;
        def.upperTranslation = travel;
        id = B.b2CreateWheelJoint(b2.world, def);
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
    c._b2 = {
        id, slot: -1, kind, ax: a.x, ay: a.y, bx: b.x, by: b.y,
        torque, motor: false, motorTorque: 0, speed: 0, axle: !!(meta.axle && A && Bd)
    };
    listAdd(b2.joints, c);
    if (A) A._b2.joints.push(c);
    if (Bd) Bd._b2.joints.push(c);
    return true;
}

// ---- Motors -------------------------------------------------------------------------------------------

// Turns joint c's second body against its first at spin (rad/step) with its motor: a pin or an axle.
// The motor keeps working until freeJoint. brake: hold it with a brake's strength.
export function driveJoint(c, spin, brake = false) {
    const rec = c._b2;
    if (!rec || rec.kind === ROD) return;
    const speed = spin * PER_SECOND;
    const torque = brake ? rec.torque * BRAKE_STRENGTH : rec.torque;
    const pin = rec.kind === PIN;
    if (!rec.motor) {
        if (pin) B.b2RevoluteJoint_EnableMotor(rec.id, true);
        else B.b2WheelJoint_EnableMotor(rec.id, true);
    }
    if (!rec.motor || torque !== rec.motorTorque) {
        if (pin) B.b2RevoluteJoint_SetMaxMotorTorque(rec.id, torque);
        else B.b2WheelJoint_SetMaxMotorTorque(rec.id, torque);
        rec.motorTorque = torque;
    }
    if (!rec.motor || speed !== rec.speed) {
        if (pin) B.b2RevoluteJoint_SetTargetMotorSpeed(rec.id, speed);
        else B.b2WheelJoint_SetTargetMotorSpeed(rec.id, speed);
        rec.speed = speed;
    }
    rec.motor = true;
}

// A motor turns the body at its other end back as hard as it turns its own; a car's engine and brake
// don't. Matter set a wheel's spin outright and its car's body felt nothing, and with it heavy wheels
// spinning up would rear a monster truck over backwards. The car's body still pitches as the road pushes
// its wheels, at the axles: a car still noses down when it brakes. Before each step: the body is given back
// what each of its axles' motors turned it by in the last.
export function steadyCarBodies() {
    const joints = b2.joints;
    for (let i = 0; i < joints.length; i++) {
        const rec = joints[i]._b2;
        if (!rec.axle || !rec.motor) continue;
        const torque = rec.kind === PIN ? B.b2RevoluteJoint_GetCurrentMotorTorque(rec.id) : B.b2WheelJoint_GetCurrentMotorTorque(rec.id);
        if (torque !== 0) B.b2Body_ApplyTorque(joints[i].bodyA._b2.id, torque, true);
    }
}

// Lets joint c turn freely again
export function freeJoint(c) {
    const rec = c._b2;
    if (!rec || !rec.motor) return;
    if (rec.kind === PIN) B.b2RevoluteJoint_EnableMotor(rec.id, false);
    else B.b2WheelJoint_EnableMotor(rec.id, false);
    rec.motor = false;
}

// How firmly joint c holds its two ends together: Box2D's own constraint softness (hertz; 60, damped 2, is
// Box2D's default: firm). Softer, the joint gives and stretches under a load (physics/solids.js: joints on red-hot
// metal or wet paper). Kept on its Box2D joint: one made again starts firm.
export const FIRM_HERTZ = 60;
export function tuneJoint(c, hertz) {
    const rec = c._b2;
    if (!rec || (rec.hertz || FIRM_HERTZ) === hertz || !B.b2Joint_IsValid(rec.id)) return;
    B.b2Joint_SetConstraintTuning(rec.id, hertz, 2);
    B.b2Joint_WakeBodies(rec.id);
    rec.hertz = hertz;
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

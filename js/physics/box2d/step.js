// One step of the Box2D world, standing in for Matter's Engine.update: what the game changed goes in, Box2D
// steps, and where everything ended up is written back into the game's bodies the way Matter leaves them.
import { box2d as B } from './load.js';
import { passOnChanges, rebuildBody } from './body.js';
import { readContactEvents } from './contacts.js';
import { realizeWaitingJoints, steadyCarBodies, turnJointEnds } from './joints.js';
import { FORCE_TO_BOX2D, PER_SECOND, SUBSTEPS, b2, heap32 } from './world.js';

const rebuilds = [];

// Where a step's time goes, in ms summed over the steps since it was switched on (js/dev/bench.js:
// benchSteps). Off, it costs nothing but a test at each part.
export const stepTimes = { on: false, steps: 0, passIn: 0, step: 0, writeBack: 0, joints: 0, contacts: 0 };
let clock = 0;
function lap(part) {
    const now = performance.now();
    stepTimes[part] += now - clock;
    clock = now;
}

// engine: the game's engine object (its gravity); deltaMs: the step's length; allJoints(): the game's
// joints in the world (for joints waiting on a body that came back)
export function stepWorld(engine, deltaMs, allJoints) {
    const timing = stepTimes.on;
    if (timing) {
        stepTimes.steps++;
        clock = performance.now();
    }
    const g = engine.gravity;
    const gx = g.x * g.scale * FORCE_TO_BOX2D;
    const gy = g.y * g.scale * FORCE_TO_BOX2D;
    if (gx !== b2.gravityX || gy !== b2.gravityY) {
        b2.gravityX = gx;
        b2.gravityY = gy;
        B.b2World_SetGravityXY(b2.world, gx, gy);
    }

    const bodies = b2.bodies;
    for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        if (passOnChanges(body)) rebuilds.push(body);
        const rec = body._b2;
        if (rec.isStatic) continue;
        // Matter's force acts for one step: mass·px/ms² for 1/60 s
        const s = body.timeScale;
        const force = body.force;
        if (force.x !== 0 || force.y !== 0) {
            B.b2Body_ApplyForceToCenterXY(rec.id, force.x * FORCE_TO_BOX2D * s * s, force.y * FORCE_TO_BOX2D * s * s, true);
        }
        if (body.torque !== 0) B.b2Body_ApplyTorque(rec.id, body.torque * FORCE_TO_BOX2D * s * s, true);
        // What the game's drags leave of the body's speed, and speed the step starts with on top of that,
        // all of it given at once (physics/forces.js: addDrag, addKick)
        const keep = body._keep;
        const kx = body._kickX;
        const kicked = (keep !== undefined && keep !== 1) || (kx !== undefined && (kx !== 0 || body._kickY !== 0));
        if (kicked) {
            const vel = body.velocity;
            const k = keep === undefined ? 1 : keep;
            vel.x = vel.x * k + (kx || 0);
            vel.y = vel.y * k + (body._kickY || 0);
            body._keep = 1;
            body._kickX = 0;
            body._kickY = 0;
        }
        // A body in slowed time (toys/holes/time.js) moves at s of its speed and falls at s² of gravity
        // for the step; its speed is given back after it
        if (s !== 1 || rec.scaled) {
            rec.scaled = s !== 1;
            B.b2Body_SetLinearVelocityXY(rec.id, body.velocity.x * PER_SECOND * s, body.velocity.y * PER_SECOND * s);
            B.b2Body_SetAngularVelocity(rec.id, body.angularVelocity * PER_SECOND * s);
            B.b2Body_SetGravityScale(rec.id, s * s);
        } else if (kicked) {
            B.b2Body_SetLinearVelocityXY(rec.id, body.velocity.x * PER_SECOND, body.velocity.y * PER_SECOND);
        }
    }
    if (rebuilds.length > 0) {
        for (let i = 0; i < rebuilds.length; i++) rebuildBody(rebuilds[i]);
        rebuilds.length = 0;
    }
    if (b2.jointsWaiting) realizeWaitingJoints(allJoints());
    steadyCarBodies();
    if (timing) lap('passIn');

    B.b2World_Step(b2.world, deltaMs / 1000, SUBSTEPS);
    if (timing) lap('step');

    // Every body's state in one call, eight float32 each at its slot (its place in bodies): x, y, cos, sin,
    // vx, vy, spin, awake. They are Box2D's own numbers: it keeps them as float32. (A call a body, with the
    // body's id passed across each time, took half of the write-back.)
    const states = b2.states;
    states.Update();
    const f32 = heap32();
    const first = states.GetDataPointer() >> 2; // (the block moves when the buffer grows)
    for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        const rec = body._b2;
        if (!rec.isStatic) {
            const k = first + i * 8;
            moveTo(body, rec, f32[k], f32[k + 1], f32[k + 2], f32[k + 3], f32[k + 4], f32[k + 5], f32[k + 6]);
        }
        body.force.x = 0;
        body.force.y = 0;
        body.torque = 0;
        body._airless = false; // (spared the air for that step only: physics/body-utils.js)
    }
    if (timing) lap('writeBack');
    turnJointEnds();
    if (timing) lap('joints');
    readContactEvents();
    if (timing) lap('contacts');
}

// Puts body where Box2D left it, as Matter's Body.update would: the corners of every part moved and
// turned with it, its bounds grown by its speed the way Matter grows them, positionPrev and anglePrev the
// values before the step, velocity in px per step
function moveTo(body, rec, x, y, c, s, vx, vy, spin) {
    const pos = body.position;
    const ox = pos.x, oy = pos.y;
    // The turn since the last step, as a cosine and sine
    const dc = c * rec.c + s * rec.s;
    const ds = s * rec.c - c * rec.s;
    rec.c = c;
    rec.s = s;
    const turned = ds !== 0 || dc !== 1;

    const toStep = 1 / (PER_SECOND * body.timeScale);
    const vel = body.velocity;
    rec.vx0 = vel.x;
    rec.vy0 = vel.y;
    vel.x = vx * toStep;
    vel.y = vy * toStep;
    body.speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y);
    body.angularVelocity = spin * toStep;
    body.angularSpeed = Math.abs(body.angularVelocity);
    body.positionPrev.x = ox;
    body.positionPrev.y = oy;
    body.anglePrev = body.angle;
    if (turned) body.angle += Math.atan2(ds, dc);
    pos.x = x;
    pos.y = y;

    const parts = body.parts;
    for (let p = 0; p < parts.length; p++) {
        const part = parts[p];
        const vs = part.vertices;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < vs.length; i++) {
            const v = vs[i];
            const rx = v.x - ox, ry = v.y - oy;
            const nx = x + rx * dc - ry * ds;
            const ny = y + rx * ds + ry * dc;
            v.x = nx;
            v.y = ny;
            if (nx < minX) minX = nx;
            if (nx > maxX) maxX = nx;
            if (ny < minY) minY = ny;
            if (ny > maxY) maxY = ny;
        }
        if (p > 0) {
            const pp = part.position;
            const rx = pp.x - ox, ry = pp.y - oy;
            pp.x = x + rx * dc - ry * ds;
            pp.y = y + rx * ds + ry * dc;
        }
        if (turned) {
            const axes = part.axes;
            for (let i = 0; i < axes.length; i++) {
                const a = axes[i];
                const ax = a.x;
                a.x = ax * dc - a.y * ds;
                a.y = ax * ds + a.y * dc;
            }
        }
        const b = part.bounds;
        b.min.x = minX;
        b.min.y = minY;
        b.max.x = maxX;
        b.max.y = maxY;
        if (vel.x > 0) b.max.x += vel.x; else b.min.x += vel.x;
        if (vel.y > 0) b.max.y += vel.y; else b.min.y += vel.y;
    }
}

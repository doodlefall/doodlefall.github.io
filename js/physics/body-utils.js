// Waking sleeping bodies, remembering start poses, moving a body held by the pointer, sparing one the air,
// and what the engine keeps of a body's last step and its clock.
import { Body, Composite, Sleeping, usingBox2D, world } from '../core/engine.js';
import { state } from '../core/state.js';

// Sleeping bodies ignore direct position/velocity changes and act like walls, so anything the app
// moves by hand (erasing a support, grabbing, pulses, gravity changes) has to wake them first.
export function wakeBody(b) {
    if (b && b.isSleeping) Sleeping.set(b, false);
}

export function wakeAllBodies() {
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        if (all[i].isSleeping) Sleeping.set(all[i], false);
    }
}

export function wakeBodiesAround(body, pad = 30) {
    const b = body.bounds;
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        const o = all[i];
        if (!o.isSleeping) continue;
        const ob = o.bounds;
        if (ob.max.x < b.min.x - pad || ob.min.x > b.max.x + pad || ob.max.y < b.min.y - pad || ob.min.y > b.max.y + pad) continue;
        Sleeping.set(o, false);
    }
}

export function recordPoseSnapshot(body) {
    if (!body || body.isStatic) return;
    state.initialSnapshots.set(body.id, {
        x: body.position.x,
        y: body.position.y,
        angle: body.angle
    });
}

// Where body was before the last step: its path in that step runs from here to body.position
export function prevPosition(body) {
    return body.positionPrev;
}

// How fast time runs for body: 1 as a rule, less near a hole that slows time (toys/holes/time.js). The
// engine moves the body by that part of a step, and fuses and fires on it burn that much slower.
export function bodyTime(body) {
    return body.timeScale;
}

export function setBodyTime(body, scale) {
    body.timeScale = scale;
}

// No air drag on body in the coming step (holes/orbits.js: nothing wears an orbit down). Under Matter it is
// given beforehand what the air is about to take of its speed and spin, and comes out of the step with
// what it had; nothing on the body changes. Under Box2D, which takes the air's share a little at a time
// within the step, that would make it go further than its speed: there the step leaves its air out
// (box2d/body.js). False when the air is too thick to make up for (none in the game is).
export function spareFromAir(body) {
    if (usingBox2D) {
        body._airless = true;
        return true;
    }
    const left = 1 - body.frictionAir * body.timeScale;
    if (left <= 0.5) return false;
    Body.setVelocity(body, { x: body.velocity.x / left, y: body.velocity.y / left });
    if (body.angularVelocity !== 0) Body.setAngularVelocity(body, body.angularVelocity / left);
    return true;
}

// ---- A body held by the pointer --------------------------------------------------------------------
// Under Matter it is put where the pointer is, at rest, on each move of the pointer. Under Box2D, while the
// world runs, it is sent there instead, at the speed that gets it there in one step, and every step
// (steerGrabbed), as gravity and what it runs into carry it off: it pushes what is in its way rather than
// passing through it, and pulls on its joints. While the world stands still (gravity off, Rewind) it is put
// there under either engine.
const MAX_DRAG_SPEED = 60; // px/step: a flick of the pointer doesn't fire it through things

function worldRuns() {
    return state.gravityEnabled && !state.timePaused && !state.menuPaused;
}

export function moveGrabbed(body, x, y) {
    if (usingBox2D && worldRuns() && !body.isStatic) {
        steerGrabbed();
        return;
    }
    Body.setPosition(body, { x, y });
    Body.setVelocity(body, { x: 0, y: 0 });
    Body.setAngularVelocity(body, 0);
    // A dragged body has zero velocity, so Matter wouldn't wake what it shoves into
    wakeBodiesAround(body);
}

// Before each step, under Box2D: the held body heads for the pointer (state.grabPrevPos is where the drag
// wants it)
export function steerGrabbed() {
    const body = state.grabbedBody;
    if (!usingBox2D || !body || body.isStatic) return;
    let vx = state.grabPrevPos.x - body.position.x;
    let vy = state.grabPrevPos.y - body.position.y;
    const speed = Math.hypot(vx, vy);
    if (speed > MAX_DRAG_SPEED) {
        vx *= MAX_DRAG_SPEED / speed;
        vy *= MAX_DRAG_SPEED / speed;
    }
    Body.setVelocity(body, { x: vx, y: vy });
    Body.setAngularVelocity(body, 0);
}

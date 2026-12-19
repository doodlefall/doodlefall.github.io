// Waking sleeping bodies, remembering start poses, moving a body held by the pointer, sparing one the air,
// and what the engine keeps of a body's last step and its clock.
import { Body, Composite, world } from '../core/engine.js';
import { wake } from './box2d/body.js';
import { state } from '../core/state.js';
import { holdOnRopes, remeasureRopes } from './pulley-joints.js';

// Sleeping bodies ignore direct position/velocity changes and act like walls, so anything the app
// moves by hand (erasing a support, grabbing, pulses, gravity changes) has to wake them first.
export function wakeBody(b) {
    if (b && b.isSleeping) wake(b);
}

export function wakeAllBodies() {
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        if (all[i].isSleeping) wake(all[i]);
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
        wake(o);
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

// No air drag on body in the coming step (holes/orbits.js: nothing wears an orbit down). The step leaves its
// air out (box2d/body.js: airOf). Giving it beforehand what the air would take, as was done under Matter,
// doesn't work here: Box2D takes the air's share a little at a time within the step, so the body would go
// further than its speed.
export function spareFromAir(body) {
    body._airless = true;
}

// ---- A body held by the pointer --------------------------------------------------------------------
// While the world runs, it is sent where the pointer is at the speed that gets it there in one step, and
// every step (steerGrabbed), as gravity and what it runs into carry it off: it pushes what is in its way
// rather than passing through it, and pulls on its joints. (Under Matter it was put there, at rest, on each
// move of the pointer, and fell in between.) While the world stands still (gravity off, Rewind) it is put
// there.
const held = { x: 0, y: 0 }; // (steerGrabbed's speed, handed to holdOnRopes)
const MAX_DRAG_SPEED = 60; // px/step: a flick of the pointer doesn't fire it through things

export function worldRuns() {
    return state.gravityEnabled && !state.timePaused && !state.menuPaused;
}

export function moveGrabbed(body, x, y) {
    if (worldRuns() && !body.isStatic) {
        steerGrabbed();
        return;
    }
    Body.setPosition(body, { x, y });
    Body.setVelocity(body, { x: 0, y: 0 });
    Body.setAngularVelocity(body, 0);
    // The world stands still: a rope follows what it is tied to. (While it runs, a fixed thing dragged pulls on its rope.)
    if (!worldRuns()) remeasureRopes(new Set([body]));
    // Put there at rest: it wakes what it was put against, should anything be asleep
    wakeBodiesAround(body);
}

// Before each step: the held body heads for the pointer (state.grabPrevPos is where the drag wants it)
export function steerGrabbed() {
    const body = state.grabbedBody;
    if (!body || body.isStatic) return;
    let vx = state.grabPrevPos.x - body.position.x;
    let vy = state.grabPrevPos.y - body.position.y;
    const speed = Math.hypot(vx, vy);
    if (speed > MAX_DRAG_SPEED) {
        vx *= MAX_DRAG_SPEED / speed;
        vy *= MAX_DRAG_SPEED / speed;
    }
    // A rope it hangs on holds against the hand (pulley-joints.js holdOnRopes)
    held.x = vx;
    held.y = vy;
    holdOnRopes(body, held);
    vx = held.x;
    vy = held.y;
    Body.setVelocity(body, { x: vx, y: vy });
    Body.setAngularVelocity(body, 0);
}

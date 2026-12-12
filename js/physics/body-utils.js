// Waking sleeping bodies, remembering start poses, and what the engine keeps of a body's last step and its
// clock.
import { Composite, Sleeping, world } from '../core/engine.js';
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

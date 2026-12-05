// Waking sleeping bodies and remembering start poses.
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

// Helpers shared by the toys: consuming bodies and spark bursts.
import { Composite, world, worldRemove } from '../core/engine.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { wakeBodiesAround } from '../physics/body-utils.js';
import { MAX_SPARKS } from '../physics/collisions.js';
import { jointBodies, jointTouches } from '../physics/joint-bodies.js';

export const TAU = Math.PI * 2;
// Every body a joint holds (a pulley's wheels too): portals and holes leave them where they are
export function collectConstrainedBodies() {
    const set = new Set();
    const constraints = Composite.allConstraints(world);
    for (let i = 0; i < constraints.length; i++) {
        const c = constraints[i];
        if (c.bodyA) set.add(c.bodyA);
        if (c.bodyB) set.add(c.bodyB);
        if (c.via) c.via.forEach(w => set.add(w));
    }
    return set;
}

// Remove bodies that were eaten, melted or used up. They stay revivable by Rewind.
export function consumeBodies(list, wakeNeighbours) {
    const unique = [...new Set(list)];
    if (unique.length === 0) return;
    const set = new Set(unique);
    unique.forEach(b => {
        b.customMeta = b.customMeta || {};
        b.customMeta.consumed = true;
        b.customMeta.wasConsumed = true;
        state.trails.delete(b.id);
    });
    detachConstraints(set);
    state.thrusters = state.thrusters.filter(t => !set.has(t.body));
    worldRemove(unique);
    if (wakeNeighbours) unique.forEach(b => wakeBodiesAround(b, 24));
}

// Take away the joints and springs of bodies that are going (a pulley's with any of its wheels). Each body
// remembers its own, so Rewind can put them back when it brings the body back.
export function detachConstraints(set) {
    set.forEach(b => { b._lostConstraints = []; });
    const orphans = Composite.allConstraints(world).filter(c => jointTouches(c, set));
    orphans.forEach(c => {
        jointBodies(c).forEach(b => { if (set.has(b)) b._lostConstraints.push(c); });
    });
    if (orphans.length > 0) worldRemove(orphans);
}

export function burstSparks(x, y, count, colors, speed = 4) {
    if (lowGraphics()) count = Math.ceil(count / 3);
    for (let i = 0; i < count && state.particles.length < MAX_SPARKS; i++) {
        const ang = Math.random() * TAU;
        const spd = 1 + Math.random() * speed;
        state.particles.push({
            x, y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 1,
            color: colors[Math.floor(Math.random() * colors.length)]
        });
    }
}

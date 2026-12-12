// The things touching just now, and how hard things hit as they meet. This is the one place that reads
// them from the physics engine (Matter's pairs, or Box2D's events: box2d/contacts.js), so the rest of the
// game doesn't depend on how an engine keeps them.
import { Events, engine, usingBox2D } from '../core/engine.js';
import { eachBox2DContact, onBox2DImpact } from './box2d/contacts.js';

// One record, reused for every pair: read it during the call, don't keep it
const contact = { depth: 0, point: null, sensor: false };

// fn(a, b, contact) for each two things touching after the last step. a and b are whole bodies, never a
// part of one. contact.depth: how far they overlap (px); contact.point: a point where they touch, or null;
// contact.sensor: one of them only senses, and lets the other through. The order is the engine's, the
// same on every run.
export function eachContact(fn) {
    if (usingBox2D) {
        eachBox2DContact(fn);
        return;
    }
    const pairs = engine.pairs.list;
    for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i];
        if (!pair.isActive) continue;
        const supports = pair.collision.supports;
        contact.depth = pair.collision.depth;
        contact.point = supports && supports.length > 0 ? supports[0] : null;
        contact.sensor = pair.isSensor;
        fn(pair.bodyA.parent, pair.bodyB.parent, contact);
    }
}

// One record, reused for every hit: read it during the call, don't keep it
const impact = { point: null, speed: 0, approach: 0, mass: 0, speedA: 0, speedB: 0 };

// fn(a, b, impact) each time two things start to touch, with the speeds they had going in. a and b are whole
// bodies, never a part of one.
// - impact.point: where they touch, or null
// - impact.speed: how fast they closed in on each other, in any direction (px/step)
// - impact.approach: how fast they closed in along the contact, so a glancing slide counts for little
// - impact.mass: the mass that took the blow: the lighter of the two, or the loose one when the other is
//   fixed in place
// - impact.speedA, impact.speedB: how fast a and b were going
// Under Matter, speed and mass are those of the part of a body that hit. Matter never updates a part's
// velocity, so a stroke counts as standing still in speed: kept as it is, so the game plays as it did.
export function onImpact(fn) {
    if (usingBox2D) {
        onBox2DImpact(fn);
        return;
    }
    Events.on(engine, 'collisionStart', event => {
        const pairs = event.pairs;
        for (let i = 0; i < pairs.length; i++) {
            const { bodyA, bodyB, collision } = pairs[i];
            const a = bodyA.parent;
            const b = bodyB.parent;
            const supports = collision.supports;
            const n = collision.normal;
            impact.point = supports && supports.length > 0 ? supports[0] : null;
            impact.speed = Math.hypot(bodyA.velocity.x - bodyB.velocity.x, bodyA.velocity.y - bodyB.velocity.y);
            impact.approach = Math.abs((a.velocity.x - b.velocity.x) * n.x + (a.velocity.y - b.velocity.y) * n.y);
            impact.mass = bodyA.isStatic ? bodyB.mass : (bodyB.isStatic ? bodyA.mass : Math.min(bodyA.mass, bodyB.mass));
            impact.speedA = Math.hypot(a.velocity.x, a.velocity.y);
            impact.speedB = Math.hypot(b.velocity.x, b.velocity.y);
            fn(a, b, impact);
        }
    });
}

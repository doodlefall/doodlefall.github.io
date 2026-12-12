// The things touching just now, and how hard things hit as they meet. This is the one place the rest of the
// game reads them from, so it doesn't depend on how the physics engine keeps them (Box2D's events, read in
// box2d/contacts.js).
import { eachBox2DContact, onBox2DImpact } from './box2d/contacts.js';

// fn(a, b, contact) for each two things touching after the last step. a and b are whole bodies, never a
// part of one. contact.depth: how far they overlap (px); contact.point: a point where they touch, or null;
// contact.sensor: one of them only senses, and lets the other through. The order is the engine's, the
// same on every run. The record is reused for every pair: read it during the call, don't keep it.
export function eachContact(fn) {
    eachBox2DContact(fn);
}

// fn(a, b, impact) each time two things start to touch, with the speeds they had going in. a and b are whole
// bodies, never a part of one.
// - impact.point: where they touch, or null
// - impact.speed: how fast they closed in on each other, in any direction (px/step)
// - impact.approach: how fast they closed in along the contact, so a glancing slide counts for little
// - impact.mass: the mass that took the blow: the lighter of the two, or the loose one when the other is
//   fixed in place
// - impact.speedA, impact.speedB: how fast a and b were going
// Speed and mass are those of the part of a body that hit, as they were under Matter, where a part of a body
// made of several never had a speed of its own: a stroke counts as standing still (box2d/contacts.js).
// The record is reused for every hit: read it during the call, don't keep it (impact.point may be kept).
export function onImpact(fn) {
    onBox2DImpact(fn);
}

// Turning one body of a joint against the other (car axles, motorised pins), and how far a joint is
// pulled (breakable joints). The joint's own motor turns it (box2d/joints.js), and the body at the other end
// feels the push back. (Under Matter the game set the turning body's spin itself, every step.)
import { Constraint } from '../core/engine.js';
import { state } from '../core/state.js';
import { driveJoint, freeJoint } from './box2d/joints.js';

// Makes rotor, one body of joint c, turn at spin (rad/step) more than base, the other (null: the world).
// The motor turns the two against each other, so only which one is the rotor counts.
export function turnJoint(c, rotor, base, spin) {
    driveJoint(c, rotor === c.bodyA ? -spin : spin);
}

// Holds wheel, one body of joint c, turning with base, the other: a car's brake
export function brakeJoint(c, wheel, base) {
    driveJoint(c, 0, true);
}

// Lets joint c turn freely: a motor switched off, a car's wheel rolling with no key held
export function letJointTurn(c) {
    freeJoint(c);
}

// How far joint c is pulled past its length (px). A joint breaks when a drag pulls it far enough (a yank,
// not a knock: hit hard, a joint still holds). A dragged body is sent towards the pointer (body-utils.js),
// and a stiff joint holds it back, so the joint is taken to be pulled as far as it would be with its body
// where the pointer is. (Under Matter a dragged body was put there, and the joint measured as it was.)
export function jointStretch(c) {
    const pA = Constraint.pointAWorld(c);
    const pB = Constraint.pointBWorld(c);
    const stretch = Math.abs(Math.hypot(pB.x - pA.x, pB.y - pA.y) - c.length);
    const held = state.grabbedBody;
    if (!held || (held !== c.bodyA && held !== c.bodyB)) return stretch;
    const dx = state.grabPrevPos.x - held.position.x;
    const dy = state.grabPrevPos.y - held.position.y;
    const sign = held === c.bodyA ? -1 : 1;
    const wanted = Math.abs(Math.hypot(pB.x - pA.x + sign * dx, pB.y - pA.y + sign * dy) - c.length);
    return Math.max(stretch, wanted);
}

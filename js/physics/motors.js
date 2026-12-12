// Turning one body of a joint against the other (car axles, motorised pins), and how far a joint is
// pulled (breakable joints). Under Matter the game sets the turning body's spin itself, every step. Under
// Box2D the joint's own motor turns it (box2d/joints.js), and the body at the other end feels the push back.
import { Body, Constraint, usingBox2D } from '../core/engine.js';
import { state } from '../core/state.js';
import { driveJoint, freeJoint } from './box2d/joints.js';

// Makes rotor, one body of joint c, turn at spin (rad/step) more than base, the other (null: the world)
export function turnJoint(c, rotor, base, spin) {
    if (usingBox2D) {
        driveJoint(c, rotor === c.bodyA ? -spin : spin);
        return;
    }
    Body.setAngularVelocity(rotor, (base ? base.angularVelocity : 0) + spin);
}

// Holds wheel, one body of joint c, turning with base, the other: a car's brake
export function brakeJoint(c, wheel, base) {
    if (usingBox2D) {
        driveJoint(c, 0, true);
        return;
    }
    if (Math.abs(wheel.angularVelocity - base.angularVelocity) > 0.001) Body.setAngularVelocity(wheel, base.angularVelocity);
}

// Lets joint c turn freely: a motor switched off, a car's wheel rolling with no key held
export function letJointTurn(c) {
    if (usingBox2D) freeJoint(c);
}

// How far joint c is pulled past its length (px). Under Matter a dragged body is put where the pointer is,
// before the step, and a joint breaks when that pulls it far enough (a yank, not a knock: hit hard, a joint
// still holds). Under Box2D a dragged body is sent towards the pointer instead (body-utils.js), and a stiff
// joint holds it back: there the joint is pulled as far as it would be with its body where the pointer is.
export function jointStretch(c) {
    const pA = Constraint.pointAWorld(c);
    const pB = Constraint.pointBWorld(c);
    const stretch = Math.abs(Math.hypot(pB.x - pA.x, pB.y - pA.y) - c.length);
    const held = state.grabbedBody;
    if (!usingBox2D || !held || (held !== c.bodyA && held !== c.bodyB)) return stretch;
    const dx = state.grabPrevPos.x - held.position.x;
    const dy = state.grabPrevPos.y - held.position.y;
    const sign = held === c.bodyA ? -1 : 1;
    const wanted = Math.abs(Math.hypot(pB.x - pA.x + sign * dx, pB.y - pA.y + sign * dy) - c.length);
    return Math.max(stretch, wanted);
}

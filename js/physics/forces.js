// Pushes on bodies. They add up over a step and act in the next one, then start again from nothing. The
// units are Matter's: mass·px/ms², the same as gravity's pull of mass × 0.00045 × 0.95. This is the one
// place that writes them to the physics engine.
import { Body, usingBox2D } from '../core/engine.js';

const STEP_MS2 = (1000 / 60) ** 2; // a force over a mass, times this, is px a step²

// Pushes body by (fx, fy). at: the point in the world where it pushes, which turns the body as well;
// left out, it pushes at the centre of mass and turns nothing.
export function addForce(body, fx, fy, at = null) {
    body.force.x += fx;
    body.force.y += fy;
    if (at) body.torque += (at.x - body.position.x) * fy - (at.y - body.position.y) * fx;
}

// Pushes body by (fx, fy) the way Matter's integrator does it: in the step it acts in, the body moves by all
// of the speed the push gives it. Under Matter that is addForce. Box2D spreads a force over its substeps,
// and there the body moves by only 5/8 of that speed in the first step. Under a hole's pull, which is
// strong and turns quickly near the core, that adds energy to whatever passes: things went on circling the
// core where under Matter they settle, and whirls and orbits came out wider (dev/compare.js). So under Box2D
// the speed is given at the start of the step instead (box2d/step.js): body._kickX and _kickY, in px a step,
// gather it until then. As a force does under Matter, it leaves body.velocity as it is until the step, and
// what slows the body before the step (a hole's disc) doesn't slow it.
// Gravity stays a Box2D force. A push that has to cancel gravity exactly goes through addForce, as gravity
// does, or the two would not cancel within the step.
export function addKick(body, fx, fy) {
    if (!usingBox2D) {
        addForce(body, fx, fy);
        return;
    }
    const k = (body.timeScale * STEP_MS2) / body.mass;
    body._kickX = (body._kickX || 0) + fx * k;
    body._kickY = (body._kickY || 0) + fy * k;
}

// Leaves body `keep` (0 to 1) of the speed it has, as a drag does (a hole's disc). Under Matter its speed is
// cut now. Under Box2D it is cut at the start of the step (box2d/step.js), before the kicks are added, as
// Matter would have it: body._keep gathers the cuts until then. That spares a call into Box2D for each
// cut; around a hole that drinks a pool there are hundreds a step. Until the step, body.velocity is
// what it was.
export function addDrag(body, keep) {
    if (!usingBox2D) {
        Body.setVelocity(body, { x: body.velocity.x * keep, y: body.velocity.y * keep });
        return;
    }
    body._keep = (body._keep === undefined ? 1 : body._keep) * keep;
}

// Turns body: positive turns it clockwise (the world's y runs down)
export function addTorque(body, torque) {
    body.torque += torque;
}

// Pushes on bodies. They add up over a step and act in the next one, then start again from nothing. The
// units are Matter's: mass·px/ms², the same as gravity's pull of mass × 0.00045 × 0.95. This is the one
// place that writes them to the physics engine.

// Pushes body by (fx, fy). at: the point in the world where it pushes, which turns the body as well;
// left out, it pushes at the centre of mass and turns nothing.
export function addForce(body, fx, fy, at = null) {
    body.force.x += fx;
    body.force.y += fy;
    if (at) body.torque += (at.x - body.position.x) * fy - (at.y - body.position.y) * fx;
}

// Turns body: positive turns it clockwise (the world's y runs down)
export function addTorque(body, torque) {
    body.torque += torque;
}

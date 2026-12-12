// The physics engine, the world and the physical constants everything else is tuned against. Box2D runs it
// (js/physics/box2d/) unless the address asks for Matter.js (?engine=matter); either way the game gets
// Matter's names and Matter's body objects.
import { box2dAdded, box2dCleared, box2dRemoved, compat, startBox2D } from '../physics/box2d/compat.js';
import { usingBox2D } from '../physics/box2d/load.js';

export { usingBox2D };
export const { Engine, Bodies, Body, Composite, Constraint, Events, Vector, Sleeping } = usingBox2D ? compat : Matter;

// Calibrated realistic gravity & solver precision
export const REALISTIC_GRAVITY_Y = 0.95;
export const REALISTIC_GRAVITY_SCALE = 0.00045;
export const REALISTIC_AIR_FRICTION = 0.015;
export const REALISTIC_DENSITY = 0.0022;

// Solver passes: full precision for normal scenes, Matter's defaults once the scene gets crowded
export const SOLVER_PRECISE = { position: 10, velocity: 8 };
export const SOLVER_CROWDED = { position: 6, velocity: 4 };
export const CROWDED_BODY_COUNT = 900;

export const engine = Matter.Engine.create({
    positionIterations: SOLVER_PRECISE.position,
    velocityIterations: SOLVER_PRECISE.velocity,
    constraintIterations: 4,
    // No sleeping: resting bodies that dozed off missed joints, slider changes and things moving under them.
    // Big piles of sand and water cost more to simulate for it.
    enableSleeping: false
});
export const world = engine.world;
engine.gravity.scale = REALISTIC_GRAVITY_SCALE;
engine.gravity.y = 0;
if (usingBox2D) startBox2D(engine);

// ---- Putting things in the world and taking them out ---------------------------------------------------
// The game does it only through these, so the engine underneath can change, and so it can tell when the
// world last changed. things: a body, a joint, or a list of them, mixed.
let worldChanges = 0;

export function worldAdd(things) {
    Composite.add(world, things);
    if (usingBox2D) box2dAdded(things);
    worldChanges++;
}

export function worldRemove(things) {
    Composite.remove(world, things);
    if (usingBox2D) box2dRemoved(things);
    worldChanges++;
}

// Takes everything out
export function worldClear() {
    Composite.clear(world, false);
    if (usingBox2D) box2dCleared();
    worldChanges++;
}

// A number that changes each time something is put in or taken out (Rewind keeps one body list until then)
export function worldVersion() {
    return worldChanges;
}

// Every body and joint gets the next number as its id. The test benches (js/dev/) start it over, so a scene
// gets the same ids, and so the same random numbers where those come from an id, on every run.
export function setNextId(id) {
    Matter.Common._nextId = id;
}

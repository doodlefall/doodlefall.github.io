// Matter.js engine, world and the physical constants everything else is tuned against.
import { canvas } from './canvas.js';

export const { Engine, Bodies, Body, Composite, Constraint, Events, Mouse, MouseConstraint, Vector, Sleeping } = Matter;

// Calibrated realistic gravity & solver precision
export const REALISTIC_GRAVITY_Y = 0.95;
export const REALISTIC_GRAVITY_SCALE = 0.00045;
export const REALISTIC_AIR_FRICTION = 0.015;
export const REALISTIC_DENSITY = 0.0022;

// Solver passes: full precision for normal scenes, Matter's defaults once the scene gets crowded
export const SOLVER_PRECISE = { position: 10, velocity: 8 };
export const SOLVER_CROWDED = { position: 6, velocity: 4 };
export const CROWDED_BODY_COUNT = 900;

export const engine = Engine.create({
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

// MouseConstraint placeholder (we use our custom pointer drag handler for smooth 0G & active control)
const mouse = Mouse.create(canvas);
export const mouseConstraint = MouseConstraint.create(engine, {
    mouse: mouse,
    constraint: { stiffness: 0.2, render: { visible: false } }
});
mouseConstraint.collisionFilter.mask = 0;
Composite.add(world, mouseConstraint);

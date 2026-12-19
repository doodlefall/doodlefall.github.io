// The physics engine, the world and the physical constants everything else is tuned against. Box2D moves
// things (js/physics/box2d/); the game's own bodies, joints and world list (js/physics/model/) are shaped
// as Matter.js 0.19 made them, which the game was first built on, under the same names.
import { box2dAdded, box2dCleared, box2dRemoved, compat, startBox2D } from '../physics/box2d/compat.js';
import { createEngine } from '../physics/model/world.js';

export const { Engine, Bodies, Body, Composite, Constraint, Vector } = compat;
export { setNextId } from '../physics/model/ids.js';

// Calibrated realistic gravity & solver precision
export const REALISTIC_GRAVITY_Y = 0.95;
export const REALISTIC_GRAVITY_SCALE = 0.00045;
export const REALISTIC_AIR_FRICTION = 0.015;
export const REALISTIC_DENSITY = 0.0022;

// The engine object: gravity and the world list. Box2D's world is made for it here (box2d/world.js).
export const engine = createEngine();
export const world = engine.world;
engine.gravity.scale = REALISTIC_GRAVITY_SCALE;
engine.gravity.y = 0;
startBox2D(engine);

// ---- Putting things in the world and taking them out ---------------------------------------------------
// The game does it only through these, so the engine underneath can change, and so it can tell when the
// world last changed. things: a body, a joint, or a list of them, mixed.
let worldChanges = 0;

// The sources of electricity in the world (a battery: customMeta.battery), kept here because things come and go only
// through these: physics/electricity.js runs only while there is one (docs/electricity.md)
const sources = new Set();
const generators = new Set();
function noteSources(things, add) {
    if (!things) return;
    if (Array.isArray(things)) {
        for (let i = 0; i < things.length; i++) noteSources(things[i], add);
        return;
    }
    if (things.type === 'composite') {
        noteSources(things.bodies, add);
        noteSources(things.composites, add);
        return;
    }
    const m = things.customMeta;
    if (m && m.battery) {
        if (add) sources.add(things);
        else sources.delete(things);
    }
    if (m && m.generator && things.type === 'constraint') {
        if (add) generators.add(things);
        else generators.delete(things);
    }
}

export function worldSources() {
    return sources;
}

// The joints set to make a current as they turn (docs/electricity.md, stage 5)
export function worldGenerators() {
    return generators;
}

export function worldAdd(things) {
    Composite.add(world, things);
    box2dAdded(things);
    noteSources(things, true);
    worldChanges++;
}

export function worldRemove(things) {
    Composite.remove(world, things);
    box2dRemoved(things);
    noteSources(things, false);
    worldChanges++;
}

// The world's lists were put in another order in place (physics/burning.js addJointsInOrder): what was given out from
// them is out of date
export function worldReordered() {
    Composite.setModified(world, true, true, false);
    worldChanges++;
}

// Takes everything out
export function worldClear() {
    Composite.clear(world, false);
    sources.clear();
    generators.clear();
    box2dCleared();
    worldChanges++;
}

// A number that changes each time something is put in or taken out (Rewind keeps one body list until then)
export function worldVersion() {
    return worldChanges;
}

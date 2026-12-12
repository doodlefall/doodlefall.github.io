// What js/core/engine.js hands the game under Box2D (unless ?engine=matter), under Matter's names. Matter.js still builds
// the bodies and joints and keeps the list of what is in the world (Bodies, Composite, Constraint, Vector
// are Matter's own); what moves them is Box2D:
// - Engine.update steps the Box2D world (step.js)
// - each Body function that moves a body or changes what it is made of runs Matter's own and then passes
//   the change on to the body's Box2D body (body.js)
// - box2dAdded, box2dRemoved and box2dCleared, called by worldAdd, worldRemove and worldClear, give what
//   comes into the world a Box2D body or joint and take it away from what leaves
import {
    destroyBody, passOnInertia, passOnMass, passOnSpin, passOnTransform, passOnType, passOnVelocity, rebuildBody,
    realizeBody, wake
} from './body.js';
import { forgetContacts } from './contacts.js';
import { destroyJoint, realizeJoint } from './joints.js';
import { stepWorld } from './step.js';
import { b2, createWorld, renewWorld } from './world.js';

const MatterBody = Matter.Body;

const Body = Object.create(MatterBody);
// Matter's Body.nextGroup counts on its own object: the game's reads and writes go there
Object.defineProperty(Body, '_nextNonCollidingGroupId', {
    get: () => MatterBody._nextNonCollidingGroupId,
    set: id => { MatterBody._nextNonCollidingGroupId = id; }
});
Object.assign(Body, {
    setPosition(body, position, updateVelocity) {
        MatterBody.setPosition(body, position, updateVelocity);
        passOnTransform(body);
        if (updateVelocity) passOnVelocity(body);
    },
    setAngle(body, angle, updateVelocity) {
        MatterBody.setAngle(body, angle, updateVelocity);
        passOnTransform(body);
        if (updateVelocity) passOnSpin(body);
    },
    translate(body, translation, updateVelocity) {
        MatterBody.translate(body, translation, updateVelocity);
        passOnTransform(body);
        if (updateVelocity) passOnVelocity(body);
    },
    rotate(body, rotation, point, updateVelocity) {
        MatterBody.rotate(body, rotation, point, updateVelocity);
        passOnTransform(body);
        if (updateVelocity) {
            passOnVelocity(body);
            passOnSpin(body);
        }
    },
    setVelocity(body, velocity) {
        MatterBody.setVelocity(body, velocity);
        passOnVelocity(body);
    },
    setSpeed(body, speed) {
        MatterBody.setSpeed(body, speed);
        passOnVelocity(body);
    },
    setAngularVelocity(body, velocity) {
        MatterBody.setAngularVelocity(body, velocity);
        passOnSpin(body);
    },
    setAngularSpeed(body, speed) {
        MatterBody.setAngularSpeed(body, speed);
        passOnSpin(body);
    },
    setStatic(body, isStatic) {
        MatterBody.setStatic(body, isStatic);
        passOnType(body);
    },
    setDensity(body, density) {
        MatterBody.setDensity(body, density);
        passOnMass(body);
    },
    setMass(body, mass) {
        MatterBody.setMass(body, mass);
        passOnMass(body);
    },
    setInertia(body, inertia) {
        MatterBody.setInertia(body, inertia);
        passOnInertia(body);
    },
    scale(body, scaleX, scaleY, point) {
        MatterBody.scale(body, scaleX, scaleY, point);
        rebuildBody(body);
    },
    setVertices(body, vertices) {
        MatterBody.setVertices(body, vertices);
        rebuildBody(body);
    },
    setParts(body, parts, autoHull) {
        MatterBody.setParts(body, parts, autoHull);
        rebuildBody(body);
    },
    setCentre(body, centre, relative) {
        MatterBody.setCentre(body, centre, relative);
        rebuildBody(body);
    }
});

const Sleeping = Object.create(Matter.Sleeping);
Sleeping.set = (body, isSleeping) => {
    if (!isSleeping) wake(body);
};

const Engine = Object.create(Matter.Engine);
Engine.update = (engine, delta = 1000 / 60) => {
    stepWorld(engine, delta, () => Matter.Composite.allConstraints(engine.world));
    return engine;
};

export const compat = {
    Engine,
    Bodies: Matter.Bodies,
    Body,
    Composite: Matter.Composite,
    Constraint: Matter.Constraint,
    Events: Matter.Events,
    Vector: Matter.Vector,
    Sleeping
};

// Creates the Box2D world for the game's engine object (once)
export function startBox2D(engine) {
    createWorld(engine);
}

// things: what worldAdd/worldRemove were given: a body, a joint, a composite, or a list of them, mixed
function sortOut(things, bodies, joints) {
    if (Array.isArray(things)) {
        for (const thing of things) sortOut(thing, bodies, joints);
    } else if (things.type === 'body') {
        bodies.push(things);
    } else if (things.type === 'constraint') {
        joints.push(things);
    } else if (things.type === 'composite') {
        bodies.push(...Matter.Composite.allBodies(things));
        joints.push(...Matter.Composite.allConstraints(things));
    }
}

export function box2dAdded(things) {
    const bodies = [], joints = [];
    sortOut(things, bodies, joints);
    for (const body of bodies) realizeBody(body);
    for (const joint of joints) realizeJoint(joint);
}

export function box2dRemoved(things) {
    const bodies = [], joints = [];
    sortOut(things, bodies, joints);
    for (const joint of joints) destroyJoint(joint);
    for (const body of bodies) destroyBody(body);
}

// Everything left the world: the game's bodies and joints let go of their Box2D ones, and a new world takes
// the place of the old (world.js: renewWorld), so a scene built after this moves as on a fresh page.
// Rewind and Undo never clear the world: they take bodies out and put them back.
export function box2dCleared() {
    for (const c of b2.joints) c._b2 = null;
    for (const body of b2.bodies) body._b2 = null;
    b2.joints.length = 0;
    b2.bodies.length = 0;
    forgetContacts();
    b2.jointsWaiting = false;
    renewWorld();
}

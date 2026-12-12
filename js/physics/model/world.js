// The list of what is in the world, the engine object that holds it with the gravity, and waking a body: the
// game's own, in place of Matter.js's Composite, Engine.create and Sleeping. Box2D moves the bodies
// (js/physics/box2d/); this keeps the list the game loops over, in the order things went in.
//
// Composite works as Matter 0.19's did, to the order and the caching, since what Box2D builds and steps
// first, and so how a scene moves, goes by this order:
// - allBodies (and allConstraints) gives the same array on every call until something is added or removed;
//   then a new one. Taking something out while looping over an array got before is safe: the array isn't
//   changed, the next call gets a new one. Don't change the array you get.
// - add appends, remove takes out the first match where it is (the rest keep their order), clear empties the
//   lists (or keeps the fixed bodies, with keepStatic).
// - A list may hold other composites, with their own lists after its own in allBodies. The game's world is
//   flat, and nothing else of Matter's composites is kept (events, plugins).
// Matter's Common.extend copied options deep; the options given here are flat (label), so a shallow copy
// does the same.
import { nextId } from './ids.js';

export const Composite = {
    // A new, empty list. It uses up an id, as Matter's did (the world's is the first one made)
    create(options = {}) {
        return Object.assign({
            id: nextId(),
            type: 'composite',
            parent: null,
            isModified: false,
            bodies: [],
            constraints: [],
            composites: [],
            label: 'Composite',
            plugin: {},
            cache: { allBodies: null, allConstraints: null, allComposites: null }
        }, options);
    },

    // Marks composite changed (or not); a change forgets the arrays allBodies and the like gave out.
    // updateParents and updateChildren pass it up and down the nesting.
    setModified(composite, isModified, updateParents = false, updateChildren = false) {
        composite.isModified = isModified;
        if (isModified && composite.cache) {
            composite.cache.allBodies = null;
            composite.cache.allConstraints = null;
            composite.cache.allComposites = null;
        }
        if (updateParents && composite.parent) Composite.setModified(composite.parent, isModified, updateParents, updateChildren);
        if (updateChildren) {
            for (let i = 0; i < composite.composites.length; i++) {
                Composite.setModified(composite.composites[i], isModified, updateParents, updateChildren);
            }
        }
    },

    // Puts in a body, a joint, a composite, or a list of them, mixed, in that order
    add(composite, object) {
        const objects = [].concat(object);
        for (let i = 0; i < objects.length; i++) {
            const obj = objects[i];
            switch (obj.type) {
            case 'body':
                if (obj.parent !== obj) {
                    console.warn('Composite.add: skipped adding a compound body part (you must add its parent instead)');
                    break;
                }
                Composite.addBody(composite, obj);
                break;
            case 'constraint':
                Composite.addConstraint(composite, obj);
                break;
            case 'composite':
                Composite.addComposite(composite, obj);
                break;
            }
        }
        return composite;
    },

    // Takes out a body, a joint, a composite, or a list of them; deep: from the nested composites too
    remove(composite, object, deep) {
        const objects = [].concat(object);
        for (let i = 0; i < objects.length; i++) {
            const obj = objects[i];
            switch (obj.type) {
            case 'body':
                Composite.removeBody(composite, obj, deep);
                break;
            case 'constraint':
                Composite.removeConstraint(composite, obj, deep);
                break;
            case 'composite':
                Composite.removeComposite(composite, obj, deep);
                break;
            }
        }
        return composite;
    },

    addComposite(composite, child) {
        composite.composites.push(child);
        child.parent = composite;
        Composite.setModified(composite, true, true, false);
        return composite;
    },

    removeComposite(composite, child, deep) {
        const at = composite.composites.indexOf(child);
        if (at !== -1) Composite.removeCompositeAt(composite, at);
        if (deep) {
            for (let i = 0; i < composite.composites.length; i++) Composite.removeComposite(composite.composites[i], child, true);
        }
        return composite;
    },

    removeCompositeAt(composite, at) {
        composite.composites.splice(at, 1);
        Composite.setModified(composite, true, true, false);
        return composite;
    },

    addBody(composite, body) {
        composite.bodies.push(body);
        Composite.setModified(composite, true, true, false);
        return composite;
    },

    removeBody(composite, body, deep) {
        const at = composite.bodies.indexOf(body);
        if (at !== -1) Composite.removeBodyAt(composite, at);
        if (deep) {
            for (let i = 0; i < composite.composites.length; i++) Composite.removeBody(composite.composites[i], body, true);
        }
        return composite;
    },

    removeBodyAt(composite, at) {
        composite.bodies.splice(at, 1);
        Composite.setModified(composite, true, true, false);
        return composite;
    },

    addConstraint(composite, constraint) {
        composite.constraints.push(constraint);
        Composite.setModified(composite, true, true, false);
        return composite;
    },

    removeConstraint(composite, constraint, deep) {
        const at = composite.constraints.indexOf(constraint);
        if (at !== -1) Composite.removeConstraintAt(composite, at);
        if (deep) {
            for (let i = 0; i < composite.composites.length; i++) Composite.removeConstraint(composite.composites[i], constraint, true);
        }
        return composite;
    },

    removeConstraintAt(composite, at) {
        composite.constraints.splice(at, 1);
        Composite.setModified(composite, true, true, false);
        return composite;
    },

    // Empties composite: its joints and nested composites, and its bodies, or with keepStatic all but the
    // fixed ones. deep: the nested composites are emptied the same way first.
    clear(composite, keepStatic, deep) {
        if (deep) {
            for (let i = 0; i < composite.composites.length; i++) Composite.clear(composite.composites[i], keepStatic, true);
        }
        if (keepStatic) composite.bodies = composite.bodies.filter(body => body.isStatic);
        else composite.bodies.length = 0;
        composite.constraints.length = 0;
        composite.composites.length = 0;
        Composite.setModified(composite, true, true, false);
        return composite;
    },

    // Every body in composite and the composites in it, in order (see the top of this file)
    allBodies(composite) {
        if (composite.cache && composite.cache.allBodies) return composite.cache.allBodies;
        let bodies = [].concat(composite.bodies);
        for (let i = 0; i < composite.composites.length; i++) bodies = bodies.concat(Composite.allBodies(composite.composites[i]));
        if (composite.cache) composite.cache.allBodies = bodies;
        return bodies;
    },

    allConstraints(composite) {
        if (composite.cache && composite.cache.allConstraints) return composite.cache.allConstraints;
        let constraints = [].concat(composite.constraints);
        for (let i = 0; i < composite.composites.length; i++) constraints = constraints.concat(Composite.allConstraints(composite.composites[i]));
        if (composite.cache) composite.cache.allConstraints = constraints;
        return constraints;
    },

    allComposites(composite) {
        if (composite.cache && composite.cache.allComposites) return composite.cache.allComposites;
        let composites = [].concat(composite.composites);
        for (let i = 0; i < composite.composites.length; i++) composites = composites.concat(Composite.allComposites(composite.composites[i]));
        if (composite.cache) composite.cache.allComposites = composites;
        return composites;
    },

    // The body, joint or composite (type: 'body', 'constraint', 'composite') with this id, or null. A body's
    // parts are not in the lists, so only whole bodies are found.
    get(composite, id, type) {
        let objects;
        if (type === 'body') objects = Composite.allBodies(composite);
        else if (type === 'constraint') objects = Composite.allConstraints(composite);
        else if (type === 'composite') objects = Composite.allComposites(composite).concat(composite);
        if (!objects) return null;
        const key = id.toString();
        for (let i = 0; i < objects.length; i++) {
            if (objects[i].id.toString() === key) return objects[i];
        }
        return null;
    }
};

// The engine object: the world and the gravity (x, y: its direction and strength; scale: the game's units,
// as Matter's), which the game sets and Box2D reads before each step (box2d/step.js). The world is made here,
// so it takes the first id, as under Matter.
export function createEngine() {
    return {
        gravity: { x: 0, y: 1, scale: 0.001 },
        world: Composite.create({ label: 'World' })
    };
}

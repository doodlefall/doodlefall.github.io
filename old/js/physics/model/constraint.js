// Joints as the game keeps them: what Matter.js 0.19's Constraint made, with the same fields, defaults and
// sums, so a joint built here is the one Matter built, to the last bit and in the same field order (Rewind and
// saving copy joints' fields). Box2D moves them (js/physics/box2d/joints.js); nothing here solves anything.
import { nextId } from './ids.js';

// Makes a joint out of options and returns it. As Matter's did, it fills in the options object itself and
// hands that back, so the fields come in the order the caller gave them, then the ones added here.
// - bodyA, bodyB: what it joins (either may be left out: then that end is fixed at pointA or pointB, in the
//   world). pointA, pointB: where on each body, from its middle (0, 0 when left out).
// - length: how far apart the two ends are kept; left out, as far as they are now.
// - stiffness: 1 for a rigid rod, 0.7 for a pin (length 0), when left out.
function create(options) {
    const c = options;
    if (c.bodyA && !c.pointA) c.pointA = { x: 0, y: 0 };
    if (c.bodyB && !c.pointB) c.pointB = { x: 0, y: 0 };
    const a = c.bodyA ? { x: c.bodyA.position.x + c.pointA.x, y: c.bodyA.position.y + c.pointA.y } : c.pointA;
    const b = c.bodyB ? { x: c.bodyB.position.x + c.pointB.x, y: c.bodyB.position.y + c.pointB.y } : c.pointB;
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const apart = Math.sqrt(dx * dx + dy * dy);
    c.length = c.length !== undefined ? c.length : apart;
    c.id = c.id || nextId();
    c.label = c.label || 'Constraint';
    c.type = 'constraint';
    c.stiffness = c.stiffness || (c.length > 0 ? 1 : 0.7);
    c.damping = c.damping || 0;
    c.angularStiffness = c.angularStiffness || 0;
    c.angleA = c.bodyA ? c.bodyA.angle : c.angleA;
    c.angleB = c.bodyB ? c.bodyB.angle : c.angleB;
    c.plugin = {};
    // How it is drawn: a pin (rigid, length 0) without its anchors, a soft one as a spring, else a line
    const render = { visible: true, lineWidth: 2, strokeStyle: '#ffffff', type: 'line', anchors: true };
    if (c.length === 0 && c.stiffness > 0.1) {
        render.type = 'pin';
        render.anchors = false;
    } else if (c.stiffness < 0.9) {
        render.type = 'spring';
    }
    c.render = extend(render, c.render);
    return c;
}

// Copies from's fields onto to, going into plain objects field by field rather than replacing them (Matter's
// Common.extend, deep)
function extend(to, from) {
    if (!from) return to;
    for (const key in from) {
        const value = from[key];
        if (value && value.constructor === Object) {
            if (to[key] && to[key].constructor !== Object) {
                to[key] = value;
            } else {
                to[key] = to[key] || {};
                extend(to[key], value);
            }
        } else {
            to[key] = value;
        }
    }
    return to;
}

// Where the joint's end on bodyA is now, in the world (pointA itself for an end fixed in the world)
function pointAWorld(c) {
    return {
        x: (c.bodyA ? c.bodyA.position.x : 0) + (c.pointA ? c.pointA.x : 0),
        y: (c.bodyA ? c.bodyA.position.y : 0) + (c.pointA ? c.pointA.y : 0)
    };
}

// ...and its end on bodyB
function pointBWorld(c) {
    return {
        x: (c.bodyB ? c.bodyB.position.x : 0) + (c.pointB ? c.pointB.x : 0),
        y: (c.bodyB ? c.bodyB.position.y : 0) + (c.pointB ? c.pointB.y : 0)
    };
}

export const Constraint = { create, pointAWorld, pointBWorld };

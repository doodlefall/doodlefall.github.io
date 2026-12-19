// Which bodies a joint holds, and making a joint again on other bodies (docs/pulleys.md, section 3).
//
// A joint joins bodyA and bodyB; either may be missing, and that end is then a point in the world. A pulley rope
// (customMeta.jointType 'pulley') is threaded over wheels as well: bodies of their own, in order, in c.via, with the
// side it passes each on in c.sides (+1 clockwise on the screen, -1 the other way). They are fields of the joint's
// own, not of customMeta, which a save writes whole (a body in it would make JSON.stringify throw).
//
// Code that asks "is one of these bodies on this joint?" asks here, so a rope goes with a wheel as it goes with a
// tied body (erased, eaten, burnt, blown apart), comes back with it (undo, Rewind), is copied only with all of its
// wheels, and keeps them out of portals. For every other joint these give what bodyA and bodyB alone gave.
import { Constraint } from './model/constraint.js';

export function isPulley(c) {
    return !!c.customMeta && c.customMeta.jointType === 'pulley';
}

// Every body of joint c: its ends (bodyA, then bodyB), then a pulley's wheels in order
export function jointBodies(c) {
    const out = [];
    if (c.bodyA) out.push(c.bodyA);
    if (c.bodyB) out.push(c.bodyB);
    const via = c.via;
    if (via) for (let i = 0; i < via.length; i++) out.push(via[i]);
    return out;
}

// Whether a body of joint c is in set (a Set)
export function jointTouches(c, set) {
    if ((c.bodyA && set.has(c.bodyA)) || (c.bodyB && set.has(c.bodyB))) return true;
    const via = c.via;
    if (via) for (let i = 0; i < via.length; i++) if (set.has(via[i])) return true;
    return false;
}

// Whether every body of joint c is in set (a Set): an end that is a point in the world needs nothing. A joint
// that comes back only once all it holds is back asks this.
export function jointAllIn(c, set) {
    if ((c.bodyA && !set.has(c.bodyA)) || (c.bodyB && !set.has(c.bodyB))) return false;
    const via = c.via;
    if (via) for (let i = 0; i < via.length; i++) if (!set.has(via[i])) return false;
    return true;
}

// Joint c made again from opts (its ends on other bodies: a body cut, bitten or burnt into pieces hands its joints to
// the piece at each end), carrying a pulley's wheels and sides over. opts is the caller's, in the caller's order; the
// wheels go last, so every other joint is made as it was.
export function remakeJoint(c, opts) {
    if (c.via) {
        opts.via = c.via.slice();
        opts.sides = c.sides.slice();
    }
    return Constraint.create(opts);
}

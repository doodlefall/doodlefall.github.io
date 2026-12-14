// Moving, turning and scaling bodies in place, as the Select tool does (docs/select-editing.md): with the joints pinned from
// them to a point in the world, and the holes riding on them. A body keeps everything about its shape in its own
// frame (outline, rough edges, pits, char, cells), so moving or turning it carries all of that along.
//
// A pose is where a set of bodies, their world pins and their holes are: taken with poseOf and put back with
// putPose, which is how a move or a turn is undone.
import { Body, Composite, world, worldAdd, worldRemove } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot, wakeBody } from './body-utils.js';
import { realizeWaitingJoints, turnJointEnds } from './box2d/joints.js';
import { scaleBody } from './burning.js';

// The joints from one of these bodies to a point in the world, with the name of their world end
function worldPinsOf(set) {
    const out = [];
    for (const c of Composite.allConstraints(world)) {
        if (c.bodyA && !c.bodyB && set.has(c.bodyA)) out.push({ c, end: 'pointB' });
        else if (c.bodyB && !c.bodyA && set.has(c.bodyB)) out.push({ c, end: 'pointA' });
    }
    return out;
}

// The holes riding on one of these bodies (toys/holes/core.js: anchorBody, at anchorX, anchorY in its own frame)
function holesOn(set) {
    return state.attractors.filter(w => w.anchorBody && set.has(w.anchorBody));
}

// Moves a joint's world end: its Box2D joint is made again there
function movePin(c, end, x, y) {
    if (c[end].x === x && c[end].y === y) return;
    const inWorld = Composite.allConstraints(world).includes(c);
    if (inWorld) worldRemove(c);
    c[end] = { x, y };
    if (inWorld) worldAdd(c);
}

// A hole riding on a body is where the body carries it
function followBody(w) {
    const b = w.anchorBody;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const ax = w.anchorX || 0;
    const ay = w.anchorY || 0;
    w.x = b.position.x + ax * cos - ay * sin;
    w.y = b.position.y + ax * sin + ay * cos;
}

// Standing still where it was put, and where Reset Pose puts it back
function settle(b) {
    Body.setVelocity(b, { x: 0, y: 0 });
    Body.setAngularVelocity(b, 0);
    wakeBody(b);
    recordPoseSnapshot(b);
}

export function poseOf(bodies) {
    const set = new Set(bodies);
    return {
        bodies: bodies.map(b => ({ b, x: b.position.x, y: b.position.y, angle: b.angle })),
        pins: worldPinsOf(set).map(({ c, end }) => ({ c, end, x: c[end].x, y: c[end].y })),
        holes: holesOn(set).map(w => ({ w, jetAngle: w.jetAngle }))
    };
}

export function samePose(a, b) {
    const near = (p, q) => Math.abs(p - q) < 1e-9;
    return a.bodies.length === b.bodies.length
        && a.bodies.every((p, i) => near(p.x, b.bodies[i].x) && near(p.y, b.bodies[i].y) && near(p.angle, b.bodies[i].angle))
        && a.pins.every((p, i) => b.pins[i] && near(p.x, b.pins[i].x) && near(p.y, b.pins[i].y))
        && a.holes.every((h, i) => b.holes[i] && h.jetAngle === b.holes[i].jetAngle);
}

export function putPose(pose) {
    for (const p of pose.bodies) {
        Body.setPosition(p.b, { x: p.x, y: p.y });
        Body.setAngle(p.b, p.angle);
        settle(p.b);
    }
    pose.pins.forEach(p => movePin(p.c, p.end, p.x, p.y));
    for (const h of pose.holes) {
        if (h.jetAngle === undefined) delete h.w.jetAngle;
        else h.w.jetAngle = h.jetAngle;
        if (h.w.anchorBody) followBody(h.w);
    }
    turnJointEnds();
}

// Moves the bodies by (dx, dy), with their world pins and holes
export function moveBodies(bodies, dx, dy) {
    const set = new Set(bodies);
    for (const b of bodies) {
        Body.setPosition(b, { x: b.position.x + dx, y: b.position.y + dy });
        settle(b);
    }
    worldPinsOf(set).forEach(({ c, end }) => movePin(c, end, c[end].x + dx, c[end].y + dy));
    holesOn(set).forEach(followBody);
}

// Turns the bodies by `turn` radians about `pivot`, with their world pins and holes (a hole's jet turns too)
export function turnBodies(bodies, pivot, turn) {
    if (turn === 0) return;
    const set = new Set(bodies);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const about = p => ({
        x: pivot.x + (p.x - pivot.x) * cos - (p.y - pivot.y) * sin,
        y: pivot.y + (p.x - pivot.x) * sin + (p.y - pivot.y) * cos
    });
    for (const b of bodies) {
        Body.setPosition(b, about(b.position));
        Body.setAngle(b, b.angle + turn);
        settle(b);
    }
    worldPinsOf(set).forEach(({ c, end }) => {
        const p = about(c[end]);
        movePin(c, end, p.x, p.y);
    });
    for (const w of holesOn(set)) {
        if (w.jets && w.jetAngle !== undefined) w.jetAngle = ((w.jetAngle + (turn * 180) / Math.PI) % 360 + 540) % 360 - 180;
        followBody(w);
    }
    turnJointEnds(); // (the joints' ends on the bodies turn with them)
}

// ---- Scaling -------------------------------------------------------------------------------------------------

const scalePoint = (p, k) => p && { x: p.x * k, y: p.y * k };

// A car's look is drawn from points in its body's own frame (tools/car.js)
function scaleCarLook(look, k) {
    if (!look) return;
    if (look.windows) look.windows = look.windows.map(poly => poly.map(p => scalePoint(p, k)));
    if (look.cage) look.cage = look.cage.map(p => scalePoint(p, k));
    ['light', 'exhaust', 'antenna'].forEach(key => { if (look[key]) look[key] = scalePoint(look[key], k); });
}

// Makes the bodies k times as big about `pivot`, evenly, with what goes with them: each body's own shape
// (burning.js scaleBody: outline, mass, a stroke's points and thickness, rough edges, pits, the spots its joints hold
// it at), the length of the joints among them or from one of them to a point in the world (and that point), its
// rockets and car look, a whole jelly's beads, and the holes riding on it (which keep their own size). A drop of
// liquid keeps its size: a puddle spreads out or draws together. Density stays, so a bigger thing is heavier.
export function scaleBodies(bodies, pivot, k) {
    if (k === 1 || !(k > 0)) return;
    const set = new Set(bodies);
    const about = p => ({ x: pivot.x + (p.x - pivot.x) * k, y: pivot.y + (p.y - pivot.y) * k });
    for (const c of Composite.allConstraints(world)) {
        if (!c.bodyA && !c.bodyB) continue;
        if ((!c.bodyA || set.has(c.bodyA)) && (!c.bodyB || set.has(c.bodyB))) c.length *= k;
    }
    for (const { c, end } of worldPinsOf(set)) c[end] = about(c[end]);
    for (const b of bodies) {
        Body.setPosition(b, about(b.position));
        const meta = b.customMeta || {};
        if (!meta.isFluid) {
            scaleBody(b, k);
            scaleCarLook(meta.carLook, k);
        }
        settle(b);
    }
    for (const t of state.thrusters) if (set.has(t.body)) t.localPos = scalePoint(t.localPos, k);
    for (const jg of state.jellyGroups) {
        if (!jg.nodes.every(n => set.has(n))) continue;
        jg.nodeRadius *= k;
        if (jg.restArea) jg.restArea *= k * k;
    }
    for (const w of holesOn(set)) {
        w.anchorX = (w.anchorX || 0) * k;
        w.anchorY = (w.anchorY || 0) * k;
        followBody(w);
    }
    realizeWaitingJoints(Composite.allConstraints(world)); // (the joints of a rebuilt body, made again now)
    turnJointEnds();
}

// The most and least a selection may be scaled by from where it is: nothing smaller than MIN_SIZE across, and the
// whole no bigger than the world
const MIN_SIZE = 6;
export function scaleLimits(bodies, frameW, frameH, worldW, worldH) {
    let least = 0;
    for (const b of bodies) {
        if (b.customMeta && b.customMeta.isFluid) continue;
        const size = Math.min(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y);
        if (size > 0) least = Math.max(least, MIN_SIZE / size);
    }
    const most = Math.min(worldW / Math.max(1, frameW), worldH / Math.max(1, frameH));
    return { least: Math.min(least, 1), most: Math.max(most, 1) };
}

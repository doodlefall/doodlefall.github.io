// Clean orbits: things circle a hole without spiralling in, and a flung body shows the path it will take.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// Around a black hole with the trait nothing wears an orbit down:
//   - its pull is the bare pull: no drag in its disc, no sideways tug, and it doesn't reach out for what
//     circles it when it goes hungry (toys/wells.js leaves all three out)
//   - the air takes nothing either: each step, a body in the hole's reach is spared it for that step
//     (physics/body-utils.js: spareFromAir). Nothing on the body is changed (its frictionAir stays as it
//     is), so there is nothing to put back when it leaves the reach or the hole goes.
//   - its spin bends paths instead of pushing things along: each step a body's stride is turned a little,
//     much more close to the core than far out (with the cube of the distance), and made no longer or
//     shorter. So nothing gains or loses speed by it, and an orbit stays an orbit. What the player sees:
//     a thing dropped near the hole doesn't fall straight in, it swings round the core the way the spin
//     turns and comes back out, again and again; far out, an orbit barely feels it. With spin 0 the hole
//     pulls and nothing else: what is aimed at the core goes in.
// What reaches the core is still eaten.
import { ctx } from '../../core/canvas.js';
import { Body, REALISTIC_DENSITY, engine, usingBox2D } from '../../core/engine.js';
import { state } from '../../core/state.js';
import { WORLD } from '../../core/view.js';
import { bodyTime, prevPosition, spareFromAir } from '../../physics/body-utils.js';
import { SUBSTEPS } from '../../physics/box2d/world.js';
import { MATERIALS } from '../../physics/materials.js';
import { TAU } from '../common.js';
import { pullOnPoint } from '../wells.js';
import { discOf, horizonOf, powerOf, reachOf, spinOf } from './size.js';
import { holeX, holeY, timeScaleAt } from './time.js';

const BEND = 0.022; // rad a step that a hole of strength 1 and spin 1 turns a path 100 px from its core
const BEND_CLOSEST = 25; // px: closer in than this, the bend stops growing (as the pull does)
const BEND_MOST = 0.3; // rad a step, however strong the hole and its spin
const BEND_LEAST = 0.0002; // rad a step: less than this isn't worth turning a body for (past 480 px at strength 1, spin 1)
const STEP_MS = 1000 / 60; // one physics step (loop.js)

// A hole things circle cleanly (a white hole pushes everything away: nothing circles it)
function cleans(well) {
    return !!well.orbits && well.mode === 'pull';
}

// How far the hole turns the path of a thing at dist from its core in one step (rad; positive: the way a
// positive spin carries things round, anticlockwise on screen)
function bendOf(well, dist) {
    const spin = spinOf(well);
    if (spin === 0) return 0;
    const near = 100 / Math.max(dist, BEND_CLOSEST);
    const bend = BEND * spin * powerOf(well) * near * near * near;
    return Math.max(-BEND_MOST, Math.min(BEND_MOST, bend));
}

// How far the clean holes in reach of (x, y) turn the path of `body` there in one step (rad).
// ahead: with the holes where they will be that many steps from now (the path preview looks ahead)
function bendAt(x, y, body, ahead) {
    const wells = state.attractors;
    let bend = 0;
    for (let w = 0; w < wells.length; w++) {
        const well = wells[w];
        if (!cleans(well) || well.anchorBody === body) continue;
        const dist = Math.hypot(holeX(well, ahead) - x, holeY(well, ahead) - y);
        if (dist <= reachOf(well)) bend += bendOf(well, dist);
    }
    return bend;
}

const force = { x: 0, y: 0 }; // scratch
const spot = { x: 0, y: 0 };

// Under Box2D: turns b's speed by half of bend (the turn of its whole stride), unless that is too little to
// bother with. (kx, ky): the kick the holes' pull is about to give it this step (toys/wells.js), which is
// turned with it, as Matter turns the speed a body has after the pull: turned without it, an orbit
// creeps in or out by a few px a round.
function turnSpeed(b, bend, kx = 0, ky = 0) {
    if (bend < BEND_LEAST && bend > -BEND_LEAST) return;
    const cos = Math.cos(bend / 2);
    const sin = Math.sin(bend / 2);
    const vx = b.velocity.x + kx;
    const vy = b.velocity.y + ky;
    spot.x = vx * cos - vy * sin - kx;
    spot.y = vx * sin + vy * cos - ky;
    Body.setVelocity(b, spot);
}

// Under Box2D: the kick the holes' pull gives a thing at (x, y) in a step, in px a step, into `force`
// (physics/forces.js: addKick). ahead: with the holes where they will be that many steps from now.
function kickAt(x, y, body, scale, ahead) {
    const wells = state.attractors;
    force.x = 0;
    force.y = 0;
    for (let w = 0; w < wells.length; w++) {
        const well = wells[w];
        if (well.anchorBody !== body) pullOnPoint(well, holeX(well, ahead) - x, holeY(well, ahead) - y, 1, scale, force);
    }
    force.x *= STEP_MS * STEP_MS * scale;
    force.y *= STEP_MS * STEP_MS * scale;
}

// How fast a thing must go round a hole of clean orbits to stay on a circle dist from its core (px a step).
// way: 1 the way a positive spin carries things (anticlockwise on screen), -1 the other. With gravity on
// no circle lasts: gravity tugs it out of shape.
export function orbitSpeed(well, dist, way = 1) {
    force.x = 0;
    force.y = 0;
    pullOnPoint(well, dist, 0, 1, 1, force);
    const pull = Math.abs(force.x) * STEP_MS * STEP_MS; // px a step, each step
    // The bend pushes outwards on a thing going round the spin's way, inwards on one going against it:
    // speed² / dist = pull - bend x speed
    const bend = bendOf(well, dist) * way;
    return (-bend * dist + Math.sqrt(bend * bend * dist * dist + 4 * pull * dist)) / 2;
}

// ---- The path a held body would take --------------------------------------------------------------
// While the player holds a body with the grab tool, with gravity on: where it would go if let go now.
// A point with the body's air drag is stepped ahead the way the engine would step the body, under every
// hole's pull (clean or not), gravity, the disc's drag, slowed time and a clean hole's bend. It knows
// nothing of walls or other bodies: it shows a throw, not a bounce. Holes on the move are taken to keep
// going as they go now.
const PATH_STEPS = 180; // physics steps it looks ahead: 3 seconds
const DOT_GAP = 13; // px between dots
const DOT_SIZE = 2; // px: their radius
const MAX_THROW = 22; // px a step: the fastest the grab tool throws (input/pointer.js)

// A hole that goes hungry reaches out for what lingers in its disc (toys/wells.js: starvingReach and
// swallowIntoWells). The preview counts each hole's hunger on from what it is now, the way it is counted
// there, as if the thrown body were alone with the hole. These four must stay as they are in wells.js.
const STARVE_AFTER = 30; // hungry steps before a hole starts to reach
const STARVE_AGAIN = 8; // hungry steps from one far bite to the next
const STARVE_GROW = 0.5; // px a step its reach grows
const STARVE_EASE = 1; // px a step it shrinks back
const hungers = []; // scratch, per hole: its hungry steps in a row, so far along the path
const growns = []; // scratch, per hole: px it reaches past its horizon there

export const path = new Float32Array((PATH_STEPS + 1) * 2); // x, y after each step, from where the body is now
export let pathFelt = false; // did a hole pull at it anywhere along the way?
export let pathEaten = false; // does it end in a hole?

// Fills `path` for the body let go at (vx, vy) px a step; returns how many points it has
export function predictPath(body, vx, vy) {
    const wells = state.attractors;
    for (let w = 0; w < wells.length; w++) {
        hungers[w] = wells[w].hungry || 0;
        growns[w] = wells[w].grown || 0;
    }
    const meta = body.customMeta || {};
    const g = engine.gravity;
    // A balloon's lift outweighs it (physics/materials.js: applyBalloonLift)
    const weight = meta.material === 'balloon' ? 1 - (body.area * REALISTIC_DENSITY * MATERIALS.balloon.lift) / body.mass : 1;
    const gx = g.x * g.scale * weight;
    const gy = g.y * g.scale * weight;
    const wide = body.bounds.max.x - body.bounds.min.x;
    const tall = body.bounds.max.y - body.bounds.min.y;
    const small = !!(meta.isFluid || meta.isJellyNode);
    let x = body.position.x;
    let y = body.position.y;
    let count = 1;
    path[0] = x;
    path[1] = y;
    pathFelt = false;
    pathEaten = false;
    for (let i = 1; i <= PATH_STEPS && !pathEaten; i++) {
        const scale = timeScaleAt(x, y, body, i);
        if (usingBox2D) {
            // A clean hole's spin turns half the stride before the step, with the pull's kick to come
            // (beforeStep below)
            const bend = bendAt(x + (vx * scale) / 2, y + (vy * scale) / 2, body, i) * scale;
            if (bend >= BEND_LEAST || bend <= -BEND_LEAST) {
                kickAt(x, y, body, scale, i);
                const cos = Math.cos(bend / 2);
                const sin = Math.sin(bend / 2);
                const kx = vx + force.x;
                const ky = vy + force.y;
                vx = kx * cos - ky * sin - force.x;
                vy = kx * sin + ky * cos - force.y;
            }
        }
        let airless = false;
        let keep = 1;
        force.x = 0;
        force.y = 0;
        for (let w = 0; w < wells.length; w++) {
            const well = wells[w];
            if (well.anchorBody === body) continue;
            const dx = holeX(well, i) - x;
            const dy = holeY(well, i) - y;
            if (Math.hypot(dx, dy) > reachOf(well)) continue;
            pathFelt = true;
            if (cleans(well)) airless = true;
            keep *= pullOnPoint(well, dx, dy, 1, scale, force);
        }
        const fromX = x;
        const fromY = y;
        if (usingBox2D) {
            // The discs' drag, then the holes' pull all at once as speed (physics/forces.js: addKick)
            vx = vx * keep + force.x * STEP_MS * STEP_MS * scale;
            vy = vy * keep + force.y * STEP_MS * STEP_MS * scale;
            // Box2D's step, in px a step for a body whose time runs at `scale` (box2d/step.js): it moves at
            // scale of its speed and gravity acts at scale², and in each substep the air takes its share of
            // the speed (box2d/body.js: airOf, box2d/world.js: dampingOf), gravity adds a quarter of the
            // step's and the body moves a quarter of it
            const thin = airless ? 0 : body.frictionAir * scale;
            const air = thin > 0 ? Math.pow(1 - Math.min(thin, 0.99), 1 / SUBSTEPS) : 1;
            const ux = (gx * STEP_MS * STEP_MS * scale * scale) / SUBSTEPS;
            const uy = (gy * STEP_MS * STEP_MS * scale * scale) / SUBSTEPS;
            let sx = vx * scale;
            let sy = vy * scale;
            for (let k = 0; k < SUBSTEPS; k++) {
                sx = sx * air + ux;
                sy = sy * air + uy;
                x += sx / SUBSTEPS;
                y += sy / SUBSTEPS;
            }
            vx = sx / scale;
            vy = sy / scale;
        } else {
            // Matter's Body.update, for a body whose time runs at `scale`
            const air = airless ? 1 : 1 - body.frictionAir * scale;
            vx = vx * keep * air + (force.x + gx) * STEP_MS * STEP_MS * scale;
            vy = vy * keep * air + (force.y + gy) * STEP_MS * STEP_MS * scale;
            x += vx * scale;
            y += vy * scale;
        }
        // Does this stride take it into a hole? (as swallowIntoWells finds it: a big thing is bitten as
        // soon as its edge is there, taken here to be half its size from its middle; the golden ball is
        // never eaten)
        for (let w = 0; w < wells.length && !meta.isHero; w++) {
            const well = wells[w];
            if (well.mode !== 'pull' || !well.swallow || well.anchorBody === body) continue;
            const wx = holeX(well, i);
            const wy = holeY(well, i);
            const horizon = horizonOf(well);
            const edge = !small && Math.max(wide, tall) > horizon * 2.4 ? (wide + tall) / 4 : 0;
            const sx = x - fromX;
            const sy = y - fromY;
            const len2 = sx * sx + sy * sy;
            const t = len2 > 0 ? Math.max(0, Math.min(1, ((wx - fromX) * sx + (wy - fromY) * sy) / len2)) : 1;
            const cx = fromX + sx * t;
            const cy = fromY + sy * t;
            const gap = Math.hypot(wx - cx, wy - cy) - edge;
            let reach = horizon;
            if (!well.orbits) {
                // (a hole of clean orbits never reaches out)
                const near = discOf(well) * Math.min(1, powerOf(well));
                const hungry = hungers[w];
                let grown = growns[w];
                if (hungry === 0) grown = Math.max(0, grown - STARVE_EASE);
                else if (hungry >= (grown > 0 ? STARVE_AGAIN : STARVE_AFTER)) {
                    grown = Math.min(Math.max(0, near - horizon), grown + STARVE_GROW);
                }
                growns[w] = grown;
                if (hungry >= STARVE_AGAIN) reach += grown;
                hungers[w] = gap < near ? hungry + 1 : 0;
            }
            if (gap < reach) {
                x = cx;
                y = cy;
                pathEaten = true;
                break;
            }
        }
        // A clean hole's spin turns the stride (afterStep below)
        if (usingBox2D) {
            const bend = pathEaten ? 0 : bendAt((fromX + x) / 2, (fromY + y) / 2, body, i) * scale;
            if (bend >= BEND_LEAST || bend <= -BEND_LEAST) {
                const cos = Math.cos(bend / 2);
                const sin = Math.sin(bend / 2);
                const tx = vx * cos - vy * sin;
                vy = vx * sin + vy * cos;
                vx = tx;
            }
            path[count * 2] = x;
            path[count * 2 + 1] = y;
            count++;
            if (x < 0 || x > WORLD.w || y < 0 || y > WORLD.h) break; // out of the picture
            continue;
        }
        const bend = airless && !pathEaten ? bendAt((fromX + x) / 2, (fromY + y) / 2, body, i) : 0;
        if (bend >= BEND_LEAST || bend <= -BEND_LEAST) {
            const cos = Math.cos(bend * scale);
            const sin = Math.sin(bend * scale);
            const tx = vx * cos - vy * sin;
            const ty = vx * sin + vy * cos;
            x += ((tx - vx) * scale) / 2;
            y += ((ty - vy) * scale) / 2;
            vx = tx;
            vy = ty;
        }
        path[count * 2] = x;
        path[count * 2 + 1] = y;
        count++;
        if (x < 0 || x > WORLD.w || y < 0 || y > WORLD.h) break; // out of the picture
    }
    return count;
}

function drawPath(count, skip) {
    ctx.save();
    // Dots at even gaps along the way, fainter the further ahead: in four shades, each drawn in one go
    const shades = 4;
    let shade = -1;
    let next = Math.max(DOT_GAP, skip); // how far along the way the next dot goes (none under the body itself)
    let gone = 0;
    for (let i = 1; i < count; i++) {
        const ax = path[i * 2 - 2];
        const ay = path[i * 2 - 1];
        const sx = path[i * 2] - ax;
        const sy = path[i * 2 + 1] - ay;
        const len = Math.hypot(sx, sy);
        const now = Math.min(shades - 1, Math.floor((i * shades) / PATH_STEPS));
        if (now !== shade) {
            if (shade >= 0) ctx.fill();
            shade = now;
            ctx.fillStyle = `rgba(224, 231, 255, ${0.85 - 0.18 * shade})`;
            ctx.beginPath();
        }
        while (next <= gone + len) {
            const t = (next - gone) / len;
            const px = ax + sx * t;
            const py = ay + sy * t;
            ctx.moveTo(px + DOT_SIZE, py);
            ctx.arc(px, py, DOT_SIZE, 0, TAU);
            next += DOT_GAP;
        }
        gone += len;
    }
    if (shade >= 0) ctx.fill();
    if (pathEaten) {
        // Where it goes into a hole
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(path[count * 2 - 2], path[count * 2 - 1], 6, 0, TAU);
        ctx.stroke();
    }
    ctx.restore();
}

export const orbitsFeature = {
    // Before the engine moves the bodies: the air's share is given back to those in a clean hole's reach
    beforeStep(bodies) {
        const wells = state.attractors;
        let any = false;
        for (let w = 0; w < wells.length && !any; w++) any = cleans(wells[w]);
        if (!any) return;
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (b.isStatic || b.isSleeping) continue;
            // Under Box2D the spin turns a path by the body's speed alone, half of it now and half after
            // the step (afterStep), so that nothing is moved by hand: as Matter's turned stride, it is
            // turned as if halfway through the stride. (The air is spared below, and the pull is a kick,
            // physics/forces.js: under both engines the body then goes round as Matter's update takes it.)
            if (usingBox2D) {
                const t = bodyTime(b);
                const bend = bendAt(b.position.x + (b.velocity.x * t) / 2, b.position.y + (b.velocity.y * t) / 2, b, 0) * t;
                if (bend >= BEND_LEAST || bend <= -BEND_LEAST) {
                    kickAt(b.position.x, b.position.y, b, t, 0);
                    turnSpeed(b, bend, force.x, force.y);
                }
            }
            if (b.frictionAir <= 0) continue;
            let near = false;
            for (let w = 0; w < wells.length && !near; w++) {
                const well = wells[w];
                near = cleans(well) && b !== well.anchorBody
                    && Math.hypot(well.x - b.position.x, well.y - b.position.y) <= reachOf(well);
            }
            if (near) spareFromAir(b);
        }
    },

    // After the engine has moved them: a clean hole's spin turns each body's stride. The body is put
    // where it would be had it turned halfway through the stride: turned only at the stride's end, it
    // would be nudged along its orbit a little every step, and orbits would creep in or out.
    afterStep(bodies) {
        const wells = state.attractors;
        let any = false;
        for (let w = 0; w < wells.length && !any; w++) any = cleans(wells[w]) && spinOf(wells[w]) !== 0;
        if (!any) return;
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (b.isStatic || b.isSleeping) continue;
            const prev = prevPosition(b);
            const sx = b.position.x - prev.x;
            const sy = b.position.y - prev.y;
            if (sx === 0 && sy === 0) continue;
            const bend = bendAt(b.position.x - sx / 2, b.position.y - sy / 2, b, 0);
            if (usingBox2D) {
                turnSpeed(b, bend * bodyTime(b));
                continue;
            }
            if (bend < BEND_LEAST && bend > -BEND_LEAST) continue;
            const cos = Math.cos(bend * bodyTime(b));
            const sin = Math.sin(bend * bodyTime(b));
            spot.x = b.position.x + (sx * cos - sy * sin - sx) / 2;
            spot.y = b.position.y + (sx * sin + sy * cos - sy) / 2;
            Body.setPosition(b, spot);
            spot.x = b.velocity.x * cos - b.velocity.y * sin;
            spot.y = b.velocity.x * sin + b.velocity.y * cos;
            Body.setVelocity(b, spot);
        }
    },

    drawOnce() {
        const body = state.grabbedBody;
        if (!body || body.isStatic || !state.gravityEnabled || state.timePaused || state.attractors.length === 0) return;
        const v = state.grabVelocity;
        const count = predictPath(body, Math.max(-MAX_THROW, Math.min(MAX_THROW, v.x)), Math.max(-MAX_THROW, Math.min(MAX_THROW, v.y)));
        if (!pathFelt || count < 2) return;
        drawPath(count, Math.min(body.bounds.max.x - body.bounds.min.x, body.bounds.max.y - body.bounds.min.y) / 2);
    }
};

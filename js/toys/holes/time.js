// Time runs slower near a hole: things move slower and fuses burn slower close to its core.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// A body in the zone of a hole with the trait gets a slower clock of its own (setBodyTime, which is
// Matter's per-body timeScale): in each step it lives through only that part of a step. Matter's
// Body.update (and its stand-in in core/matter-patches.js) shortens the body's stride, the push of every
// force and its air drag by it, and when the scale changes it rescales the stride to match
// (Body._timeCorrection). So body.velocity, which is px per whole step, carries over unchanged: a ball
// that falls through the zone comes out as fast as if the zone weren't there, only later. The disc's drag
// (toys/wells.js), fuses and fires (physics/materials.js) count by the same scale.
//
// Each body goes by where its own middle is; liquids are slowed drop by drop. The beads of a jelly all go
// by the middle of the jelly: slowed one by one, the side nearer the hole would lag and the jelly would be
// squashed by nothing but the clock. Things that are fixed in place get the scale too, so that a block of
// TNT built into a wall near the hole also burns its fuse slowly.
import { ctx } from '../../core/canvas.js';
import { lowGraphics } from '../../core/settings.js';
import { state } from '../../core/state.js';
import { bodyTime, setBodyTime } from '../../physics/body-utils.js';
import { TAU } from '../common.js';
import { lookSizeOf } from './size.js';

const SLOWEST = 0.25; // how fast time runs at the core: a quarter of its speed elsewhere
const ZONE_SIZES = 6; // the zone reaches this many hole sizes (lookSizeOf) from the core: 228 px at strength 1
const RIPPLES = 4; // rings drifting in through the zone at any time
const RIPPLE_SECONDS = 9; // how long one takes from the edge to the core
const RIPPLE_END = 0.14; // where a ripple fades out, as a part of the zone: about where the hole's own glow begins
const DIAL_DASH = [2, 8]; // px: the dots of the ring at the zone's edge, and the gaps between them
const NO_DASH = [];

// How far from its core a hole slows time (px)
export function timeZoneOf(well) {
    return lookSizeOf(well) * ZONE_SIZES;
}

// How fast time runs at u of the way from the core to the zone's edge: SLOWEST at the core, 1 at the
// edge, and level at both ends, so nothing jolts on its way in or out
function paceAt(u) {
    const deep = (1 - u * u) * (1 - u * u);
    return 1 - (1 - SLOWEST) * deep;
}

// Where a hole is `ahead` steps from now, taken to keep going as it goes now (0: where it is). The path
// preview of holes/orbits.js looks ahead with these.
export function holeX(well, ahead) {
    return ahead > 0 && !well.held && !well.anchorBody ? well.x + (well.vx || 0) * ahead : well.x;
}

export function holeY(well, ahead) {
    return ahead > 0 && !well.held && !well.anchorBody ? well.y + (well.vy || 0) * ahead : well.y;
}

// How fast time runs at a point: 1 outside every zone, the slowest of them where zones overlap.
// body: whose time is asked about, if any (a hole doesn't slow the body that carries it).
// ahead: with the holes where they will be that many steps from now
export function timeScaleAt(x, y, body = null, ahead = 0) {
    const wells = state.attractors;
    let scale = 1;
    for (let i = 0; i < wells.length; i++) {
        const well = wells[i];
        if (!well.slowsTime || (body && well.anchorBody === body)) continue;
        const zone = timeZoneOf(well);
        const dx = holeX(well, ahead) - x;
        const dy = holeY(well, ahead) - y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= zone * zone) continue;
        const pace = paceAt(Math.sqrt(d2) / zone);
        if (pace < scale) scale = pace;
    }
    return scale;
}

function anySlows() {
    const wells = state.attractors;
    for (let i = 0; i < wells.length; i++) if (wells[i].slowsTime) return true;
    return false;
}

// Every body whose timeScale isn't 1 just now, whether it is still in the world or not: one that was
// eaten while slowed may come back with Rewind, and must not come back slow
const slowed = [];

function release() {
    for (let i = 0; i < slowed.length; i++) setBodyTime(slowed[i], 1);
    slowed.length = 0;
}

function slow(body, scale) {
    if (bodyTime(body) === 1) slowed.push(body);
    setBodyTime(body, scale);
}

// ---- The look: a faint dial at the zone's edge, and ripples that crawl in ever slower ----------------

// Where a ripple is, as a part of the zone, at each of RIPPLE_STEPS + 1 equal moments on its way from the
// edge to RIPPLE_END: it moves at the pace time runs where it is
const RIPPLE_STEPS = 48;
let rippleWay = null;

function rippleAt(phase) {
    if (!rippleWay) {
        const fine = 2000;
        const times = new Float32Array(fine + 1); // how long it takes to get in as far as 1 - j / fine
        for (let j = 1; j <= fine; j++) times[j] = times[j - 1] + 1 / (fine * paceAt(1 - (j - 0.5) / fine));
        const last = Math.round(fine * (1 - RIPPLE_END));
        rippleWay = new Float32Array(RIPPLE_STEPS + 1);
        for (let k = 0, j = 0; k <= RIPPLE_STEPS; k++) {
            const at = (times[last] * k) / RIPPLE_STEPS;
            while (j < last && times[j] < at) j++;
            rippleWay[k] = 1 - j / fine;
        }
    }
    const p = phase * RIPPLE_STEPS;
    const k = Math.min(RIPPLE_STEPS - 1, Math.floor(p));
    return rippleWay[k] + (rippleWay[k + 1] - rippleWay[k]) * (p - k);
}

export const timeFeature = {
    // Before the engine moves anything, every body gets the pace of time where it is
    beforeStep(bodies) {
        if (slowed.length > 0) release();
        if (!anySlows()) return;
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            const scale = timeScaleAt(b.position.x, b.position.y, b);
            if (scale < 1) slow(b, scale);
        }
        const jellies = state.jellyGroups;
        for (let g = 0; g < jellies.length; g++) {
            const nodes = jellies[g].nodes;
            if (nodes.length === 0) continue;
            let x = 0;
            let y = 0;
            for (let k = 0; k < nodes.length; k++) {
                x += nodes[k].position.x;
                y += nodes[k].position.y;
            }
            const scale = timeScaleAt(x / nodes.length, y / nodes.length);
            for (let k = 0; k < nodes.length; k++) {
                if (scale < 1) slow(nodes[k], scale);
                else setBodyTime(nodes[k], 1);
            }
        }
    },

    // With the hole gone its zone is gone, at once: nothing steps the bodies while gravity is off
    removed(well) {
        if (well.slowsTime) release();
    },

    // Rewind, Retry or Reset Pose moved everything: the next step says who is slowed now
    restored() {
        release();
    },

    drawUnder(well, t) {
        if (!well.slowsTime) return;
        const zone = timeZoneOf(well);
        ctx.save();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
        ctx.setLineDash(DIAL_DASH);
        ctx.lineDashOffset = t * 3; // the dial creeps round
        ctx.beginPath();
        ctx.arc(well.x, well.y, zone, 0, TAU);
        ctx.stroke();
        ctx.setLineDash(NO_DASH);
        if (!lowGraphics()) {
            for (let k = 0; k < RIPPLES; k++) {
                const phase = (t / RIPPLE_SECONDS + k / RIPPLES) % 1;
                // (in from nothing at the edge, out to nothing where it ends)
                ctx.strokeStyle = `rgba(125, 211, 252, ${0.2 * Math.min(1, phase * 8) * (1 - phase)})`;
                ctx.beginPath();
                ctx.arc(well.x, well.y, zone * rippleAt(phase), 0, TAU);
                ctx.stroke();
            }
        }
        ctx.restore();
    },

    // Gravity switched off stops every body where it is: none of them stays slowed
    drawOnce() {
        if (!state.gravityEnabled && slowed.length > 0) release();
    }
};

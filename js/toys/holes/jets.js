// Jets: a hole that is feeding fast fires a beam along its jet angle, which pushes and heats what it hits.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// well.jetAngle (degrees, 0 right and -90 up; the tool's panel sets it) is the hole's axis: the jets fire
// along it, both ways at once. well.fed (px² eaten lately, fading) says how hard the hole is feeding:
// above JET_ON the jets switch on, longer, harder and hotter the more it is fed, and die away as it stops.
// A beam ends at the first fixed thing in its way, which it heats. Loose things in it are pushed along it
// and heated, and it carries on through them (and through trees, as everything does). Close to the core
// nothing is pushed: what is that near is food on its way in, and the food falls in from the sides anyway.
// Kept on the hole (not saved): jet, how hard it fires now (0 to 1); jetA and jetB, how far from the
// hole's middle the beam along the angle and the one against it reach now (px).
import { playHiss, playToneNote } from '../../audio/audio.js';
import { ctx } from '../../core/canvas.js';
import { REALISTIC_GRAVITY_SCALE, REALISTIC_GRAVITY_Y } from '../../core/engine.js';
import { lowGraphics } from '../../core/settings.js';
import { state } from '../../core/state.js';
import { wakeBody } from '../../physics/body-utils.js';
import { addForce, addTorque } from '../../physics/forces.js';
import { heatBodyFrom } from '../../physics/materials.js';
import { TAU } from '../common.js';
import { horizonOf } from './size.js';

const JET_ON = 400; // px² eaten lately (well.fed): above this the jets fire...
const JET_FULL = 4000; // ...and at this they are at full power
const JET_REACH = 500; // px: how long a beam is at full power (at a quarter of it, half as long)
const JET_CLEAR = 24; // px past the core where a beam starts to act
const JET_WIDTH = 20; // px across: what it pushes and heats
const JET_CORE = 6; // px across: what stops it (a wall it only grazes doesn't)
const JET_RISE = 0.25; // a step: how fast a jet comes on, as a share of the way to its new strength
const JET_PUSH = 0.009; // the force on a thing in a beam at full power, right by the hole...
const JET_PUSH_MOST = 10; // ...but on a light thing no more than this many times its weight
const JET_FASTEST = 16; // px a step along the beam: what is already that fast is pushed no faster
// How much of the turning force a thing hit off-centre feels. The feel was set under Matter, at 0.5, whose
// bodies resist turning 4 times as much as real ones do; Box2D's resist as real ones do (decision 1 of
// docs/box2d-port.md), so a quarter of it turns a thing as fast (a box hit 12 px off-centre: 0.037 rad/step
// after 10 steps under Matter, 0.148 under Box2D with the same twist)
const JET_TWIST = 0.125;
const JET_HEAT = 0.08; // heat a step at full power, right by the hole: wood is alight in five steps
const JET_FADES = 0.5; // the push and the heat lost by the far end of a full beam
const JET_SOUND_MS = 180; // between two sounds of a firing jet at least
const JET_RUNS = 620; // px a second the knots of light run out along a beam
const MARK_LENGTH = 34; // px: the dotted line that shows an idle hole's axis
const MAX_SPARKS = 500; // no more landing sparks once this many particles are flying
const SPARK_COLORS = ['#ffffff', '#bae6fd', '#fde047'];
const WORLD_G = REALISTIC_GRAVITY_Y * REALISTIC_GRAVITY_SCALE;

// How long the beams of a jet firing this hard are (px, from where they start to act)
function jetLength(level) {
    return JET_REACH * Math.sqrt(level);
}

function axisOf(well) {
    return ((well.jetAngle === undefined ? -90 : well.jetAngle) * Math.PI) / 180;
}

// ---- What is in a beam --------------------------------------------------------------------------------

// The stretch of a body that lies in the strip `half` to either side of the line from (ox, oy) along
// (ux, uy): from spanNear to spanFar px along the line (behind the start: negative). false when no part
// of the body is in the strip.
let spanNear = 0;
let spanFar = 0;

function span(b, ox, oy, ux, uy, half) {
    let near = Infinity;
    let far = -Infinity;
    const parts = b.parts;
    for (let j = parts.length > 1 ? 1 : 0; j < parts.length; j++) {
        const v = parts[j].vertices;
        const last = v[v.length - 1];
        let ps = (last.x - ox) * ux + (last.y - oy) * uy; // along the line
        let pc = (last.y - oy) * ux - (last.x - ox) * uy; // across it
        for (let k = 0; k < v.length; k++) {
            const qs = (v[k].x - ox) * ux + (v[k].y - oy) * uy;
            const qc = (v[k].y - oy) * ux - (v[k].x - ox) * uy;
            if (!((pc > half && qc > half) || (pc < -half && qc < -half))) {
                // The piece of this edge inside the strip
                let t0 = 0;
                let t1 = 1;
                const dc = qc - pc;
                if (dc !== 0) {
                    const ta = (-half - pc) / dc;
                    const tb = (half - pc) / dc;
                    t0 = Math.max(0, Math.min(ta, tb));
                    t1 = Math.min(1, Math.max(ta, tb));
                }
                if (t0 <= t1) {
                    const s0 = ps + (qs - ps) * t0;
                    const s1 = ps + (qs - ps) * t1;
                    if (s0 < near) near = s0;
                    if (s1 < near) near = s1;
                    if (s0 > far) far = s0;
                    if (s1 > far) far = s1;
                }
            }
            ps = qs;
            pc = qc;
        }
    }
    spanNear = near;
    spanFar = far;
    return far >= near;
}

const inBeam = []; // the loose things in the beam being worked out, and where it reaches each
const inBeamAt = [];
let touched = false; // did a beam hit anything this step (for the sound)

// One beam from the hole along (ux, uy): finds where it ends, pushes and heats what is in it. Returns how
// far from the hole's middle it reaches.
function beam(well, ux, uy, level, bodies) {
    const ox = well.x;
    const oy = well.y;
    const start = horizonOf(well) + JET_CLEAR;
    const reach = start + jetLength(level);
    const half = JET_WIDTH / 2;
    const ex = ox + ux * reach;
    const ey = oy + uy * reach;
    const minX = Math.min(ox, ex) - half;
    const maxX = Math.max(ox, ex) + half;
    const minY = Math.min(oy, ey) - half;
    const maxY = Math.max(oy, ey) + half;
    let stop = reach;
    let wall = null;
    let n = 0;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const bb = b.bounds;
        if (bb.max.x < minX || bb.min.x > maxX || bb.max.y < minY || bb.min.y > maxY || b === well.anchorBody) continue;
        // The middle of its box is further from the beam's line than the box reaches: it can't be in it
        const mx = (bb.min.x + bb.max.x) / 2 - ox;
        const my = (bb.min.y + bb.max.y) / 2 - oy;
        if (Math.abs(my * ux - mx * uy) > half + (bb.max.x - bb.min.x + bb.max.y - bb.min.y) / 2) continue;
        const fixed = b.isStatic && !b.isSensor;
        if (!span(b, ox, oy, ux, uy, fixed ? JET_CORE / 2 : half) || spanFar <= 0) continue;
        if (fixed) {
            const at = Math.max(0, spanNear);
            if (at < stop) {
                stop = at;
                wall = b;
            }
        } else if (spanFar > start && spanNear < reach) {
            inBeam[n] = b;
            inBeamAt[n++] = Math.max(spanNear, start);
        }
    }
    for (let i = 0; i < n; i++) {
        const b = inBeam[i];
        inBeam[i] = null;
        const s = inBeamAt[i];
        if (s >= stop) continue; // behind the wall
        const k = level * (1 - JET_FADES * Math.min(1, (s - start) / JET_REACH));
        // (where the beam meets it: the side facing the hole warms first, material grid stage 5f)
        if (b.customMeta && b.customMeta.material) heatBodyFrom(b, JET_HEAT * k, ox + ux * s, oy + uy * s);
        touched = true;
        if (b.isStatic || b.velocity.x * ux + b.velocity.y * uy > JET_FASTEST) continue;
        const f = Math.min(JET_PUSH, b.mass * WORLD_G * JET_PUSH_MOST) * k;
        wakeBody(b);
        addForce(b, ux * f, uy * f);
        if (!b.circleRadius) {
            // Pushed where the beam meets it: hit off-centre, it turns
            const px = ox + ux * s - b.position.x;
            const py = oy + uy * s - b.position.y;
            addTorque(b, (px * uy - py * ux) * f * JET_TWIST);
        }
    }
    if (wall) {
        touched = true;
        if (wall.customMeta && wall.customMeta.material) {
            heatBodyFrom(wall, JET_HEAT * level * (1 - JET_FADES * Math.min(1, Math.max(0, stop - start) / JET_REACH)), ox + ux * stop, oy + uy * stop);
        }
    }
    return stop;
}

let lastSoundAt = 0;

// A low note that pulses while a jet fires, higher the harder it fires, and a hiss when it hits something
function sound(level) {
    const now = performance.now();
    if (now - lastSoundAt < JET_SOUND_MS) return;
    lastSoundAt = now;
    playToneNote(level > 0.66 ? 'A3' : level > 0.33 ? 'F3' : 'D3', 0.12 + 0.25 * level, '8n');
    if (touched) playHiss();
}

// ---- Drawing ------------------------------------------------------------------------------------------

function line(x0, y0, x1, y1) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
}

// The small mark on the hole that shows one end of its axis: a nozzle at the core's edge and, while the
// jet is idle, a faint dotted line on from it
function drawNozzle(well, ux, uy, level) {
    const r = horizonOf(well) + 4;
    const bx = well.x + ux * r;
    const by = well.y + uy * r;
    ctx.fillStyle = `rgba(186,230,253,${0.55 + 0.45 * Math.min(1, level * 3)})`;
    ctx.beginPath();
    ctx.moveTo(bx - uy * 4.5, by + ux * 4.5);
    ctx.lineTo(bx + ux * 9, by + uy * 9);
    ctx.lineTo(bx + uy * 4.5, by - ux * 4.5);
    ctx.closePath();
    ctx.fill();
    if (level > 0) return;
    ctx.strokeStyle = 'rgba(186,230,253,0.3)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 6]);
    line(bx + ux * 13, by + uy * 13, bx + ux * (13 + MARK_LENGTH), by + uy * (13 + MARK_LENGTH));
    ctx.setLineDash([]);
}

let drawnStep = -1; // the step the last frame showed: sparks fly only while the world moves on

// One beam, from the core's edge to `end` px from the hole's middle
function drawBeam(well, ux, uy, end, level, t, seed) {
    const horizon = horizonOf(well);
    const from = horizon + 1;
    const landed = end < horizon + JET_CLEAR + jetLength(level) - 0.5; // it stopped at something fixed
    const to = Math.max(end, from);
    const x0 = well.x + ux * from;
    const y0 = well.y + uy * from;
    const x1 = well.x + ux * to;
    const y1 = well.y + uy * to;
    const low = lowGraphics();
    const flicker = 0.82 + 0.12 * Math.sin(t * 53 + seed * 2.3) + 0.06 * Math.sin(t * 131 + seed * 5.1);
    const width = JET_WIDTH * (0.5 + 0.5 * level) * flicker;
    const bright = Math.min(1, 0.45 + level); // a weak jet is short and thin, but it is plainly there
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (to - from > 1) {
        ctx.lineCap = landed ? 'butt' : 'round';
        if (low) {
            ctx.globalAlpha = bright * 0.5;
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = width;
            line(x0, y0, x1, y1);
            ctx.globalAlpha = bright;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = Math.max(1.5, width * 0.22);
            line(x0, y0, x1, y1);
        } else {
            // The glow and the core thin out to nothing at the far end, unless the beam lands on something
            const tip = landed ? 0.85 : 0;
            const glow = ctx.createLinearGradient(x0, y0, x1, y1);
            glow.addColorStop(0, 'rgba(129,140,248,0.6)');
            glow.addColorStop(0.6, 'rgba(56,189,248,0.5)');
            glow.addColorStop(1, `rgba(56,189,248,${0.5 * tip})`);
            ctx.strokeStyle = glow;
            ctx.globalAlpha = bright * 0.55;
            ctx.lineWidth = width * 1.8;
            line(x0, y0, x1, y1);
            ctx.globalAlpha = bright;
            ctx.lineWidth = width * 0.75;
            line(x0, y0, x1, y1);
            // Knots of light running out along it
            ctx.setLineDash([14, 34]);
            ctx.lineDashOffset = -((t * JET_RUNS + seed * 20) % 48);
            ctx.globalAlpha = bright * 0.6;
            ctx.lineWidth = width * 0.45;
            line(x0, y0, x1, y1);
            ctx.setLineDash([]);
            const core = ctx.createLinearGradient(x0, y0, x1, y1);
            core.addColorStop(0, 'rgba(255,255,255,1)');
            core.addColorStop(0.7, 'rgba(224,242,254,0.9)');
            core.addColorStop(1, `rgba(224,242,254,${tip})`);
            ctx.strokeStyle = core;
            ctx.globalAlpha = bright;
            ctx.lineWidth = Math.max(1.5, width * 0.22);
            line(x0, y0, x1, y1);
        }
    }
    if (landed) {
        // Where it lands: a hot spot, and sparks thrown back
        const r = (10 + 16 * level) * flicker;
        ctx.globalAlpha = bright;
        if (low) ctx.fillStyle = 'rgba(186,230,253,0.5)';
        else {
            const spotGlow = ctx.createRadialGradient(x1, y1, 0, x1, y1, r);
            spotGlow.addColorStop(0, 'rgba(255,255,255,0.95)');
            spotGlow.addColorStop(0.4, 'rgba(125,211,252,0.55)');
            spotGlow.addColorStop(1, 'rgba(56,189,248,0)');
            ctx.fillStyle = spotGlow;
        }
        ctx.beginPath();
        ctx.arc(x1, y1, low ? r * 0.5 : r, 0, TAU);
        ctx.fill();
        if (state.stepCounter !== drawnStep && state.particles.length < MAX_SPARKS && Math.random() < (low ? 0.25 : 0.9)) {
            for (let i = low ? 1 : 2; i > 0; i--) {
                const back = 1.5 + Math.random() * 4;
                const side = (Math.random() - 0.5) * 7;
                state.particles.push({
                    x: x1, y: y1,
                    vx: -ux * back - uy * side,
                    vy: -uy * back + ux * side,
                    life: 0.8,
                    color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
                    size: 1.5,
                    decay: 0.05,
                    streak: true
                });
            }
        }
    }
    ctx.restore();
}

export const jetsFeature = {
    leaves: { jets: ['jet', 'jetA', 'jetB'] },

    // Before the engine moves things: the jets come on or die away with how hard the hole is feeding,
    // and each beam pushes and heats what is in it
    beforeStep(bodies) {
        const wells = state.attractors;
        let loudest = 0;
        for (let i = 0; i < wells.length; i++) {
            const well = wells[i];
            if (!well.jets || well.shot) continue;
            // (a hole turned into a white hole, or told not to swallow, while it fired: the beam is cut at once)
            const fed = well.mode === 'pull' && well.swallow ? well.fed || 0 : 0;
            const target = fed > JET_ON ? Math.min(1, (fed - JET_ON) / (JET_FULL - JET_ON)) : 0;
            let level = well.jet || 0;
            if (target === 0 && level === 0) continue;
            // Up in a few steps after a big bite; down as the hole's hunger comes back, which is smooth by itself
            level = target > level ? level + (target - level) * JET_RISE : target;
            if (level < 0.004) level = 0;
            well.jet = level;
            if (level === 0) {
                well.jetA = 0;
                well.jetB = 0;
                continue;
            }
            if (loudest === 0) touched = false;
            const a = axisOf(well);
            const ux = Math.cos(a);
            const uy = Math.sin(a);
            well.jetA = beam(well, ux, uy, level, bodies);
            well.jetB = beam(well, -ux, -uy, level, bodies);
            if (level > loudest) loudest = level;
        }
        if (loudest > 0.02) sound(loudest);
    },

    drawOver(well, t) {
        // (only a black hole that swallows ever feeds, so only it shows where it would fire)
        if (!well.jets || well.shot || well.mode !== 'pull' || !well.swallow) return;
        const a = axisOf(well);
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const level = well.jet || 0;
        if (level > 0) {
            drawBeam(well, ux, uy, well.jetA || 0, level, t, 0);
            drawBeam(well, -ux, -uy, well.jetB || 0, level, t, 1);
        }
        ctx.save();
        drawNozzle(well, ux, uy, level);
        drawNozzle(well, -ux, -uy, level);
        ctx.restore();
    },

    drawOnce() {
        drawnStep = state.stepCounter;
    }
};

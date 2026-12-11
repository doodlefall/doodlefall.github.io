// Drawing black and white holes.
//
// A black hole's picture reads the hole. Its disc takes on the colour of what it has been eating, flares
// at a gulp, turns the way the hole swirls matter (faster and brighter the harder it feeds, slow and dim
// when nothing comes) and pants when it starves. A white hole throbs when things are close to it.
// What that needs is kept on the hole as plain numbers, so Rewind and Retry carry it like the rest:
//     tint                   how much of its food's colour the disc has, 0 to 1 (it wears off)
//     tintR, tintG, tintB    that colour
//     flare                  the gulp it has just swallowed, 0 to 1 (over in half a second)
// None of it is saved with a scene and the physics reads none of it.
import { ctx } from '../core/canvas.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { holesDrawOver, holesDrawUnder } from '../toys/holes/core.js';
import { discOf, horizonOf, lookSizeOf, spinOf } from '../toys/holes/size.js';
import { TAU } from '../toys/common.js';

const BASE_SIZE = 38; // px: how big a hole of strength 1 is drawn. Lines are as thick as they were at this size
const LINE = 2; // px: an arc or ripple of a hole that size (it grows with the square root of the size)
const MAX_FRAME = 0.1; // s: a longer wait between two frames (a hidden tab) turns the arcs only this much

// The disc takes the colour of the food
const TINT_AREA = 1500; // px² of one food that colours the disc all the way
const TINT_KEEPS = 0.995; // a step: what is left of the colour (a tenth after 8 seconds, gone after 13)
const TINT_GONE = 0.02; // less colour than this is none
const TINT_SHARE = 0.9; // how far a fully coloured disc goes from its own purple to the food's colour
const TINT_DARKEST = 130; // of 255: food darker than this (coal) is lifted so the disc doesn't vanish

// A gulp makes it flare
const FLARE_AREA = 1200; // px²: a meal this big flares it all the way
const FLARE_KEEPS = 0.92; // a step: what is left of a flare (a tenth after half a second)
const FLARE_GONE = 0.01;
const FLARE_GROWS = 0.14; // how much bigger the glow is at full flare

// How hard it feeds drives the arcs
const FED_HALF = 1500; // px² eaten lately (well.fed) at which the disc is half way from idle to gorging
const TURN_IDLE = 0.5; // how fast the arcs turn with nothing coming, against how fast they always turned
const TURN_GORGING = 2.6; // ...and when it gorges
const ARC_SPAN = 1.3; // radians: how long an arc is at rest
const ARC_DIM = 0.6; // how bright the arcs are with nothing coming, against gorging

// A starving hole: matter in its disc and none of it eaten (toys/wells.js counts well.hungry)
const HUNGRY_FROM = 20; // steps of that before it starts to show
const HUNGRY_FULL = 120; // ...and when it shows all the way
const PANT_RATE = 7; // radians a second: the glow swells and shrinks about once a second
const PANT_DEPTH = 0.06; // ...by this much of its size
const DRAW_IN_RATE = 0.6; // a second: how often a faint ring closes in on the core

// A white hole throbs when things are close
const NEAR_EVERY = 4; // steps between two looks at what is around it
const NEAR_HALF = 2; // this many things right at it give half the throb
const THROB_RATE = 9; // radians a second: three beats in two seconds
const THROB_GROWS = 0.14; // how much bigger the glow is at the top of a beat with a crowd around
const RIPPLE_RATE = 0.8; // a second: how often each of the three ripples sets out (faster with a crowd)

// What drawing keeps for a hole between frames: nothing a rewind needs to put back
//     t: when it was last drawn (s), turn: the clock its arcs turn by (s: it runs faster, slower or
//     backwards with the hole), ripple: how many ripples a white hole has sent, near: how crowded a white
//     hole is (0 to 1), throb: that, eased
const scratch = new WeakMap();

function scratchOf(well) {
    let s = scratch.get(well);
    if (!s) {
        s = { t: 0, turn: 0, ripple: 0, near: 0, throb: 0 };
        scratch.set(well, s);
    }
    return s;
}

// Seconds since this hole was last drawn
function elapsed(s, t) {
    const dt = t - s.t;
    s.t = t;
    return dt > 0 ? Math.min(dt, MAX_FRAME) : 0;
}

const mix = (a, b, k) => a + (b - a) * k;
const paint = (r, g, b, a) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;

// ---- Colours of food ---------------------------------------------------------------------------------

const OWN = [167, 139, 250]; // what a meal without a colour of its own counts as
const parsed = new Map(); // colour as a body has it -> [r, g, b]
const MAX_PARSED = 200;

function fromHsl(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = n => {
        const k = (n + h / 30) % 12;
        return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    return [f(0), f(8), f(4)];
}

function parseColor(text) {
    if (typeof text !== 'string') return null;
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
    if (hex) {
        const h = hex[1].length === 3 ? hex[1].replace(/./g, c => c + c) : hex[1];
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const fn = /^(rgb|hsl)a?\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)%?[\s,]+(-?[\d.]+)%?/i.exec(text.trim());
    if (!fn) return null;
    const v = [Number(fn[2]), Number(fn[3]), Number(fn[4])];
    if (v.some(n => !Number.isFinite(n))) return null;
    if (fn[1].toLowerCase() === 'rgb') return v.map(n => Math.max(0, Math.min(255, n)));
    return fromHsl(((v[0] % 360) + 360) % 360, Math.max(0, Math.min(1, v[1] / 100)), Math.max(0, Math.min(1, v[2] / 100)));
}

function rgbOf(color) {
    let c = parsed.get(color);
    if (!c) {
        c = parseColor(color) || OWN;
        if (parsed.size >= MAX_PARSED) parsed.clear();
        parsed.set(color, c);
    }
    return c;
}

// ---- What the look keeps track of (holes/core.js says which hooks a feature has) ------------------------

// How crowded it is around a white hole, 0 to 1: things count the more the closer they are
function crowdAround(well, bodies) {
    const reach = discOf(well);
    const r2 = reach * reach;
    let sum = 0;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.isStatic) continue;
        const dx = b.position.x - well.x;
        const dy = b.position.y - well.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) sum += 1 - Math.sqrt(d2) / reach;
    }
    return sum / (sum + NEAR_HALF);
}

export const lookFeature = {
    // The disc takes the colour of the meal, by how big the meal is against what coloured it before, and
    // flares. (This runs inside the physics step: nothing random here.)
    ate(meal) {
        const well = meal.well;
        const area = meal.area;
        if (!(area > 0)) return;
        const c = rgbOf(meal.color);
        const had = well.tint > 0 && well.tintR >= 0 ? well.tint * TINT_AREA : 0; // px² its colour stands for
        const k = area / (had + area);
        well.tintR = had > 0 ? mix(well.tintR, c[0], k) : c[0];
        well.tintG = had > 0 ? mix(well.tintG, c[1], k) : c[1];
        well.tintB = had > 0 ? mix(well.tintB, c[2], k) : c[2];
        well.tint = Math.min(1, (had + area) / TINT_AREA);
        const flare = well.flare > 0 ? well.flare : 0;
        well.flare = flare + (1 - flare) * Math.min(1, area / FLARE_AREA);
    },

    // The colour and the flare wear off; every few steps a white hole looks at what is around it
    afterStep(bodies) {
        const wells = state.attractors;
        const look = state.stepCounter % NEAR_EVERY === 0;
        for (let i = 0; i < wells.length; i++) {
            const well = wells[i];
            if (well.tint > 0) well.tint = well.tint > TINT_GONE ? well.tint * TINT_KEEPS : 0;
            if (well.flare > 0) well.flare = well.flare > FLARE_GONE ? well.flare * FLARE_KEEPS : 0;
            if (look && well.mode === 'push') scratchOf(well).near = crowdAround(well, bodies);
        }
    }
};

// ---- Black holes ---------------------------------------------------------------------------------------

// The black core itself
export function drawHoleCore(well) {
    const horizon = horizonOf(well);
    if (!(horizon > 0)) return;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(well.x, well.y, horizon, 0, TAU);
    ctx.fill();
}

// How starved a hole looks, 0 to 1: matter has been circling uneaten for a while, or it is reaching out
function hungerOf(well) {
    const waited = ((well.hungry || 0) - HUNGRY_FROM) / (HUNGRY_FULL - HUNGRY_FROM);
    const reaching = well.grown > 0.5 ? 0.6 + Math.min(0.4, well.grown / 60) : 0;
    return Math.max(0, Math.min(1, Math.max(waited, reaching)));
}

export function drawBlackHole(well, t) {
    const size = lookSizeOf(well);
    const x = well.x;
    const y = well.y;
    if (!(size > 0) || !Number.isFinite(x + y)) return;
    const low = lowGraphics();
    const s = scratchOf(well);
    const dt = elapsed(s, t);
    // While gravity is off nothing feeds it and nothing wears off: it is drawn at rest
    const live = state.gravityEnabled;
    const fed = live && well.fed > 0 ? well.fed : 0;
    const feeding = fed / (fed + FED_HALF); // 0: nothing lately, towards 1: gorging
    const flare = live && well.flare > 0 ? Math.min(1, well.flare) : 0;
    const hunger = live ? hungerOf(well) : 0;
    const energy = Math.min(1, feeding + flare * 0.5);
    const tint = well.tint > 0 && well.tintR >= 0 ? Math.min(1, well.tint) * TINT_SHARE : 0;

    // The glow swells with a gulp, and pants when the hole starves
    const pant = low ? 0 : hunger * PANT_DEPTH * Math.sin(t * PANT_RATE);
    const sz = size * (1 + FLARE_GROWS * flare + pant);

    // Its own purple, turned towards the colour of the food. The glow's rim, its halo, and the two arc colours
    let rimR = 168, rimG = 85, rimB = 247;
    let haloR = 99, haloG = 102, haloB = 241;
    let paleR = 196, paleG = 181, paleB = 253;
    let pinkR = 244, pinkG = 114, pinkB = 182;
    if (tint > 0) {
        const lift = Math.max(0, TINT_DARKEST - Math.max(well.tintR, well.tintG, well.tintB));
        const r = well.tintR + lift;
        const g = well.tintG + lift;
        const b = well.tintB + lift;
        rimR = mix(rimR, r, tint); rimG = mix(rimG, g, tint); rimB = mix(rimB, b, tint);
        haloR = mix(haloR, r, tint * 0.8); haloG = mix(haloG, g, tint * 0.8); haloB = mix(haloB, b, tint * 0.8);
        paleR = mix(paleR, mix(r, 255, 0.45), tint); paleG = mix(paleG, mix(g, 255, 0.45), tint); paleB = mix(paleB, mix(b, 255, 0.45), tint);
        pinkR = mix(pinkR, r, tint); pinkG = mix(pinkG, g, tint); pinkB = mix(pinkB, b, tint);
    }
    const plain = tint === 0 && energy === 0 && hunger === 0; // as most holes are most of the time

    const glow = ctx.createRadialGradient(x, y, sz * 0.2, x, y, sz * 2.4);
    glow.addColorStop(0, 'rgba(0,0,0,1)');
    glow.addColorStop(0.3, 'rgba(10,0,24,0.95)');
    if (plain) {
        glow.addColorStop(0.42, 'rgba(168,85,247,0.5)');
        glow.addColorStop(0.62, 'rgba(99,102,241,0.16)');
        glow.addColorStop(1, 'rgba(99,102,241,0)');
    } else {
        const white = flare * 0.35; // a flare is whiter as well as brighter
        glow.addColorStop(0.42, paint(mix(rimR, 255, white), mix(rimG, 255, white), mix(rimB, 255, white),
            Math.max(0.25, Math.min(0.95, 0.5 + 0.4 * energy - 0.2 * hunger * (1 - energy)))));
        glow.addColorStop(0.62, paint(haloR, haloG, haloB, 0.16 + 0.22 * energy + 0.1 * tint));
        glow.addColorStop(1, paint(haloR, haloG, haloB, 0));
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, sz * 2.4, 0, TAU);
    ctx.fill();

    // The accretion arcs turn the way the hole swirls what it pulls (toys/wells.js: with spin 1, against
    // the clock on screen) and as fast; faster, brighter, longer and thicker the harder it feeds
    s.turn -= dt * spinOf(well) * mix(TURN_IDLE, TURN_GORGING, energy);
    const line = LINE * Math.sqrt(size / BASE_SIZE);
    const span = ARC_SPAN * (1 + energy) * (1 - 0.5 * hunger);
    const shine = Math.min(1.25, ARC_DIM + (1 - ARC_DIM) * 1.6 * energy) * (1 - 0.35 * hunger * (1 - energy));
    const pale = plain ? 'rgba(196,181,253,0.45)' : paint(paleR, paleG, paleB, Math.min(1, 0.75 * shine));
    const pink = plain ? 'rgba(244,114,182,0.36)' : paint(pinkR, pinkG, pinkB, Math.min(1, 0.6 * shine));
    ctx.lineCap = 'round';
    ctx.lineWidth = line * (1 + 0.7 * energy);
    for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = k % 2 ? pink : pale;
        const start = s.turn * (2.4 - k * 0.6) + k * 2.1;
        ctx.beginPath();
        ctx.arc(x, y, sz * (0.9 + k * 0.28), start, start + span);
        ctx.stroke();
    }
    // A gulp: a bright ring flashes around the rim
    if (flare > 0.03 && !low) {
        ctx.lineWidth = line * (1 + 2 * flare);
        ctx.strokeStyle = paint(mix(rimR, 255, 0.55), mix(rimG, 255, 0.55), mix(rimB, 255, 0.55), 0.6 * flare);
        ctx.beginPath();
        ctx.arc(x, y, sz * 1.12, 0, TAU);
        ctx.stroke();
    }
    drawHoleCore(well);
    const horizon = Math.max(0, horizonOf(well));
    // A starving hole reaches out for what is wedged around it (toys/wells.js): a faint ring that far out
    if (well.grown > 0.5) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = `rgba(196,181,253,${Math.min(0.45, well.grown / 20)})`;
        ctx.beginPath();
        ctx.arc(x, y, horizon + well.grown, 0, TAU);
        ctx.stroke();
    }
    // ...and faint rings close in on its core, one after the other, faster the nearer they get
    if (hunger > 0.02 && !low) {
        const from = Math.max(horizon + (well.grown > 0 ? well.grown : 0), sz * 1.6);
        ctx.lineWidth = Math.max(1, line * 0.6);
        for (let k = 0; k < 2; k++) {
            const p = (t * DRAW_IN_RATE + k * 0.5) % 1;
            ctx.strokeStyle = paint(paleR, paleG, paleB, 0.45 * hunger * Math.sin(Math.PI * p));
            ctx.beginPath();
            ctx.arc(x, y, from + (horizon - from) * p * p, 0, TAU);
            ctx.stroke();
        }
    }
}

// ---- White holes ---------------------------------------------------------------------------------------

export function drawWhiteHole(well, t) {
    const size = lookSizeOf(well);
    const x = well.x;
    const y = well.y;
    if (!(size > 0) || !Number.isFinite(x + y)) return;
    const s = scratchOf(well);
    const dt = elapsed(s, t);
    // Things close by (the look feature counts them while the physics runs) make it throb: the glow
    // swells and brightens in a quick beat, and the ripples leave faster and brighter
    const near = state.gravityEnabled && !lowGraphics() ? s.near : 0;
    s.throb += (near - s.throb) * Math.min(1, dt * 5);
    if (s.throb < 0.002 && near === 0) s.throb = 0;
    const throb = s.throb;
    const beat = throb * (0.5 + 0.5 * Math.sin(t * THROB_RATE));
    s.ripple += dt * RIPPLE_RATE * (1 + 1.5 * throb);

    const reach = size * 1.6 * (1 + THROB_GROWS * beat);
    const glow = ctx.createRadialGradient(x, y, size * 0.05, x, y, reach);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.35, beat > 0 ? `rgba(165,243,252,${0.45 + 0.3 * beat})` : 'rgba(165,243,252,0.45)');
    glow.addColorStop(1, 'rgba(165,243,252,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, reach, 0, TAU);
    ctx.fill();
    // Outward ripples
    ctx.lineWidth = LINE * Math.sqrt(size / BASE_SIZE);
    for (let k = 0; k < 3; k++) {
        const phase = (s.ripple + k / 3) % 1;
        ctx.strokeStyle = `rgba(165,243,252,${Math.min(1, (1 - phase) * (0.5 + 0.35 * throb))})`;
        ctx.beginPath();
        ctx.arc(x, y, size * (0.5 + phase * 2), 0, TAU);
        ctx.stroke();
    }
}

// Under the bodies: each hole, then what its behaviours draw there
export function drawHolesUnder() {
    const wells = state.attractors;
    if (wells.length === 0) return;
    const t = performance.now() / 1000;
    for (let i = 0; i < wells.length; i++) {
        const well = wells[i];
        // (a shot from the hole gun is drawn by the gun: toys/holes/gun.js)
        if (!well.shot) {
            ctx.save();
            if (well.mode === 'pull') drawBlackHole(well, t);
            else drawWhiteHole(well, t);
            ctx.restore();
        }
        holesDrawUnder(well, t);
    }
}

// Over the bodies: what the holes' behaviours draw there
export function drawHolesOver() {
    holesDrawOver(performance.now() / 1000);
}

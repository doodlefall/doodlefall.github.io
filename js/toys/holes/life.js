// A hole's life: it grows as it eats, shrinks and evaporates when it starves, and reacts to its food.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// What this keeps on a hole: all numbers, left out or 0 on a hole that has none of it.
//     mass      grows: px² eaten that still count toward its size (they drain away when it starves)
//     boost     grows: the strength it has gained (size.js adds it). It follows what its mass is worth
//               (boostOf): up no faster than GROWS, so a big meal swells it over a few seconds, down at once
//     unfed     grows, evaporates: how hungry it is, in steps, up to STARVED; a meal takes some off
//     wane      evaporates: the strength it has lost starving (size.js takes it off)
//     heat      reacts: 0 to 1, from lava and hot or burning food; it warms what is in its disc
//     chill     reacts: 0 to 1, from ice; its pull is weaker (size.js)
//     gas       reacts: px² of TNT it has swallowed that hasn't come back up yet
//     burpIn    reacts: steps until it does
//     winded    reacts: steps left of catching its breath after a burp; its pull is much weaker (size.js)
import { playBoom, playFxNote, playHiss } from '../../audio/audio.js';
import { ctx } from '../../core/canvas.js';
import { Body } from '../../core/engine.js';
import { lowGraphics } from '../../core/settings.js';
import { state } from '../../core/state.js';
import { wakeBody } from '../../physics/body-utils.js';
import { MAX_SPARKS } from '../../physics/collisions.js';
import { rng } from '../../physics/fracture.js';
import { heatBodyFrom } from '../../physics/materials.js';
import { blast } from '../bomb.js';
import { TAU } from '../common.js';
import { kindOf } from '../../matter/registry.js';
import { removeWell } from './core.js';
import { discOf, horizonOf, lookSizeOf, placedSizeOf } from './size.js';

// ---- Growing ------------------------------------------------------------------------------------------
const BOOST_MAX = 3; // strength: the most a hole gains by eating
const MASS_TO_GROW = 133000; // px²: eating this much takes it 63% of the way there, and each next bite adds
// less (fifteen 60x60 crates give +1: a strength-1 hole doubles)
const MASS_MAX = 600000; // px²: what it eats beyond this no longer counts
const GROWS = 0.25 / 60; // strength gained per step at the most: however much it eats, doubling a strength-1
// hole takes 4 s and the full +3 takes 12, so it can't swallow a scene in one gulp
const DRAIN_AFTER = 120; // steps of hunger before it starts to shrink: 2 s
const DRAIN_SHARE = 1 / 500; // the share of its mass it loses per step while it shrinks...
const DRAIN_LEAST = 24; // ...and px² at the least: a hole that doubled is back to its placed size in about 20 s
const FOOD_FILLS = 0.5; // steps of hunger a px² of food takes off: a 27x27 bite, and it isn't hungry at all

// ---- Evaporating --------------------------------------------------------------------------------------
const STARVED = 360; // steps of hunger before it starts to wane: 6 s
const WANE = 0.9 / (14 * 60); // strength lost per step: a strength-1 hole is gone 14 s after it starts to wane
const GONE_AT = 0.1; // the strength left at which it goes out
const FOOD_MENDS = 1 / 6000; // strength a px² of food gives back to a waning hole
const WARN_STEPS = 240; // it flickers for its last 4 s
const FLASH_REACH = 250; // px: how far the shove is felt when it goes out
const FLASH_SHOVE = 5; // px a step, on something light right at the core
const FLASH_RING = 180; // px: how wide the ring of its flash spreads

// ---- Reacting to food ---------------------------------------------------------------------------------
const BURP_DELAY = 12; // steps from the first TNT swallowed to the burp: what follows it down goes into the same one
const BURP_LEAST = 100; // px² of TNT: less than this only makes it hiccup
const BURP_REACH = 120; // px: how far the blast of a burp reaches, plus BURP_REACH_GROWS for each px of the TNT's size
const BURP_REACH_GROWS = 2;
const BURP_POWER = 0.4; // of a bomb's blast, plus the TNT's size over BURP_POWER_SIZE, up to BURP_POWER_MORE more
const BURP_POWER_SIZE = 40; // px (the size of TNT is the side of a square of it)
const BURP_POWER_MORE = 1.2;
const BURP_HEAT = 0.5; // how much the blast warms what is right at the core
const WINDED_STEPS = 90; // it catches its breath for 1.5 s
const HEAT_FADES = 1 / 480; // heat lost per step: 8 s from glowing hot to cold
const CHILL_FADES = 1 / 300; // chill lost per step: 5 s
const LAVA_HEATS = 1 / 1100; // heat per px² of lava: twenty drops and it is as hot as it gets
const HOT_HEATS = 1 / 3000; // heat per px² of food at heat 1 (burning wood: half a 60x60 crate does it)
const HOT_ENOUGH = 0.3; // food cooler than this doesn't warm it
const COAL_STOKES = 1 / 4000; // heat per px² of cold coal thrown into a hole that is already hot
const WATER_COOLS = 1 / 1100; // heat a px² of water takes away: drop for drop what lava gave
const SAND_SMOTHERS = 1 / 1600; // heat a px² of sand takes away
const ICE_COOLS = 1 / 1500; // heat a px² of ice takes away
const ICE_CHILLS = 1 / 3000; // chill per px² of ice, once no heat is left: a 55x55 block chills it through
const WARMTH = 0.008; // heat per step a body right at the core of a glowing hot hole takes; none at the disc's edge

const HOT_COLORS = ['#fb923c', '#fde047', '#f97316'];
const FROST_COLORS = ['#e0f2fe', '#bae6fd', '#ffffff'];
const FLASH_COLORS = ['#ffffff', '#c4b5fd', '#a5f3fc'];
const STEAM = 'rgba(241, 245, 249, 0.75)';
const DUST = 'rgba(214, 190, 138, 0.7)';

const hasLife = well => well.grows || well.evaporates || well.reacts;

// The strength a hole gains from the px² it has eaten
export function boostOf(mass) {
    return mass > 0 ? BOOST_MAX * (1 - Math.exp(-Math.min(mass, MASS_MAX) / MASS_TO_GROW)) : 0;
}

// Steps until a waning hole goes out, at the rate it wanes
function stepsLeft(well) {
    return (well.strength + (well.boost || 0) - (well.wane || 0) - GONE_AT) / WANE;
}

// ---- What the player sees and hears of it -------------------------------------------------------------
// Sparks, puffs and sounds are rationed by the step count, not the clock, and come from a repeatable
// generator: a scene with one of these holes plays the same every time.
const lastCue = {}; // kind of cue -> the step it last went off

function cueDue(kind, gap) {
    const now = state.stepCounter;
    const last = lastCue[kind];
    if (last !== undefined && now >= last && now - last < gap) return false;
    lastCue[kind] = now;
    return true;
}

const randFor = well => rng(state.stepCounter * 0.37 + well.x * 1.3 + well.y);

// Sparks flying off the rim of the core
function sparks(well, count, colors, speed) {
    if (lowGraphics()) count = Math.ceil(count / 3);
    const rand = randFor(well);
    const r = horizonOf(well);
    for (let i = 0; i < count && state.particles.length < MAX_SPARKS; i++) {
        const a = rand() * TAU;
        const v = 1 + rand() * speed;
        state.particles.push({
            x: well.x + Math.cos(a) * r,
            y: well.y + Math.sin(a) * r,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v,
            life: 1,
            color: colors[Math.floor(rand() * colors.length)]
        });
    }
}

// A puff of steam or dust rising off the core
function puff(well, count, color) {
    if (lowGraphics()) count = Math.ceil(count / 3);
    const rand = randFor(well);
    const r = horizonOf(well);
    for (let i = 0; i < count && state.particles.length < MAX_SPARKS; i++) {
        state.particles.push({
            x: well.x + (rand() - 0.5) * 2 * r,
            y: well.y - rand() * r,
            vx: (rand() - 0.5) * 1.4,
            vy: -0.6 - rand() * 1.2,
            life: 1,
            color,
            size: 3.5,
            grow: true,
            decay: 0.02
        });
    }
}

// ---- Its food acts on it ------------------------------------------------------------------------------

// Something hot went down: a chilled hole thaws first, then it heats up
function warm(well, amount) {
    const chill = well.chill || 0;
    if (chill > 0) {
        well.chill = Math.max(0, chill - amount);
        amount -= chill;
        if (cueDue('steam', 8)) {
            puff(well, 4, STEAM);
            playHiss();
        }
        if (amount <= 0) return;
    }
    const was = well.heat || 0;
    well.heat = Math.min(1, was + amount);
    if (cueDue('hot', 6)) {
        sparks(well, 4, HOT_COLORS, 3);
        if (was < 0.05) playFxNote('D3', 0.3, 80); // it lights up
        else playHiss();
    }
}

// Something cold or wet went down: it takes `amount` of the hole's heat with it, in a puff. Returns the
// share of the amount that was left over once the heat was gone (1 for a hole that wasn't hot).
function cool(well, amount, color) {
    const heat = well.heat || 0;
    if (heat <= 0) return 1;
    well.heat = Math.max(0, heat - amount);
    if (cueDue('steam', 8)) {
        puff(well, 5, color);
        playHiss();
    }
    return amount > heat ? 1 - heat / amount : 0;
}

function react(well, meal) {
    const area = meal.area;
    const feeds = kindOf(meal.material).holeMeal; // (js/matter/solids.js and drops.js)
    if (feeds === 'burps') { // (TNT)
        // It comes back up in a moment, with whatever TNT follows it down meanwhile (afterStep)
        well.gas = (well.gas || 0) + area;
        if (!(well.burpIn > 0)) well.burpIn = BURP_DELAY;
    } else if (meal.fluid) {
        if (feeds === 'heats') warm(well, area * LAVA_HEATS); // (lava)
        else if (feeds === 'cools') cool(well, area * WATER_COOLS, STEAM); // (water)
        else if (feeds === 'smothers') cool(well, area * SAND_SMOTHERS, DUST); // (sand)
    } else if (feeds === 'chills') { // (ice)
        const left = cool(well, area * ICE_COOLS, STEAM);
        if (left > 0) {
            well.chill = Math.min(1, (well.chill || 0) + area * left * ICE_CHILLS);
            if (cueDue('frost', 10)) {
                sparks(well, 5, FROST_COLORS, 2.5);
                playFxNote('E6', 0.3, 80);
            }
        }
    } else {
        // Anything hot or burning (the squeeze near the core heats what lingers there, toys/wells.js)
        const meta = meal.body.customMeta || {};
        const hot = meta.burning ? Math.max(1, meta.heat || 0) : meta.heat || 0;
        if (hot >= HOT_ENOUGH) warm(well, area * hot * HOT_HEATS);
        else if (feeds === 'stokes' && well.heat > 0) warm(well, area * COAL_STOKES); // fuel on the fire
    }
}

// The TNT it swallowed comes back up: a blast out from the core, by how much TNT it was, and the hole is
// winded. A crumb of TNT only makes it hiccup.
function burp(well) {
    const gas = well.gas || 0;
    well.gas = 0;
    if (gas < BURP_LEAST) {
        if (gas > 0 && cueDue('hiccup', 10)) {
            sparks(well, 5, HOT_COLORS, 2.5);
            playFxNote('G2', 0.35, 80);
        }
        return;
    }
    const size = Math.sqrt(gas);
    blast(
        { x: well.x, y: well.y },
        BURP_REACH + size * BURP_REACH_GROWS,
        BURP_POWER + Math.min(BURP_POWER_MORE, size / BURP_POWER_SIZE),
        { heat: BURP_HEAT }
    );
    well.winded = WINDED_STEPS;
}

// A hot hole warms what is in its disc, more the closer it is: wood there catches fire, ice melts
function warmDisc(well, heat, bodies) {
    const disc = discOf(well);
    const disc2 = disc * disc;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const meta = b.customMeta;
        if (b.isStatic || !meta || !meta.material || meta.consumed || b === well.anchorBody) continue;
        const dx = b.position.x - well.x;
        const dy = b.position.y - well.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= disc2) continue;
        heatBodyFrom(b, WARMTH * heat * (1 - Math.sqrt(d2) / disc), well.x, well.y); // (on its side facing the hole)
    }
}

// A step in the life of a hole that reacts: burps come up, heat and chill fade
function simmer(well, bodies) {
    if (well.burpIn > 0 && --well.burpIn <= 0) burp(well);
    else if (well.winded > 0) well.winded--;
    if (well.chill > 0) well.chill = well.chill > CHILL_FADES ? well.chill - CHILL_FADES : 0;
    const heat = well.heat || 0;
    if (heat > 0) {
        warmDisc(well, heat, bodies);
        well.heat = heat > HEAT_FADES ? heat - HEAT_FADES : 0;
    }
}

// ---- Starving -----------------------------------------------------------------------------------------

// Where holes have just gone out: { x, y, life }, life from 1 down to 0 as the flash plays (drawFlashes).
// Only for show, so it is kept here and not on a hole (which is gone).
const flashes = [];
const FLASH_FADES = 0.04; // of its life per frame: the flash lasts under half a second

// It goes out: a flash, a ring, and a gentle shove on what is around it (no heat, nothing breaks)
function evaporate(well, bodies) {
    removeWell(well, 'evaporated');
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.isStatic || (b.customMeta && b.customMeta.consumed)) continue;
        const dx = b.position.x - well.x;
        const dy = b.position.y - well.y;
        const d = Math.hypot(dx, dy);
        if (d > FLASH_REACH) continue;
        // Heavy things budge less than light ones, as in a blast
        const kick = (FLASH_SHOVE * (1 - d / FLASH_REACH)) / Math.pow(Math.max(0.5, b.mass), 0.25);
        const nx = d > 0.001 ? dx / d : 0;
        const ny = d > 0.001 ? dy / d : -1;
        wakeBody(b);
        Body.setVelocity(b, { x: b.velocity.x + nx * kick, y: b.velocity.y + ny * kick });
    }
    flashes.push({ x: well.x, y: well.y, life: 1 });
    state.shake = Math.max(state.shake, 5);
    sparks(well, 30, FLASH_COLORS, 5);
    playBoom(0.3);
}

// A step of hunger. Growth drains away first; then, for a hole that evaporates, its own strength.
// Returns true when the hole went out.
function starve(well, bodies) {
    const unfed = Math.min(STARVED, (well.unfed || 0) + 1);
    well.unfed = unfed;
    if (well.grows && well.mass > 0) {
        if (unfed >= DRAIN_AFTER) {
            const mass = well.mass - Math.max(well.mass * DRAIN_SHARE, DRAIN_LEAST);
            well.mass = mass > 0 ? mass : 0;
        }
        // Its size follows its mass: up at a steady pace, down at once
        const worth = boostOf(well.mass);
        const boost = well.boost || 0;
        well.boost = worth > boost + GROWS ? boost + GROWS : worth;
        return false;
    }
    // (a shot from the hole gun has a life of its own: toys/holes/gun.js)
    if (!well.evaporates || unfed < STARVED || well.life > 0) return false;
    well.wane = (well.wane || 0) + WANE;
    if (stepsLeft(well) > 0) return false;
    evaporate(well, bodies);
    return true;
}

// ---- Drawing ------------------------------------------------------------------------------------------

// A dark veil over the hole's glow, thinning out at its edge
function veil(well, alpha) {
    const r = lookSizeOf(well) * 2.4;
    const g = ctx.createRadialGradient(well.x, well.y, r * 0.55, well.x, well.y, r);
    g.addColorStop(0, `rgba(3,3,5,${alpha})`);
    g.addColorStop(1, 'rgba(3,3,5,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(well.x, well.y, r, 0, TAU);
    ctx.fill();
}

const DASHED = [3, 7];
const SOLID = [];

// A hole that has grown: a dashed ring where its glow was when it was placed, and rings spreading from
// it while it feeds
function drawGrowth(well, t) {
    const size = lookSizeOf(well);
    ctx.lineWidth = 1.5;
    ctx.setLineDash(DASHED);
    ctx.strokeStyle = 'rgba(196,181,253,0.4)';
    ctx.beginPath();
    ctx.arc(well.x, well.y, placedSizeOf(well) * 1.15, 0, TAU);
    ctx.stroke();
    ctx.setLineDash(SOLID);
    const feeding = Math.min(1, (well.fed || 0) / 1500);
    if (feeding < 0.05 || lowGraphics()) return;
    for (let k = 0; k < 2; k++) {
        const phase = (t * 1.2 + k / 2) % 1;
        ctx.strokeStyle = `rgba(216,180,254,${feeding * (1 - phase) * 0.55})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(well.x, well.y, size * (1.15 + phase * 0.7), 0, TAU);
        ctx.stroke();
    }
}

// A hot hole: its disc glows orange, yellow at the core
function drawHeat(well, t) {
    const heat = Math.min(1, well.heat);
    const disc = discOf(well);
    const flicker = lowGraphics() ? 1 : 0.88 + 0.12 * Math.sin(t * 7 + well.x);
    const g = ctx.createRadialGradient(well.x, well.y, horizonOf(well), well.x, well.y, disc);
    g.addColorStop(0, 'rgba(255,214,102,0)');
    g.addColorStop(0.02, `rgba(255,214,102,${0.95 * heat * flicker})`);
    g.addColorStop(0.14, `rgba(251,146,60,${0.6 * heat * flicker})`);
    g.addColorStop(0.45, `rgba(234,88,12,${0.26 * heat})`);
    g.addColorStop(1, 'rgba(194,65,12,0)');
    ctx.globalCompositeOperation = 'lighter'; // it glows: the light adds to what is there
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(well.x, well.y, disc, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
}

// A chilled hole: a pale blue haze, and frost growing out from its rim
function drawChill(well) {
    const chill = Math.min(1, well.chill);
    const size = lookSizeOf(well);
    const g = ctx.createRadialGradient(well.x, well.y, horizonOf(well), well.x, well.y, size * 2.2);
    g.addColorStop(0, 'rgba(224,242,254,0)');
    g.addColorStop(0.05, `rgba(224,242,254,${0.6 * chill})`);
    g.addColorStop(0.45, `rgba(125,211,252,${0.3 * chill})`);
    g.addColorStop(1, 'rgba(125,211,252,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(well.x, well.y, size * 2.2, 0, TAU);
    ctx.fill();
    if (lowGraphics()) return;
    // Twelve needles of frost, every third one longer, each with a pair of barbs
    ctx.strokeStyle = `rgba(240,249,255,${0.35 + 0.55 * chill})`;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const from = horizonOf(well) + 2;
    for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU + 0.26;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const to = from + size * chill * (k % 3 === 0 ? 1.1 : 0.65);
        ctx.moveTo(well.x + cos * from, well.y + sin * from);
        ctx.lineTo(well.x + cos * to, well.y + sin * to);
        const mid = from + (to - from) * 0.6;
        const barb = (to - from) * 0.28;
        for (let side = -1; side <= 1; side += 2) {
            const b = a + side * 0.7;
            ctx.moveTo(well.x + cos * mid, well.y + sin * mid);
            ctx.lineTo(well.x + cos * mid + Math.cos(b) * barb, well.y + sin * mid + Math.sin(b) * barb);
        }
    }
    ctx.stroke();
}

// A waning hole glows paler the less is left of it, and in its last seconds it flickers, faster and faster
function drawWaning(well, t) {
    const gone = Math.min(1, well.wane / well.strength);
    ctx.strokeStyle = `rgba(224,231,255,${0.25 + 0.6 * gone})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(well.x, well.y, horizonOf(well) + 1.5, 0, TAU);
    ctx.stroke();
    const left = stepsLeft(well);
    if (left >= WARN_STEPS) return;
    const urgent = 1 - Math.max(0, left) / WARN_STEPS;
    if (Math.sin(t * (14 + 26 * urgent)) + 0.5 * Math.sin(t * 5.3 + well.x) > 0) {
        const size = lookSizeOf(well) * 2.4;
        const g = ctx.createRadialGradient(well.x, well.y, horizonOf(well), well.x, well.y, size);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.06, `rgba(255,255,255,${0.55 + 0.4 * urgent})`);
        g.addColorStop(0.5, `rgba(196,181,253,${0.3 + 0.3 * urgent})`);
        g.addColorStop(1, 'rgba(196,181,253,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(well.x, well.y, size, 0, TAU);
        ctx.fill();
    } else {
        veil(well, 0.75);
    }
}

// The flash of a hole going out: a white burst that fades at once, and a pale ring spreading from it
function drawFlashes() {
    let keep = 0;
    ctx.save();
    for (let i = 0; i < flashes.length; i++) {
        const f = flashes[i];
        f.life -= FLASH_FADES;
        if (f.life <= 0) continue;
        flashes[keep++] = f;
        const r = FLASH_RING * (1 - f.life * f.life);
        if (f.life > 0.7) {
            const burst = (f.life - 0.7) / 0.3;
            const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 70);
            g.addColorStop(0, `rgba(255,255,255,${burst})`);
            g.addColorStop(0.4, `rgba(224,231,255,${burst * 0.6})`);
            g.addColorStop(1, 'rgba(196,181,253,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(f.x, f.y, 70, 0, TAU);
            ctx.fill();
        }
        ctx.strokeStyle = `rgba(221,214,254,${f.life * 0.85})`;
        ctx.lineWidth = 2 + 5 * f.life;
        ctx.beginPath();
        ctx.arc(f.x, f.y, r, 0, TAU);
        ctx.stroke();
    }
    ctx.restore();
    flashes.length = keep;
}

// ---- The feature --------------------------------------------------------------------------------------

// A growing hole that is given a mass but no size yet (a level may place one that has eaten already) is
// as big as that mass makes it
function syncBoost(well) {
    if (well.grows && well.mass > 0 && well.boost === undefined) well.boost = boostOf(well.mass);
}

const SAVED = ['mass', 'boost', 'unfed', 'wane', 'heat', 'chill'];

export const lifeFeature = {
    saved: SAVED,
    leaves: {
        grows: ['mass', 'boost'],
        evaporates: ['wane'],
        reacts: ['heat', 'chill', 'gas', 'burpIn', 'winded']
    },

    added(well) {
        // What a loaded scene gives a hole is kept only if it makes sense: numbers above zero, within
        // their bounds (a save can be written by hand). A hole with none of it is left exactly as it is.
        for (let i = 0; i < SAVED.length; i++) {
            const k = SAVED[i];
            if (well[k] !== undefined && !(typeof well[k] === 'number' && well[k] > 0)) delete well[k];
        }
        if (well.mass > MASS_MAX) well.mass = MASS_MAX;
        if (well.unfed > STARVED) well.unfed = STARVED;
        if (well.heat > 1) well.heat = 1;
        if (well.chill > 1) well.chill = 1;
        if (well.grows && well.boost > BOOST_MAX) well.boost = BOOST_MAX;
        syncBoost(well);
    },

    ate(meal) {
        const well = meal.well;
        if (!hasLife(well)) return;
        const area = meal.area;
        if (well.grows || well.evaporates) {
            // A meal buys it time, by its size
            well.unfed = Math.max(0, (well.unfed || 0) - area * FOOD_FILLS);
            if (well.wane > 0) well.wane = Math.max(0, well.wane - area * FOOD_MENDS);
        }
        if (well.grows) well.mass = Math.min(MASS_MAX, (well.mass || 0) + area); // (its size follows: starve)
        if (well.reacts) react(well, meal);
    },

    afterStep(bodies) {
        const wells = state.attractors;
        for (let i = wells.length - 1; i >= 0; i--) {
            const well = wells[i];
            if (!hasLife(well)) continue;
            if ((well.grows || well.evaporates) && starve(well, bodies)) continue; // it went out
            if (well.reacts) simmer(well, bodies);
        }
    },

    restored() {
        Object.keys(lastCue).forEach(kind => { delete lastCue[kind]; });
        flashes.length = 0;
        state.attractors.forEach(syncBoost);
    },

    drawUnder(well, t) {
        if (!hasLife(well)) return;
        ctx.save();
        if (well.winded > 0) veil(well, 0.6 * Math.min(1, well.winded / 30));
        if (well.boost > 0.05) drawGrowth(well, t);
        if (well.heat > 0.01) drawHeat(well, t);
        if (well.chill > 0.01) drawChill(well);
        if (well.wane > 0) drawWaning(well, t);
        ctx.restore();
    },

    drawOnce() {
        if (flashes.length > 0) drawFlashes();
    }
};

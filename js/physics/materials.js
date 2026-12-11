// Materials: what a body is made of, and how materials react to heat, water, lava, impacts and blasts.
//
// Every body with a material has a heat (0 to about 1.4, kept in customMeta while the game runs). Lava and
// fire are heat sources; heat flows between bodies that touch, a big body taking longer to warm than a
// small one; past a material's threshold wood and rubber catch fire, coal starts to glow, TNT lights its
// fuse, ice melts and balloons pop. Water puts fires out, a big fire taking more of it, cools things, soaks
// wood and TNT so they won't light until they dry, and turns lava into stone: a loose pebble from a splash,
// a crust that stays in place on a still pool. Sand smothers a fire. Glass and ice shatter when hit hard
// enough, by the energy of the hit, and TNT explodes.
import { playFxNote, playHiss } from '../audio/audio.js';
import { Bodies, Body, Composite, REALISTIC_DENSITY, engine, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { burstSparks, consumeBodies } from '../toys/common.js';
import { powerOf } from '../toys/holes/size.js';
import { recordPoseSnapshot, wakeBody } from './body-utils.js';
import { fractureBody } from './fracture.js';
import { gapWithin } from './overlap.js';

// density, friction and restitution set how a material moves; the rest how it reacts:
//   conduct: how fast heat passes through it          ignite: heat at which it catches fire
//   burnSteps: how long it burns (scaled by size)      burnHeat: how hot its fire is
//   acid: how fast acid eats it (0: not at all)        melts: heat above which ice melts
//   brittle: impact energy that shatters a piece 12 px thick (thicker pieces take more)
//   explodeImpact: impact energy that sets off a 36 px block of TNT (a bigger block takes more)
//   fuse: TNT's fuse, in physics steps
//   soaks: water wets it, and wet it won't light       lift: balloons rise
//   pops: heat that pops a balloon
//   tidal: how far out a black hole tears it apart: closer than tidal x sqrt(size x strength) px (toys/wells.js)
// Impact energy is 1/2 x mass x speed², with the speed along the contact (materialImpact): the golden ball
// (mass 1.5) at 7 px a step carries 37, a 40x40 metal block (mass 10) the same at 2.7 px a step.
export const MATERIALS = {
    wood: {
        tidal: 9,
        hint: "Light, floats. Lava, fire or red-hot metal light it; wet, it won't burn.",
        label: 'Wood', emoji: '🪵', color: '#b45309', density: 0.4, friction: 0.6, restitution: 0.2,
        conduct: 0.04, ignite: 0.35, burnSteps: 360, burnHeat: 1, acid: 1, soaks: true
    },
    metal: {
        tidal: 3.5,
        hint: 'Heavy, sinks. Carries heat and glows; never burns.',
        label: 'Metal', emoji: '🔩', color: '#94a3b8', density: 3, friction: 0.3, restitution: 0.1,
        conduct: 0.5, acid: 0.3
    },
    coal: {
        tidal: 13,
        hint: 'Hard to light, then burns long and very hot.',
        label: 'Coal', emoji: '⚫', color: '#292524', density: 1.3, friction: 0.7, restitution: 0.05,
        conduct: 0.05, ignite: 0.6, burnSteps: 1500, burnHeat: 1.4, acid: 1, warmAfterWater: 0.45
    },
    ice: {
        tidal: 15,
        hint: 'Slippery and floats. Melts near heat into water; a hard hit cracks it.',
        label: 'Ice', emoji: '🧊', color: '#a5f3fc', density: 0.45, friction: 0.02, frictionStatic: 0.02,
        restitution: 0.05, conduct: 0.3, melts: 0.3, acid: 1, brittle: 15
    },
    glass: {
        tidal: 20,
        hint: "Shatters when something heavy or fast hits it. Acid can't eat it.",
        label: 'Glass', emoji: '🔷', color: '#bae6fd', density: 1.2, friction: 0.2, restitution: 0.15,
        conduct: 0.1, brittle: 37, acid: 0
    },
    rubber: {
        tidal: 4.5,
        hint: 'Very bouncy and grippy. Burns fast with black smoke.',
        label: 'Rubber', emoji: '🟣', color: '#db2777', density: 0.9, friction: 1, frictionStatic: 1.2,
        restitution: 0.92, conduct: 0.03, ignite: 0.6, burnSteps: 240, burnHeat: 1, acid: 1, smoke: '#18181b'
    },
    stone: {
        tidal: 11,
        hint: 'Heavy and tough: acid and lava barely touch it.',
        label: 'Stone', emoji: '🪨', color: '#78716c', density: 2.4, friction: 0.8, restitution: 0.05,
        conduct: 0.15, acid: 0
    },
    tnt: {
        tidal: 9,
        hint: 'Heat lights the fuse, a hard knock sets it off. Water puts the fuse out.',
        label: 'TNT', emoji: '🧨', color: '#dc2626', density: 0.7, friction: 0.6, restitution: 0.1,
        conduct: 0.04, ignite: 0.3, fuse: 72, explodeImpact: 75, acid: 1, soaks: true
    },
    balloon: {
        tidal: 0,
        hint: 'Floats up and lifts what it is tied to. Pops easily.',
        label: 'Balloon', emoji: '🎈', color: '#f472b6', density: 0.12, friction: 0.3, restitution: 0.6,
        frictionAir: 0.03, conduct: 0.03, lift: 0.7, pops: 0.2, acid: 1
    }
};
export const MATERIAL_NAMES = Object.keys(MATERIALS);
// The tools whose drawings take the chosen material
export const MATERIAL_TOOLS = ['freehand', 'shape', 'spray', 'wall'];

const BALLOON_COLORS = ['#f472b6', '#60a5fa', '#facc15', '#4ade80', '#c084fc', '#fb923c'];
const TICK = 2; // the materials step runs every second physics step; the rates below are per tick
const COOLING = 0.99; // heat kept per tick by things that aren't burning
const FLAME_REACH = 24; // fire warms what sits this far above it
const LINK_GAP = 6; // fixed bodies this close pass heat as if they touched (drawn ends rarely meet exactly)
const RADIANT_REACH = 20; // lava, fire and hot things warm what is this close, more the closer it is
const RADIANT_EVERY = 3; // ticks between radiant passes
const RADIANT = 0.012; // heat per tick a body takes from one source right next to it, at heat 1
const CHAIN_FUSE = 9; // a blast sets off TNT nearby after this many steps (rows go off one by one)
const PANE = 12; // px: brittle is the energy that breaks a piece this thick
const TNT_BLOCK = 36 * 36; // px²: explodeImpact is the energy that sets off a block of TNT this big
const WATER_PER_AREA = 40; // melting ice leaves a water drop per this many px² of ice
const WET_BLOCKS = 0.15; // wetter than this (0 dry, 1 soaked), wood and TNT won't light
const DRYING = 0.0015; // wetness lost per tick in the air: soaked wood is dry again in about 20 seconds
const DRYING_HEAT = 0.015; // and per tick for each unit of heat: heat dries things, and drying cools them
const FIRE_DRIES = 0.01; // wetness a fire boils off the thing it burns, per tick
const LAVA_COOLS = 1 / 300; // per tick: a drop of lava on its own hardens into stone in about 10 seconds
const LAVA_KEEPS = 2; // touching this many other drops (a pool, a stream), lava stays molten

export function materialOf(body) {
    const m = body && body.customMeta && body.customMeta.material;
    return m ? MATERIALS[m] || null : null;
}

// How much heat a body holds next to a 40x40 block: at least 1, and no more than 6, so that the biggest
// things (a stretch of ground) still warm up
function thermalMass(b) {
    return Math.max(1, Math.min(6, b.area / 1600));
}

// How thick a body is, about: a stroke's own thickness, otherwise its area over its longest span (a
// 200x12 pane: 12, a 40x40 block: 28)
const thicknesses = new WeakMap(); // a body keeps its shape, so this is worked out once

function thicknessOf(b) {
    const meta = b.customMeta;
    if (meta.isStroke && meta.thickness) return meta.thickness;
    if (b.circleRadius) return b.circleRadius * 1.6;
    let thick = thicknesses.get(b);
    if (thick === undefined) {
        // The longest span is a diagonal of the box around it, near enough (measured unturned)
        const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
        const cos = Math.cos(-b.angle);
        const sin = Math.sin(-b.angle);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const part of parts) {
            for (const v of part.vertices) {
                const x = (v.x - b.position.x) * cos - (v.y - b.position.y) * sin;
                const y = (v.x - b.position.x) * sin + (v.y - b.position.y) * cos;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
        const span = Math.hypot(maxX - minX, maxY - minY);
        thick = span > 0 ? b.area / span : PANE;
        thicknesses.set(b, thick);
    }
    return thick;
}

// The impact energy that shatters this body: a thick block takes more than a thin pane
function shatterEnergy(b, mat) {
    return mat.brittle * Math.max(0.5, Math.min(4, thicknessOf(b) / PANE));
}

// Glass and ice shatter, but not pieces already too small to, a car's tyres, or ice that is part of the
// ground (an ice lake is for driving on)
function breakable(meta, mat) {
    return !!mat.brittle && !meta.shard && !meta.carWheel && !(meta.terrain && meta.material === 'ice');
}

// Drops of water it takes to put this body's fire out, or to soak it: 3 for a 40x40 block, 14 at most
function dropsToDouse(b) {
    return Math.max(2, Math.min(14, b.area / 500));
}

// Grains of sand that have to lie on a burning body at once to smother it
function grainsToSmother(b) {
    return Math.max(4, Math.min(30, b.area / 250));
}

// Give a body a material: how it moves, how it looks and how it reacts
export function applyMaterial(body, name) {
    const mat = MATERIALS[name];
    if (!body || !mat) return body;
    const meta = body.customMeta || (body.customMeta = {});
    meta.material = name;
    meta.color = name === 'balloon' ? BALLOON_COLORS[body.id % BALLOON_COLORS.length] : mat.color;
    body.friction = mat.friction;
    body.frictionStatic = mat.frictionStatic !== undefined ? mat.frictionStatic : Math.max(0.5, mat.friction);
    body.restitution = mat.restitution;
    if (mat.frictionAir) {
        meta.airFriction = mat.frictionAir; // gravity turning on uses this
        if (state.gravityEnabled) body.frictionAir = mat.frictionAir;
    }
    if (!body.isStatic) {
        Body.setDensity(body, REALISTIC_DENSITY * mat.density);
        recordPoseSnapshot(body);
    }
    if (name === 'glass' || name === 'stone') meta.acidProof = true;
    if (name === 'tnt' || name === 'coal') body.sleepThreshold = Infinity; // a lit fuse must keep counting
    return body;
}

// ---- Runtime state: heat, fire, fuses, melting --------------------------------------------------
// Burning bodies, lit fuses and melting ice are listed here so each tick only visits those
const burning = new Set();
const fuses = new Set();
const melting = new Set();

export function isBurning(b) {
    return burning.has(b);
}

export function burningBodies() {
    return burning;
}

// Bodies in the world this tick: erased, undone and cleared bodies drop out of the fire lists
let present = new Set();
let tickBodies = [];

function alive(b) {
    return b && b.customMeta && !b.customMeta.consumed && present.has(b);
}

function addHeat(b, amount) {
    const meta = b.customMeta;
    meta.heat = Math.max(0, Math.min(1.5, (meta.heat || 0) + amount));
}

function ignite(b, mat) {
    if (burning.has(b)) return;
    const meta = b.customMeta;
    burning.add(b);
    meta.burning = true;
    if (!meta.burnLeft) {
        // Bigger things burn longer: a 40x40 block burns for burnSteps, a long plank a while more
        meta.burnTotal = Math.round(mat.burnSteps * Math.max(0.6, Math.min(3, Math.sqrt(b.area / 1600))));
        meta.burnLeft = meta.burnTotal;
    }
    meta.heat = mat.burnHeat;
    wakeBody(b);
    playFxNote('D3', 0.25, 80);
}

// The fire goes out and leaves the body warm. Water leaves it in a cloud of steam, sand in a puff of smoke.
function extinguish(b, mat, smothered = false) {
    burning.delete(b);
    const meta = b.customMeta;
    meta.burning = false;
    meta.heat = mat.warmAfterWater || 0.2;
    // Wood and TNT stay soaked; coal and rubber shed the water, so coal relights easily
    meta.wet = mat.soaks && !smothered ? 1 : 0;
    if (smothered) puff(b.position.x, b.bounds.min.y, 6, 'rgba(87, 83, 78, 0.6)');
    else steam(b.position.x, b.bounds.min.y, 8);
}

function lightFuse(b, steps) {
    const meta = b.customMeta;
    if (meta.fuse > 0 && meta.fuse <= steps) return;
    meta.fuse = steps;
    fuses.add(b);
}

function puff(x, y, count, color) {
    for (let i = 0; i < count && state.particles.length < 600; i++) {
        state.particles.push({
            x: x + (Math.random() - 0.5) * 16,
            y,
            vx: (Math.random() - 0.5) * 0.8,
            vy: -0.6 - Math.random() * 0.9,
            life: 1,
            color,
            size: 3.5,
            grow: true,
            decay: 0.02
        });
    }
}

function steam(x, y, count) {
    puff(x, y, count, 'rgba(241, 245, 249, 0.75)');
    playHiss();
}

// A pebble of dark stone (obsidian). fixed: a piece of a pool's crust (harden)
function makePebble(x, y, r, frictionAir, fixed = false) {
    const pebble = Bodies.circle(x, y, r, {
        isStatic: fixed,
        friction: 0.8,
        restitution: 0.05,
        density: REALISTIC_DENSITY * 2.4,
        frictionAir,
        customMeta: { color: '#292524', obsidian: true, derived: true, wasConsumed: true }
    });
    applyMaterial(pebble, 'stone');
    pebble.customMeta.color = '#292524';
    return pebble;
}

// ---- A crust on a pool of lava ------------------------------------------------------------------
// Water on a pool of lava that lies still in something fixed turns the drop it hits into rock where it
// is, fixed: a crust the lava stays molten under, and that holds what rolls over it (loose pebbles would
// sink and roll apart). Lava that is flowing or falling, a splash, or a pool in a bucket that can move
// makes loose pebbles as before. A piece of crust stays fixed only while something holds it up: lava or
// crust right under it, or the pool's floor. Once the lava has run out from under it, what the pool lies
// in is burnt, eaten or erased, or a black hole pulls at it harder than gravity does, it is a loose
// pebble again (settleCrust).
const POOL_STILL = 2.5; // px a step: a drop slower than this is lying in its pool (water falling on it jolts it), not falling
const POOL_GAP = 2; // px: drops of a pool lie this close to each other
const POOL_DEPTH = 100; // drops: how far down a pool is followed to its floor
const HELD_GAP = 5; // px: what holds a drop or a piece of crust up is no further under it than this
const WELL_LOOSENS = 400; // px, for a black hole of strength 1: nearer than this it pulls harder than gravity (toys/wells.js)
const CRUST_HEAT = 1.2; // fresh crust glows, and the lava under it keeps it hot: water on it boils away (touchWater)
const CRUST_COOLS = 0.05; // heat a piece of crust loses to each drop it boils off
const FOOTING_EVERY = 15; // ticks between looks at what holds the crust up
const footing = new WeakMap(); // piece of crust -> the fixed body its pool lies in
const newCrust = []; // pieces made this tick: not in tickBodies yet

// Where the line through `side` (an x when gravity is up or down, else a y) cuts a convex part, as
// [nearest, farthest] along gravity, or null when it misses
function cutAlong(part, side, vertical, dir) {
    const v = part.vertices;
    let near = Infinity;
    let far = -Infinity;
    for (let i = 0; i < v.length; i++) {
        const p = v[i];
        const q = v[(i + 1) % v.length];
        const p0 = vertical ? p.x : p.y;
        const q0 = vertical ? q.x : q.y;
        if ((p0 < side && q0 < side) || (p0 > side && q0 > side) || p0 === q0) continue;
        const t = (side - p0) / (q0 - p0);
        const along = ((vertical ? p.y : p.x) + t * ((vertical ? q.y : q.x) - (vertical ? p.y : p.x))) * dir;
        if (along < near) near = along;
        if (along > far) far = along;
    }
    return far === -Infinity ? null : [near, far];
}

// What holds up a drop of lava or a pebble, the way gravity pulls: something fixed right under it, else
// the drop of lava, piece of crust or pebble lying still that is most squarely under it (no more than 60
// degrees off straight down). null when there is nothing there. Other liquids, pebbles on their way down
// and things that can move hold nothing up.
function restsOn(body) {
    const g = engine.gravity;
    const vertical = Math.abs(g.y) >= Math.abs(g.x);
    const dir = Math.sign(vertical ? g.y : g.x);
    if (!dir) return null;
    const x = body.position.x;
    const y = body.position.y;
    const r = body.circleRadius || 4;
    const side = vertical ? x : y;
    const at = (vertical ? y : x) * dir;
    let under = null;
    let squarest = 0.5;
    for (let pass = 0; pass < 2; pass++) {
        const list = pass ? newCrust : tickBodies;
        for (let i = 0; i < list.length; i++) {
            const b = list[i];
            const meta = b.customMeta;
            if (!meta || meta.consumed || b === body || b.isSensor) continue;
            if (meta.fluidKind === 'lava' || meta.obsidian) {
                if (meta.obsidian && !b.isStatic && b.speed > POOL_STILL) continue;
                const dx = b.position.x - x;
                const dy = b.position.y - y;
                const reach = r + (b.circleRadius || 4) + HELD_GAP;
                const d2 = dx * dx + dy * dy;
                if (d2 > reach * reach || d2 === 0) continue;
                const down = ((vertical ? dy : dx) * dir) / Math.sqrt(d2);
                if (down > squarest) {
                    squarest = down;
                    under = b;
                }
                continue;
            }
            if (meta.isFluid || !b.isStatic) continue;
            const bb = b.bounds;
            if (side < (vertical ? bb.min.x : bb.min.y) || side > (vertical ? bb.max.x : bb.max.y)) continue;
            const parts = b.parts;
            for (let j = parts.length > 1 ? 1 : 0; j < parts.length; j++) {
                const cut = cutAlong(parts[j], side, vertical, dir);
                // (on a slope the ground straight under a round thing is further off than its radius)
                if (cut && cut[1] >= at && cut[0] - at <= r * 1.5 + HELD_GAP) return b;
            }
        }
    }
    return under;
}

// What the pool a drop of lava lies in rests on: the fixed thing at the bottom of the drops (and crust)
// packed under it. null for a drop that isn't in such a pool: one with nothing right under it somewhere
// on the way down (it is falling, or its pool lies in something that can move), or with no other drop
// right by it (at a pool's edge there is often just the one).
function poolFloor(drop) {
    const r = drop.circleRadius || 4;
    let beside = false;
    for (let i = 0; i < tickBodies.length && !beside; i++) {
        const b = tickBodies[i];
        const meta = b.customMeta;
        if (b === drop || !meta || meta.consumed || meta.fluidKind !== 'lava') continue;
        const reach = r + (b.circleRadius || 4) + POOL_GAP;
        const dx = b.position.x - drop.position.x;
        const dy = b.position.y - drop.position.y;
        beside = dx * dx + dy * dy < reach * reach;
    }
    if (!beside) return null;
    let on = drop;
    for (let i = 0; i < POOL_DEPTH; i++) {
        on = restsOn(on);
        if (!on) return null;
        if (on.isStatic && !on.customMeta.crust) return on;
    }
    return null;
}

// Does a black hole pull here harder than gravity does?
function wellPullsAt(x, y) {
    const wells = state.attractors;
    for (let i = 0; i < wells.length; i++) {
        const well = wells[i];
        if (well.mode !== 'pull') continue;
        const reach = WELL_LOOSENS * powerOf(well);
        const dx = well.x - x;
        const dy = well.y - y;
        if (dx * dx + dy * dy < reach * reach) return true;
    }
    return false;
}

// A drop of lava turns into a pebble where it is. quenched: water did it; in a pool that lies still in
// something fixed the pebble is a piece of crust, fixed, and the size of the drop it was (so a row of
// drops makes a row of pebbles).
function harden(lava, quenched = false) {
    const pooled = quenched && lava.speed < POOL_STILL && !wellPullsAt(lava.position.x, lava.position.y);
    const floor = pooled ? poolFloor(lava) : null;
    const fixed = !!floor;
    const r = Math.max(3, (lava.circleRadius || 4) * (fixed ? 1 : 1.15));
    const pebble = makePebble(lava.position.x, lava.position.y, r, lava.frictionAir, fixed);
    if (fixed) {
        pebble.customMeta.crust = true;
        pebble.customMeta.heat = CRUST_HEAT;
        footing.set(pebble, floor);
        newCrust.push(pebble);
    } else {
        Body.setVelocity(pebble, { x: lava.velocity.x * 0.3, y: lava.velocity.y * 0.3 });
    }
    consumeBodies([lava], false);
    Composite.add(world, pebble);
    return pebble;
}

// A piece of crust with nothing under it any more is a loose pebble again (swapped, so Rewind brings the
// crust back)
function loosenCrust(piece) {
    const pebble = makePebble(piece.position.x, piece.position.y, piece.circleRadius, piece.frictionAir);
    pebble.customMeta.heat = piece.customMeta.heat || 0;
    consumeBodies([piece], true);
    Composite.add(world, pebble);
}

// Crust that nothing holds up comes loose: the lava has run out from under it, what its pool lay in is
// gone, or a black hole pulls at it. A piece held up only by crust that came loose goes with it (the
// pebbles made here aren't in tickBodies, so they hold nothing up until they have fallen).
function settleCrust(all) {
    let crust = null;
    for (let i = 0; i < all.length; i++) {
        const meta = all[i].customMeta;
        if (meta && meta.crust && !meta.consumed) (crust || (crust = [])).push(all[i]);
    }
    for (let pass = 0; crust && crust.length > 0 && pass < 12; pass++) {
        const held = [];
        for (const piece of crust) {
            const floor = footing.get(piece);
            if ((floor && !alive(floor)) || wellPullsAt(piece.position.x, piece.position.y) || !restsOn(piece)) loosenCrust(piece);
            else held.push(piece);
        }
        if (held.length === crust.length) break;
        crust = held;
    }
}

// A drop of lava meets water: the water boils away and the lava hardens
function quench(lava, water) {
    if (!alive(lava) || !alive(water)) return;
    const pebble = harden(lava, true);
    consumeBodies([water], false);
    steam(pebble.position.x, pebble.position.y, 5);
}

// Lava cools in the open. In a pool each drop is kept hot by the drops around it; a splash on its own, or
// the thin edge of a puddle, hardens into stone.
function coolLava(b, meta) {
    const kept = (meta.near || 0) >= LAVA_KEEPS;
    meta.near = 0;
    if (kept) {
        if (meta.cool > 0) meta.cool = Math.max(0, meta.cool - LAVA_COOLS * 3);
        return;
    }
    meta.cool = (meta.cool || 0) + LAVA_COOLS;
    if (meta.cool >= 1) harden(b);
}

// Ice melts into water drops where it was
function meltIce(b) {
    melting.delete(b);
    const count = Math.max(1, Math.min(40, Math.round(b.area / WATER_PER_AREA)));
    const r = 4.2;
    const drops = [];
    for (let i = 0; i < count; i++) {
        const x = b.bounds.min.x + Math.random() * (b.bounds.max.x - b.bounds.min.x);
        const y = b.bounds.min.y + Math.random() * (b.bounds.max.y - b.bounds.min.y);
        const d = Bodies.circle(x, y, r, {
            restitution: 0.15,
            friction: 0.002,
            frictionStatic: 0,
            density: REALISTIC_DENSITY * 0.7,
            frictionAir: 0.008,
            customMeta: { color: '#38bdf8', isFluid: true, fluidKind: 'water', radius: r, derived: true, wasConsumed: true }
        });
        Body.setVelocity(d, { x: b.velocity.x, y: b.velocity.y });
        drops.push(d);
    }
    consumeBodies([b], true);
    Composite.add(world, drops);
    playFxNote('E5', 0.2, 90);
}

export function popBalloon(b) {
    if (!alive(b)) return;
    burstSparks(b.position.x, b.position.y, 14, [b.customMeta.color, '#ffffff'], 4);
    playFxNote('A5', 0.4, 50);
    consumeBodies([b], true);
}

// ---- Glass and ice --------------------------------------------------------------------------------
// Glass cracks out from where it was hit into shards, ice into chunks (physics/fracture.js); pieces too
// small to break again are shards, and shards of glass pop balloons
const SHARD_SIZE = 24;

export function shatter(b, from = null) {
    const meta = b.customMeta;
    if (!alive(b) || meta.shard) return;
    const at = from || b.position;
    const pieces = fractureBody(b, at, { x: 0, y: 1 });
    pieces.forEach(piece => {
        // Shards fly apart from the break, keeping the pane's own motion
        const dx = piece.position.x - at.x;
        const dy = piece.position.y - at.y;
        const d = Math.hypot(dx, dy) || 1;
        const kick = 0.8 + Math.random() * 1.6;
        Body.setVelocity(piece, { x: piece.velocity.x + (dx / d) * kick, y: piece.velocity.y + (dy / d) * kick });
        const size = Math.max(piece.bounds.max.x - piece.bounds.min.x, piece.bounds.max.y - piece.bounds.min.y);
        if (size < SHARD_SIZE) piece.customMeta.shard = true;
    });
}

// Warming from outside (a black hole's tidal heating): fire, fuses, melting and pops follow by themselves
export function heatBody(b, amount) {
    if (!b.customMeta || burning.has(b)) return;
    addHeat(b, amount);
}

export function lightFuseOf(b, steps) {
    if (materialOf(b) && materialOf(b).fuse) lightFuse(b, steps);
}

// ---- Collisions (called from physics/collisions.js) ---------------------------------------------
const RESTING = 0.6; // px a step: slower than this, a thing is lying on something

// How hard two bodies met: the energy of the blow, 1/2 x mass x speed², with the speed they closed in at.
// The mass is what the two share (all of the moving one's when the other is fixed): a drop of rain or a
// grain of sand carries next to nothing however fast it falls, a heavy block plenty at a walk.
function blowEnergy(a, b, speed) {
    if (a.isStatic && b.isStatic) return 0;
    const mass = a.isStatic ? b.mass : b.isStatic ? a.mass : (a.mass * b.mass) / (a.mass + b.mass);
    return 0.5 * mass * speed * speed;
}

// The blow a brittle thing takes. Lying still it has something under it and can't give way, so it takes
// all of what hits it: a block dropped on a pane on the ground breaks it like one fixed in place.
function blowOn(self, other, speed, energy) {
    if (self.isStatic || other.isStatic || Math.hypot(self.velocity.x, self.velocity.y) > RESTING) return energy;
    return 0.5 * other.mass * speed * speed;
}

// speed: how fast the two closed in on each other along the contact
export function materialImpact(a, b, speed, collision) {
    const ma = materialOf(a);
    const mb = materialOf(b);
    if (!ma && !mb) return;
    const energy = blowEnergy(a, b, speed);
    const at = collision && collision.supports && collision.supports[0] ? collision.supports[0] : null;
    const check = (self, mat, other) => {
        if (!mat) return;
        const meta = self.customMeta;
        if (mat.brittle && breakable(meta, mat)) {
            const blow = blowOn(self, other, speed, energy);
            // (most hits are far too light to break even the thinnest piece: rain on a glass roof)
            if (blow > mat.brittle * 0.5 && blow > shatterEnergy(self, mat)) state.pendingShatter.set(self, at);
        }
        // A bigger block of TNT takes a harder knock: it is the speed of the knock that counts, so no block
        // goes off just from being dropped
        if (mat.explodeImpact && energy > mat.explodeImpact * Math.max(1, self.area / TNT_BLOCK)) lightFuse(self, 1);
        if (mat.pops) {
            const om = other.customMeta || {};
            if (om.hazard || (om.shard && om.material === 'glass')) state.pendingPop.add(self);
        }
    };
    check(a, ma, b);
    check(b, mb, a);
}

// Shatters and pops found in collisions happen after the physics step, not in the middle of it
export function processMaterialEvents() {
    if (state.pendingShatter.size > 0) {
        const list = [...state.pendingShatter];
        state.pendingShatter.clear();
        list.forEach(([b, at]) => shatter(b, at));
    }
    if (state.pendingPop.size > 0) {
        const list = [...state.pendingPop];
        state.pendingPop.clear();
        list.forEach(popBalloon);
    }
}

// ---- Blasts (bombs and TNT, toys/bomb.js) -----------------------------------------------------------
// What a blast does to materials within its reach: falloff is 1 at the centre, 0 at the edge
export function blastHits(b, falloff, heat, pt) {
    const mat = materialOf(b);
    if (!mat) return;
    if (mat.fuse) lightFuse(b, CHAIN_FUSE);
    if (falloff > 0.15 && breakable(b.customMeta, mat)) state.pendingShatter.set(b, pt);
    if (mat.pops) state.pendingPop.add(b);
    if (heat > 0 && (mat.ignite || mat.melts)) addHeat(b, heat * falloff);
}

// ---- The materials step ----------------------------------------------------------------------------
let explode = null; // set by toys/bomb.js: (body) => void, so the two modules don't import each other

export function setExploder(fn) {
    explode = fn;
}

// Balloons pull up against gravity (by their size, like a gas lighter than air), every step
export function applyBalloonLift(bodies) {
    const g = engine.gravity;
    if (!g.x && !g.y) return;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const meta = b.customMeta;
        if (b.isStatic || !meta || meta.material !== 'balloon') continue;
        if (b.position.y < -400 || b.position.y > 1300) {
            popBalloon(b); // floated away out of the world
            continue;
        }
        const lift = (b.area * REALISTIC_DENSITY * MATERIALS.balloon.lift) * g.scale;
        b.force.x -= g.x * lift;
        b.force.y -= g.y * lift;
    }
}

// Each lava drop touching a body, each tick. Big things take longer: per drop, a body warms by about
// rate x (1600 px² / its area), so a 40x40 block of coal glows after a second of a few drops' contact.
function touchLava(b, meta, mat, lava) {
    const size = Math.min(1, 1600 / Math.max(400, b.area));
    if (mat.pops) {
        state.pendingPop.add(b);
    } else if (meta.wet > WET_BLOCKS) {
        if (!burning.has(b)) addHeat(b, 1); // soaked wood and TNT hiss and dry out first
    } else if (mat.fuse) {
        lightFuse(b, mat.fuse);
    } else if (mat.ignite && mat !== MATERIALS.coal) {
        if (!burning.has(b)) addHeat(b, 1);
    } else if (mat.melts) {
        meta.iceMelt = (meta.iceMelt || 0) + 0.004 * size;
        melting.add(b);
        if (Math.random() < 0.04 && alive(lava)) {
            // Now and then the drop freezes into stone on the ice
            const pebble = harden(lava);
            steam(pebble.position.x, pebble.position.y, 5);
        }
    } else if (mat === MATERIALS.coal) {
        addHeat(b, 0.006 * size);
    } else if (mat === MATERIALS.metal) {
        addHeat(b, 0.03 * size);
    } else {
        addHeat(b, 0.006 * size); // stone, glass
    }
}

// Each drop of water touching a body, each tick
function touchWater(b, meta, mat, water) {
    if (burning.has(b)) {
        // The drop boils off and beats the fire down a little; the fire dries itself again (FIRE_DRIES), so
        // it takes enough water at once, and more for a bigger fire
        meta.wet = (meta.wet || 0) + 1 / dropsToDouse(b);
        steam(water.position.x, water.position.y, 2);
        consumeBodies([water], false);
        if (meta.wet >= 1) extinguish(b, mat);
        return;
    }
    if (meta.fuse > 0 && mat.fuse) {
        // A lit fuse goes out, and the TNT is wet
        meta.fuse = 0;
        fuses.delete(b);
        meta.heat = Math.min(meta.heat || 0, 0.1);
        meta.wet = 1;
        steam(b.position.x, b.bounds.min.y, 4);
        return;
    }
    const heat = meta.heat || 0;
    if (mat.brittle && heat >= 0.7) {
        state.pendingShatter.set(b, water.position); // hot glass cracks when water hits it
    } else if (heat > 0.3) {
        // A big hot thing takes more water to cool than a small one. The crust of a lava pool has the
        // lava's heat behind it: every drop boils off it, so no pond forms on it while it is hot.
        meta.heat = heat - (meta.crust ? CRUST_COOLS : 0.15 / thermalMass(b));
        steam(water.position.x, water.position.y, 2);
        if (meta.crust || Math.random() < 0.3) consumeBodies([water], false);
    }
    if (mat.soaks && !(meta.wet >= 1)) meta.wet = Math.min(1, (meta.wet || 0) + 1 / dropsToDouse(b));
}

// A wet body dries: slowly in the air, fast when it is heated, and the drying takes the heat away. While it
// is wetter than WET_BLOCKS it can't catch fire.
function dry(b, meta) {
    const heat = meta.heat || 0;
    const boiled = Math.min(meta.wet, heat * DRYING_HEAT);
    if (boiled > 0.002 && Math.random() < 0.15) steam(b.position.x, b.bounds.min.y, 1);
    meta.heat = Math.max(0, heat - boiled * 4);
    meta.wet = Math.max(0, meta.wet - boiled - DRYING);
}

// Heat passes from the hotter body to the colder, as fast as the worse conductor of the two allows. What
// one gives up the other takes, each by its size: a small hot thing barely warms a big cold one, and cools
// fast against it. Terrain ground takes heat (wooden ground burns, snow melts) but doesn't pass it on: a
// whole stretch of ground is one body, so lava in a pond would otherwise warm every tree and tower along it.
function conduct(a, ma, matA, b, mb, matB) {
    const ha = ma.heat || 0;
    const hb = mb.heat || 0;
    if (Math.abs(ha - hb) < 0.005) return;
    if ((ha > hb ? ma : mb).terrain && !burning.has(ha > hb ? a : b)) return;
    const ca = thermalMass(a);
    const cb = thermalMass(b);
    // Never past the heat the two would settle at
    const flow = (ha - hb) * Math.min(matA.conduct, matB.conduct, (ca * cb) / (ca + cb));
    if (!burning.has(a)) ma.heat = Math.max(0, ha - flow / ca);
    if (!burning.has(b)) mb.heat = Math.max(0, hb + flow / cb);
}

// Matter makes no contact pairs between two fixed bodies, so fixed material bodies that touch or nearly
// touch (a metal beam drawn onto a wooden bridge) are found here, now and then, and pass heat along too
const STATIC_LINK_EVERY = 15; // ticks
let staticLinks = [];

function findStaticLinks(all) {
    // (not the crust on a pool of lava: there can be a hundred pieces of it)
    const fixed = all.filter(b => b.isStatic && b.customMeta && b.customMeta.material && !b.customMeta.consumed && !b.customMeta.crust);
    const links = [];
    for (let i = 0; i < fixed.length; i++) {
        for (let j = i + 1; j < fixed.length; j++) {
            if (gapWithin(fixed[i], fixed[j], LINK_GAP) <= LINK_GAP) links.push([fixed[i], fixed[j]]);
        }
    }
    return links;
}

// Heat across a small gap: lava drops, fires and hot bodies warm material bodies close to them, without
// touching (ice on a grate over a lava tray, a crate beside a fire). Good conductors take it up faster.
function radiate(all) {
    const sources = [];
    const targets = [];
    for (let i = 0; i < all.length; i++) {
        const b = all[i];
        const meta = b.customMeta;
        if (!meta || meta.consumed) continue;
        if (meta.fluidKind === 'lava') {
            sources.push([b, 1]);
            continue;
        }
        const mat = meta.material ? MATERIALS[meta.material] : null;
        if (!mat) continue;
        const heat = meta.heat || 0;
        // Warm terrain ground doesn't glow along its whole length (see conduct); burning ground does
        if (heat >= 0.3 && (!meta.terrain || burning.has(b))) sources.push([b, heat]);
        if (!burning.has(b)) targets.push([b, meta, mat]);
    }
    if (!sources.length || !targets.length) return;
    for (const [b, meta, mat] of targets) {
        const size = Math.min(1, 1600 / Math.max(400, b.area));
        const take = (0.3 + 0.7 * Math.min(1, mat.conduct * 2)) * size * RADIANT * RADIANT_EVERY;
        const own = meta.heat || 0;
        let gain = 0;
        for (const [src, heat] of sources) {
            if (src === b || heat <= own) continue;
            const gap = gapWithin(src, b, RADIANT_REACH);
            if (gap === Infinity) continue;
            gain += (heat - own) * (1 - gap / RADIANT_REACH);
        }
        if (gain > 0) addHeat(b, take * gain);
    }
}

export function stepMaterials() {
    // Nothing reacts while the world is paused for drawing (gravity off): a level waits for Go
    if (state.stepCounter % TICK !== 0 || !state.gravityEnabled) return;
    const all = Composite.allBodies(world);
    present = new Set(all);
    tickBodies = all;
    newCrust.length = 0;
    if ((state.stepCounter / TICK) % STATIC_LINK_EVERY === 0) staticLinks = findStaticLinks(all);
    for (const [a, b] of staticLinks) {
        if (!alive(a) || !alive(b)) continue;
        conduct(a, a.customMeta, MATERIALS[a.customMeta.material], b, b.customMeta, MATERIALS[b.customMeta.material]);
    }
    if ((state.stepCounter / TICK) % RADIANT_EVERY === 0) radiate(all);
    const pairs = engine.pairs.list;
    for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i];
        if (!pair.isActive || pair.isSensor) continue;
        const a = pair.bodyA.parent;
        const b = pair.bodyB.parent;
        const ma = a.customMeta;
        const mb = b.customMeta;
        if (!ma || !mb || ma.consumed || mb.consumed) continue;
        const matA = ma.material ? MATERIALS[ma.material] : null;
        const matB = mb.material ? MATERIALS[mb.material] : null;
        const fa = ma.fluidKind;
        const fb = mb.fluidKind;
        if (!matA && !matB) {
            if (fa === 'lava' && fb === 'lava') {
                // Drops of lava keep each other hot (coolLava)
                ma.near = (ma.near || 0) + 1;
                mb.near = (mb.near || 0) + 1;
            } else if (fa === 'lava' && fb === 'water') quench(a, b);
            else if (fa === 'water' && fb === 'lava') quench(b, a);
            continue;
        }
        if (fa === 'lava' && matB) touchLava(b, mb, matB, a);
        else if (fb === 'lava' && matA) touchLava(a, ma, matA, b);
        else if (fa === 'water' && matB) touchWater(b, mb, matB, a);
        else if (fb === 'water' && matA) touchWater(a, ma, matA, b);
        else if (fa === 'sand' && matB) mb.smother = (mb.smother || 0) + 1; // grains lying on it this tick
        else if (fb === 'sand' && matA) ma.smother = (ma.smother || 0) + 1;
        else if (matA && matB) conduct(a, ma, matA, b, mb, matB);
    }

    // Fires: burn down, warm what is above them, and go out when there is nothing left
    if (burning.size > 0) {
        const fuel = all.filter(o => {
            const m = materialOf(o);
            return m && (m.ignite || m.melts || m.pops || m.conduct >= 0.3) && !burning.has(o);
        });
        const done = [];
        burning.forEach(b => {
            const meta = b.customMeta;
            const mat = materialOf(b);
            if (!alive(b) || !mat) {
                burning.delete(b);
                return;
            }
            meta.heat = mat.burnHeat;
            meta.burnLeft -= TICK * b.timeScale; // (slower where a hole slows time: toys/holes/time.js)
            if (meta.burnLeft <= 0) {
                done.push(b);
                return;
            }
            if (meta.wet > 0) meta.wet = Math.max(0, meta.wet - FIRE_DRIES);
            if (meta.smother >= grainsToSmother(b)) {
                extinguish(b, mat, true); // buried in sand, a fire gets no air
                return;
            }
            const bb = b.bounds;
            for (const o of fuel) {
                const ob = o.bounds;
                if (ob.max.x < bb.min.x || ob.min.x > bb.max.x || ob.max.y < bb.min.y - FLAME_REACH || ob.min.y > bb.min.y + 4) continue;
                addHeat(o, 0.02);
            }
        });
        done.forEach(b => {
            burning.delete(b);
            b.customMeta.burning = false;
            burstSparks(b.position.x, b.position.y, 14, ['#57534e', '#a8a29e', '#f97316'], 2);
            consumeBodies([b], true);
        });
    }

    // Thresholds: whatever got hot enough catches fire, lights its fuse, melts or pops. Wet things dry
    // first, and lava on its own cools.
    if ((state.stepCounter / TICK) % FOOTING_EVERY === 0) settleCrust(all);
    for (let i = 0; i < all.length; i++) {
        const b = all[i];
        const meta = b.customMeta;
        if (!meta || meta.consumed) continue;
        if (meta.fluidKind === 'lava') {
            coolLava(b, meta);
            continue;
        }
        if (!meta.material) continue;
        if (meta.smother) meta.smother = 0;
        if (meta.wet > 0 && !burning.has(b)) dry(b, meta);
        const heat = meta.heat || 0;
        if (heat <= 0.001 && !(meta.iceMelt > 0)) continue;
        const mat = MATERIALS[meta.material];
        if (!mat) continue;
        const soaked = meta.wet > WET_BLOCKS;
        if (mat.pops && heat >= mat.pops) state.pendingPop.add(b);
        else if (mat.fuse && heat >= mat.ignite) {
            if (!soaked) lightFuse(b, mat.fuse);
        } else if (mat.ignite && heat >= mat.ignite && !burning.has(b) && !soaked) ignite(b, mat);
        if (mat.melts) {
            if (heat > mat.melts) {
                meta.iceMelt = (meta.iceMelt || 0) + (heat - mat.melts) * 0.25;
                meta.heat = heat * 0.6; // melting soaks up the heat
                melting.add(b);
            }
            if (meta.iceMelt >= 1) meltIce(b);
        }
        if (!burning.has(b)) meta.heat = (meta.heat || 0) * COOLING;
    }

    // Fuses burn down, with sparks; at the end, the TNT goes off
    if (fuses.size > 0) {
        const boom = [];
        fuses.forEach(b => {
            const meta = b.customMeta;
            if (!alive(b)) {
                fuses.delete(b);
                return;
            }
            meta.fuse -= TICK * b.timeScale; // (a fuse lasts longer where a hole slows time: toys/holes/time.js)
            if (Math.random() < 0.6) {
                state.particles.push({
                    x: b.position.x + (Math.random() - 0.5) * 6,
                    y: b.bounds.min.y,
                    vx: (Math.random() - 0.5) * 2,
                    vy: -1 - Math.random() * 2,
                    life: 0.6,
                    color: Math.random() < 0.5 ? '#fde047' : '#ffffff'
                });
            }
            if (meta.fuse <= 0) boom.push(b);
        });
        boom.forEach(b => {
            fuses.delete(b);
            if (explode && alive(b)) explode(b);
        });
    }
    processMaterialEvents();
}

// ---- Rewind and Retry -------------------------------------------------------------------------------
// Heat, fires, fuses, melting and wetness at this moment, for every body with a material (static ones too,
// so a burnt bridge can come back), and how far each cooling drop of lava has cooled
export function materialSnapshot() {
    const out = [];
    const lava = [];
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        const b = all[i];
        const meta = b.customMeta;
        if (!meta) continue;
        if (meta.cool > 0 && meta.fluidKind === 'lava') lava.push([b, meta.cool]);
        if (!meta.material) continue;
        out.push([b, meta.heat || 0, burning.has(b) ? 1 : 0, meta.burnLeft || 0, meta.fuse || 0, meta.iceMelt || 0, meta.wet || 0]);
    }
    return { bodies: out, lava };
}

export function restoreMaterialSnapshot(snap) {
    burning.clear();
    fuses.clear();
    melting.clear();
    const all = Composite.allBodies(world);
    const inWorld = new Set(all);
    // Lava is as far cooled as it was then: a drop that has hardened since is molten again
    for (let i = 0; i < all.length; i++) {
        const meta = all[i].customMeta;
        if (meta && meta.fluidKind === 'lava') meta.cool = 0;
    }
    snap.lava.forEach(([b, cool]) => { b.customMeta.cool = cool; });
    const revive = [];
    snap.bodies.forEach(([b, heat, isBurning, burnLeft, fuse, iceMelt, wet]) => {
        const meta = b.customMeta;
        if (!inWorld.has(b)) {
            // A static body burnt or melted since then comes back (rewind brings back moving ones itself)
            if (!b.isStatic || !meta.consumed) return;
            meta.consumed = false;
            meta.melt = 0; // whole again, if it was acid that ate it
            revive.push(b);
        }
        meta.heat = heat;
        meta.burnLeft = burnLeft;
        meta.burning = !!isBurning;
        meta.fuse = fuse;
        meta.iceMelt = iceMelt;
        meta.wet = wet;
        if (isBurning) burning.add(b);
        if (fuse > 0) fuses.add(b);
        if (iceMelt > 0) melting.add(b);
    });
    if (revive.length > 0) Composite.add(world, revive);
}

// Everything cold again and nothing burning (a level's Retry, a cleared canvas)
export function resetMaterialState(bodies) {
    burning.clear();
    fuses.clear();
    melting.clear();
    state.pendingShatter.clear();
    state.pendingPop.clear();
    bodies.forEach(b => {
        const meta = b.customMeta;
        if (!meta) return;
        meta.heat = 0;
        meta.burning = false;
        meta.burnLeft = 0;
        meta.burnTotal = 0;
        meta.fuse = 0;
        meta.iceMelt = 0;
        meta.wet = 0;
        meta.smother = 0;
        meta.cool = 0;
    });
}

// Keys that only matter while the game runs: not saved
export const RUNTIME_MATERIAL_KEYS = ['heat', 'burning', 'burnLeft', 'burnTotal', 'fuse', 'iceMelt', 'wet', 'smother',
    'cool', 'near'];

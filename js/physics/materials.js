// Materials: what a body is made of, and how materials react to heat, water, lava, impacts and blasts.
//
// Every body with a material has a heat (0 to about 1.4, kept in customMeta while the game runs). Lava and
// fire are heat sources; heat flows between bodies that touch; past a material's threshold wood and rubber
// catch fire, coal starts to glow, TNT lights its fuse, ice melts and balloons pop. Water puts fires out and
// cools things, and turns lava into stone. Glass shatters on a hard hit, TNT explodes.
import { playFxNote, playHiss } from '../audio/audio.js';
import { Bodies, Body, Composite, REALISTIC_DENSITY, engine, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { burstSparks, consumeBodies } from '../toys/common.js';
import { recordPoseSnapshot, wakeBody } from './body-utils.js';
import { fractureBody } from './fracture.js';
import { gapWithin } from './overlap.js';

// density, friction and restitution set how a material moves; the rest how it reacts:
//   conduct: how fast heat passes through it          ignite: heat at which it catches fire
//   burnSteps: how long it burns (scaled by size)      burnHeat: how hot its fire is
//   acid: how fast acid eats it (0: not at all)        melts: heat above which ice melts
//   brittle: impact speed that shatters it             fuse: TNT's fuse, in physics steps
//   lift: balloons rise                                pops: heat that pops a balloon
//   tidal: how far out a black hole tears it apart: closer than tidal x sqrt(size x strength) px (toys/wells.js)
export const MATERIALS = {
    wood: {
        tidal: 9,
        hint: 'Light, floats. Burns: lava, fire or red-hot metal light it.',
        label: 'Wood', emoji: '🪵', color: '#b45309', density: 0.4, friction: 0.6, restitution: 0.2,
        conduct: 0.04, ignite: 0.35, burnSteps: 360, burnHeat: 1, acid: 1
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
        hint: 'Slippery and floats. Melts near heat into water.',
        label: 'Ice', emoji: '🧊', color: '#a5f3fc', density: 0.45, friction: 0.02, frictionStatic: 0.02,
        restitution: 0.05, conduct: 0.3, melts: 0.3, acid: 1
    },
    glass: {
        tidal: 20,
        hint: "Shatters on a hard hit. Acid can't eat it.",
        label: 'Glass', emoji: '🔷', color: '#bae6fd', density: 1.2, friction: 0.2, restitution: 0.15,
        conduct: 0.1, brittle: 7, acid: 0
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
        hint: 'Heat lights the fuse, a hard knock sets it off.',
        label: 'TNT', emoji: '🧨', color: '#dc2626', density: 0.7, friction: 0.6, restitution: 0.1,
        conduct: 0.04, ignite: 0.3, fuse: 72, explodeImpact: 9, acid: 1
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
const SHATTER_HEAVY_SPEED = 2.5; // a heavy thing landing this fast breaks glass too
const SHATTER_HEAVY_MASS = 8;
const WATER_PER_AREA = 40; // melting ice leaves a water drop per this many px² of ice

export function materialOf(body) {
    const m = body && body.customMeta && body.customMeta.material;
    return m ? MATERIALS[m] || null : null;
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

function extinguish(b, mat) {
    burning.delete(b);
    const meta = b.customMeta;
    meta.burning = false;
    meta.heat = mat.warmAfterWater || 0.2;
    steam(b.position.x, b.bounds.min.y, 8);
}

function lightFuse(b, steps) {
    const meta = b.customMeta;
    if (meta.fuse > 0 && meta.fuse <= steps) return;
    meta.fuse = steps;
    fuses.add(b);
}

function steam(x, y, count) {
    for (let i = 0; i < count && state.particles.length < 600; i++) {
        state.particles.push({
            x: x + (Math.random() - 0.5) * 16,
            y,
            vx: (Math.random() - 0.5) * 0.8,
            vy: -0.6 - Math.random() * 0.9,
            life: 1,
            color: 'rgba(241, 245, 249, 0.75)',
            size: 3.5,
            grow: true,
            decay: 0.02
        });
    }
    playHiss();
}

// A drop of lava meets water: both go, and a pebble of dark stone is left
function quench(lava, water) {
    if (!alive(lava) || !alive(water)) return;
    const r = Math.max(3, (lava.circleRadius || 4) * 1.15);
    const pebble = Bodies.circle(lava.position.x, lava.position.y, r, {
        friction: 0.8,
        restitution: 0.05,
        density: REALISTIC_DENSITY * 2.4,
        frictionAir: lava.frictionAir,
        customMeta: { color: '#292524', obsidian: true, derived: true, wasConsumed: true }
    });
    applyMaterial(pebble, 'stone');
    pebble.customMeta.color = '#292524';
    Body.setVelocity(pebble, { x: lava.velocity.x * 0.3, y: lava.velocity.y * 0.3 });
    consumeBodies([lava, water], false);
    Composite.add(world, pebble);
    steam(pebble.position.x, pebble.position.y, 5);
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

// ---- Glass ----------------------------------------------------------------------------------------
// Glass cracks out from where it was hit into shards (physics/fracture.js); pieces too small to break
// again are shards, which pop balloons
const SHARD_SIZE = 24;

export function shatterGlass(b, from = null) {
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
export function materialImpact(a, b, impactSpeed, collision) {
    const ma = materialOf(a);
    const mb = materialOf(b);
    if (!ma && !mb) return;
    const at = collision && collision.supports && collision.supports[0] ? collision.supports[0] : null;
    const check = (self, mat, other) => {
        if (!mat) return;
        const meta = self.customMeta;
        if (mat.brittle && !meta.shard) {
            const heavy = !other.isStatic && other.mass > SHATTER_HEAVY_MASS && impactSpeed > SHATTER_HEAVY_SPEED;
            if (impactSpeed > mat.brittle || heavy) state.pendingShatter.set(self, at);
        }
        if (mat.explodeImpact && impactSpeed > mat.explodeImpact) lightFuse(self, 1);
        if (mat.pops) {
            const om = other.customMeta || {};
            if (om.hazard || om.shard) state.pendingPop.add(self);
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
        list.forEach(([b, at]) => shatterGlass(b, at));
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
    if (mat.brittle && falloff > 0.15) state.pendingShatter.set(b, pt);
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
    } else if (mat.fuse) {
        lightFuse(b, mat.fuse);
    } else if (mat.ignite && mat !== MATERIALS.coal) {
        if (!burning.has(b)) addHeat(b, 1);
    } else if (mat.melts) {
        meta.iceMelt = (meta.iceMelt || 0) + 0.004 * size;
        melting.add(b);
        if (Math.random() < 0.04) quench(lava, lava); // now and then the drop freezes into stone on the ice
    } else if (mat === MATERIALS.coal) {
        addHeat(b, 0.006 * size);
    } else if (mat === MATERIALS.metal) {
        addHeat(b, 0.03 * size);
    } else {
        addHeat(b, 0.006 * size); // stone, glass
    }
}

function touchWater(b, meta, mat, water) {
    if (burning.has(b)) {
        extinguish(b, mat);
        if (Math.random() < 0.5) consumeBodies([water], false);
    } else if (mat.brittle && (meta.heat || 0) >= 0.7) {
        state.pendingShatter.set(b, water.position); // hot glass cracks when water hits it
    } else if ((meta.heat || 0) > 0.3) {
        meta.heat -= 0.15;
        steam(water.position.x, water.position.y, 2);
        if (Math.random() < 0.3) consumeBodies([water], false);
    }
}

// Heat passes from the hotter body to the colder, as fast as the worse conductor of the two allows.
// Terrain ground takes heat (wooden ground burns, snow melts) but doesn't pass it on: a whole stretch of
// ground is one body, so lava in a pond would otherwise warm every tree and tower along it.
function conduct(a, ma, matA, b, mb, matB) {
    const ha = ma.heat || 0;
    const hb = mb.heat || 0;
    if (Math.abs(ha - hb) < 0.005) return;
    if ((ha > hb ? ma : mb).terrain && !burning.has(ha > hb ? a : b)) return;
    const flow = (ha - hb) * Math.min(matA.conduct, matB.conduct);
    if (!burning.has(a)) ma.heat = Math.max(0, ha - flow);
    if (!burning.has(b)) mb.heat = Math.max(0, hb + flow);
}

// Matter makes no contact pairs between two fixed bodies, so fixed material bodies that touch or nearly
// touch (a metal beam drawn onto a wooden bridge) are found here, now and then, and pass heat along too
const STATIC_LINK_EVERY = 15; // ticks
let staticLinks = [];

function findStaticLinks(all) {
    const fixed = all.filter(b => b.isStatic && b.customMeta && b.customMeta.material && !b.customMeta.consumed);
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
            if (fa === 'lava' && fb === 'water') quench(a, b);
            else if (fa === 'water' && fb === 'lava') quench(b, a);
            continue;
        }
        if (fa === 'lava' && matB) touchLava(b, mb, matB, a);
        else if (fb === 'lava' && matA) touchLava(a, ma, matA, b);
        else if (fa === 'water' && matB) touchWater(b, mb, matB, a);
        else if (fb === 'water' && matA) touchWater(a, ma, matA, b);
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
            meta.burnLeft -= TICK;
            if (meta.burnLeft <= 0) {
                done.push(b);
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

    // Thresholds: whatever got hot enough catches fire, lights its fuse, melts or pops
    for (let i = 0; i < all.length; i++) {
        const b = all[i];
        const meta = b.customMeta;
        if (!meta || !meta.material || meta.consumed) continue;
        const heat = meta.heat || 0;
        if (heat <= 0.001 && !(meta.iceMelt > 0)) continue;
        const mat = MATERIALS[meta.material];
        if (!mat) continue;
        if (mat.pops && heat >= mat.pops) state.pendingPop.add(b);
        else if (mat.fuse && heat >= mat.ignite) lightFuse(b, mat.fuse);
        else if (mat.ignite && heat >= mat.ignite && !burning.has(b)) ignite(b, mat);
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
            meta.fuse -= TICK;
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
// Heat, fires, fuses and melting at this moment, for every body with a material (static ones too, so a
// burnt bridge can come back)
export function materialSnapshot() {
    const out = [];
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        const b = all[i];
        const meta = b.customMeta;
        if (!meta || !meta.material) continue;
        out.push([b, meta.heat || 0, burning.has(b) ? 1 : 0, meta.burnLeft || 0, meta.fuse || 0, meta.iceMelt || 0]);
    }
    return out;
}

export function restoreMaterialSnapshot(snap) {
    burning.clear();
    fuses.clear();
    melting.clear();
    const inWorld = new Set(Composite.allBodies(world));
    const revive = [];
    snap.forEach(([b, heat, isBurning, burnLeft, fuse, iceMelt]) => {
        const meta = b.customMeta;
        if (!inWorld.has(b)) {
            // A static body burnt or melted since then comes back (rewind brings back moving ones itself)
            if (!b.isStatic || !meta.consumed) return;
            meta.consumed = false;
            revive.push(b);
        }
        meta.heat = heat;
        meta.burnLeft = burnLeft;
        meta.burning = !!isBurning;
        meta.fuse = fuse;
        meta.iceMelt = iceMelt;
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
    });
}

// Keys that only matter while the game runs: not saved
export const RUNTIME_MATERIAL_KEYS = ['heat', 'burning', 'burnLeft', 'burnTotal', 'fuse', 'iceMelt'];

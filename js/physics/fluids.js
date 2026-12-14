// Water, sand, acid, lava, ash, oil, tar and gunpowder particles, and how acid and lava melt things. (Molten
// glass: glassworks.js; the fuels' fire: fuels.js.)
import { playFxNote, playHiss } from '../audio/audio.js';
import { Bodies, Body, Composite, REALISTIC_DENSITY, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from './body-utils.js';
import { eachContact } from './contacts.js';
import { acidBite, acidGone, acidMeetsAsh, shareSpent, spendAcid, thinAcid, wholeAreaOf } from './acid.js';
import { COAT_SHARE, acidCoated, coatNear, gridable } from './grid.js';
import { acidMeltsIce, materialOf } from './materials.js';
import { physicsRandom } from './random.js';
import { burstSparks, consumeBodies } from '../toys/common.js';

// Liquid or Sand particle emitter
// Particle materials. radius is a share of the Brush / Shape Size slider (14px -> 4.2px water drops). label and emoji:
// how the game names it (the level editor's and the Select panel's lists of what a black hole eats).
// alwaysAwake keeps corrosive drops from falling asleep in a puddle and losing their bite.
export const FLUID_TYPES = {
    water: { label: 'Water', emoji: '💧', color: '#38bdf8', count: 3, radius: 0.3, restitution: 0.15, friction: 0.002, frictionStatic: 0, density: 0.7, frictionAir: 0.008 },
    sand: { label: 'Sand', emoji: '⏳', color: '#fbbf24', count: 4, radius: 0.26, restitution: 0.05, friction: 0.75, frictionStatic: 0.9, density: 1.6, frictionAir: 0.008 },
    acid: { label: 'Acid', emoji: '🧪', color: '#a3e635', count: 3, radius: 0.3, restitution: 0.1, friction: 0.002, frictionStatic: 0, density: 0.8, frictionAir: 0.008, alwaysAwake: true, corrosion: 1 },
    lava: { label: 'Lava', emoji: '🌋', color: '#f97316', count: 3, radius: 0.34, restitution: 0, friction: 0.35, frictionStatic: 0.5, density: 1.8, frictionAir: 0.04, alwaysAwake: true, corrosion: 1.7 },
    // What fires leave (physics/burning.js), and the brush paints: fine, light and grey. It drifts down slowly (thick
    // air for its weight: about 100 px a second at most), settles in drifts (it grips), and a fire's own rides its
    // plume and fades slowly. A thick layer smothers a fire a little.
    ash: { label: 'Ash', emoji: '🌫️', color: '#a8a29e', count: 4, radius: 0.2, restitution: 0.02, friction: 0.6, frictionStatic: 0.8, density: 0.5, frictionAir: 0.15 },
    // What sand and glass melt into in lava (physics/glassworks.js): thick (it drags and doesn't bounce), and
    // lighter than lava, so it floats on a pool of it. It sets into glass beads as it cools. Not on the brush.
    moltenGlass: { label: 'Molten glass', emoji: '🔶', color: '#fdba74', count: 3, radius: 0.3, restitution: 0, friction: 0.15, frictionStatic: 0.2, density: 1.5, frictionAir: 0.06, alwaysAwake: true },
    // What acid leaves of what it eats (physics/acid.js): grey-green grains that settle like sand and stay
    slag: { label: 'Slag', emoji: '🟫', color: '#7d8b6a', count: 4, radius: 0.23, restitution: 0.05, friction: 0.7, frictionStatic: 0.85, density: 1.4, frictionAir: 0.008 },
    // Fuels (physics/fuels.js): they heat, cook, light, burn down and go out, drop by drop. Oil is lighter than water
    // and slippery; tar, what burning rubber melts into, is thick and sticky (and kept awake: it holds on to what it
    // touches); gunpowder pours like sand.
    oil: { label: 'Oil', emoji: '🛢️', color: '#ca8a04', count: 3, radius: 0.3, restitution: 0.05, friction: 0.001, frictionStatic: 0, density: 0.55, frictionAir: 0.01, fuel: true },
    tar: { label: 'Tar', emoji: '🌑', color: '#18181b', count: 2, radius: 0.26, restitution: 0, friction: 0.9, frictionStatic: 1, density: 1.1, frictionAir: 0.02, fuel: true, alwaysAwake: true },
    powder: { label: 'Gunpowder', emoji: '💥', color: '#3f3f46', count: 4, radius: 0.26, restitution: 0.05, friction: 0.7, frictionStatic: 0.85, density: 1.2, frictionAir: 0.008, fuel: true },
    // Cinders: glowing grit of charcoal that burnt wood crumbles into when it is knocked, and the crumbs too small
    // to be embers (physics/burning.js). Light (charcoal is), gritty, and it heaps; it glows a while and turns to
    // ash. A fuel, so it burns by fuels.js's model, hundreds at a time. Not on the brush.
    cinder: { label: 'Cinders', emoji: '🔥', color: '#ea580c', count: 3, radius: 0.2, restitution: 0.05, friction: 0.65, frictionStatic: 0.85, density: 0.45, frictionAir: 0.02, fuel: true }
};

// What each kind the brush pours does (the hint under the brush's buttons)
export const FLUID_HINTS = {
    water: 'Puts fires out and soaks wood. Floats wood and ice.',
    sand: 'Heavy grains that pile up. Smothers fire.',
    acid: 'Runny. Eats metal fastest, fizzing hydrogen; paper, ice and balloons quickly; wood slowly, charring it black; coal and rubber hardly at all; glass and stone not at all. Sets gunpowder off after a second of fizzing. Each drop is used up by what it eats; water thins it and ash neutralises it.',
    lava: 'Thick and heavy. Melts what it touches and sets wood alight. A splash cools to stone in the open, a pool stays molten; water or acid turns it to stone at once.',
    ash: 'Light and grey: drifts down slowly and settles in drifts. A thick layer smothers a fire a little.',
    oil: 'Slippery, and floats on water. Lights from a flame and burns on top of water for half a minute. Water on burning oil makes it spit and spread; sand smothers it.',
    powder: 'Pours like sand. Lit, a trail burns along like a fuse and a heap goes up in a flash; packed in a closed box it bangs. Acid fizzes on it and sets it off. Wet, it won\'t light.'
};

// One drop (or grain) of a fluid kind, not yet in the world. While gravity is off it hangs still in thick air.
export function makeFluidDrop(x, y, kind, r, frictionAir = null) {
    const type = FLUID_TYPES[kind];
    const p = Bodies.circle(x, y, r, {
        restitution: type.restitution,
        friction: type.friction,
        frictionStatic: type.frictionStatic,
        density: REALISTIC_DENSITY * type.density,
        frictionAir: frictionAir !== null ? frictionAir : state.gravityEnabled ? type.frictionAir : 0.12,
        customMeta: type.fuel ? { color: type.color, isFluid: true, fluidKind: kind, radius: r, fuel: true } : { color: type.color, isFluid: true, fluidKind: kind, radius: r }
    });
    if (type.alwaysAwake) p.sleepThreshold = Infinity;
    recordPoseSnapshot(p);
    return p;
}

export function spawnFluidParticles(x, y) {
    const kind = FLUID_TYPES[state.fluidType] ? state.fluidType : 'water';
    const type = FLUID_TYPES[kind];
    const r = Math.max(2, state.brushSize * type.radius);
    const spread = Math.max(state.brushSize * 1.1, r * 4);
    const spawned = [];
    for (let i = 0; i < type.count; i++) {
        const ox = x + (physicsRandom() - 0.5) * spread;
        const oy = y + (physicsRandom() - 0.5) * spread;
        spawned.push(makeFluidDrop(ox, oy, kind, r));
    }
    if (spawned.length > 0) {
        worldAdd(spawned);
        state.actionHistory.push({ bodies: spawned, constraints: [] });
    }
}

// ---- Acid & lava -----------------------------------------------------
const BALLOON_POPS = 0.1; // share of a balloon eaten that pops it
const SPLASH = 2; // px a step: acid landing on a thing this fast or faster (a fall of 7 px) bites it in full

// How much of a splash a drop that just touched a thing is (collisions.js): acid that only jostles against it in
// a pool bites about as acid lying there does (soakStep), not as one landing on it. Lava splashes in full.
export function splashOf(drop, approach) {
    return drop.customMeta.fluidKind === 'acid' ? Math.min(1, Math.max(0, approach) / SPLASH) : 1;
}

// share: 1 for a splash, less for a drop that is just lying there (soakStep)
// at: where they touch (or null)
export function corrode(victim, drop, at, share = 1) {
    const meta = victim.customMeta || (victim.customMeta = {});
    if (meta.isFluid || meta.isJellyNode || meta.acidProof || meta.isArenaBound || meta.consumed || !(share > 0)) return;
    const kind = drop.customMeta.fluidKind;
    const type = FLUID_TYPES[kind];
    // A body with a material: lava heats it instead (physics/materials.js); acid eats some materials
    // faster than others (its acid), and glass and stone not at all
    const mat = materialOf(victim);
    if (mat && (kind === 'lava' || !mat.acid)) return;
    // Fixed things are safe (walls, the ground), except fixed pieces of a material acid eats: a wooden gate
    if (victim.isStatic && (!mat || meta.terrain)) return;
    // A splash eats up to 140 px² of a thing with no material (a material: its acid times that), so bigger things
    // take more hits: a 26 px block ~10, a long stroke ~35. A small thing takes at least 5 (a material: 5 times its
    // acid), so a chip goes faster than a block. Fragile things go faster (a crate: it is hollow), thinned acid
    // (mixFluids) slower. By its size before anything ate it, so it doesn't go faster as it shrinks.
    const acid = mat ? mat.acid : 1;
    const whole = wholeAreaOf(victim);
    const strength = kind === 'acid' ? drop.customMeta.strength || 1 : 1;
    const bite = share * (meta.fragile || 1) * acid * strength * type.corrosion / (5 * acid + whole / 140);
    const pt = at || victim.position;
    if (kind !== 'acid') {
        meta.melt = (meta.melt || 0) + bite;
    } else if (mat && mat.melts) {
        // Ice it melts into water, as salt does (materials.js), and the water then thins the acid
        acidMeltsIce(victim, bite, at);
        spendAcid(drop, victim, bite * whole);
    } else {
        // Acid fizzes, gives off fumes, shrinks what it eats and leaves slag as it goes, and is used up by what it
        // eats (physics/acid.js). A balloon pops once it is eaten a little. Of TNT it eats only the coating
        // (grid.js coatNear).
        const before = meta.melt || 0;
        let eats = bite;
        if (acidCoated(victim)) {
            const cells = victim._grid || gridable(victim);
            if (cells ? !coatNear(victim, pt.x, pt.y) : before >= COAT_SHARE) return;
            if (!cells) eats = Math.min(bite, COAT_SHARE - before);
        }
        meta.melt = before + eats;
        acidBite(victim, Math.min(1, meta.melt) - Math.min(1, before), pt, drop);
        if (mat && mat.pops && meta.melt >= BALLOON_POPS) state.pendingPop.add(victim);
    }
    if (share >= 1 || Math.random() < share) {
        burstSparks(pt.x, pt.y, 2, kind === 'lava' ? ['#fdba74', '#fde047'] : ['#d9f99d', '#a3e635'], 2);
        playHiss();
    }
    if (meta.melt >= 1) state.pendingDissolve.add(victim);
    // Each splash of lava uses up some of it
    if (kind === 'lava' && physicsRandom() < share * 0.08) state.pendingDissolve.add(drop);
}

// ---- Acid at rest ----------------------------------------------------
const SOAK_EVERY = 8; // steps between passes
const SOAK = 0.12; // of a splash, each pass, for every drop lying against a thing

// A splash bites once, as it lands (collisions.js). Acid lying against a thing keeps eating it, slowly: a
// block at the bottom of a pool goes on dissolving, and a puddle against a wooden gate is through it in a
// few seconds. (Lava too, on things with no material; a material it heats instead.)
export function soakStep() {
    if (state.stepCounter % SOAK_EVERY !== 0 || !state.gravityEnabled || !anyCorrosive()) return;
    soaked.clear();
    eachContact(soakPair);
}

// The drops that have bitten each thing this pass: a drop bites a thing once a pass, however many of its parts it
// touches (a thing remade from its cells is made of many: material grid stage 5d)
const soaked = new Map();
function soakedYet(drop, b) {
    let by = soaked.get(b);
    if (!by) soaked.set(b, (by = new Set()));
    if (by.has(drop)) return true;
    by.add(drop);
    return false;
}

// Is there a drop of acid or lava in the world? Without one a pass does nothing (soakPair: only those eat, and
// only acid mixes), and the contacts needn't be gone over: a pile has thousands
function anyCorrosive() {
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        const kind = all[i].customMeta && all[i].customMeta.fluidKind;
        if (kind && FLUID_TYPES[kind] && FLUID_TYPES[kind].corrosion) return true;
    }
    return false;
}

function soakPair(a, b, contact) {
    const ka = a.customMeta && a.customMeta.fluidKind;
    const kb = b.customMeta && b.customMeta.fluidKind;
    if (ka && kb) {
        // Acid and water lying side by side go on mixing where they meet; what acid has eaten spreads through it
        if (ka !== kb) mixFluids(a, b, THIN_AT_REST);
        else if (ka === 'acid' && !a.customMeta.consumed && !b.customMeta.consumed) shareSpent(a, b);
        return;
    }
    if (!ka && !kb) return;
    const drop = ka ? a : b;
    if (!FLUID_TYPES[ka || kb].corrosion || drop.customMeta.consumed) return;
    const victim = ka ? b : a;
    if (soakedYet(drop, victim.parent || victim)) return;
    corrode(victim, drop, contact.point, SOAK);
}

// ---- Acid in water ---------------------------------------------------
const THIN_CHANCE = 0.5; // that a drop of water thins the drop of acid it runs into
const THIN_AT_REST = 0.1; // and each pass of soakStep, while the two lie against each other

// Two drops of different liquids met. Water thins acid by steps: the drop of water turns a little sour (it can't
// thin any more acid) and the acid is half as strong, and half as much, each time; the third drop of water leaves
// sour water (physics/acid.js thinAcid). So a splash of acid is lost in a pond, and a cup of water barely weakens
// a pool of acid. Ash, which is alkaline, fizzes away in acid and uses some of it up (acidMeetsAsh).
export function mixFluids(a, b, chance = THIN_CHANCE) {
    const acid = a.customMeta.fluidKind === 'acid' ? a : b.customMeta.fluidKind === 'acid' ? b : null;
    const other = acid === a ? b : a;
    if (!acid) return;
    if (other.customMeta.fluidKind === 'ash') {
        if (acid.customMeta.consumed || other.customMeta.consumed || state.pendingDissolve.has(other) || physicsRandom() > chance) return;
        acidMeetsAsh(acid, other);
        if (Math.random() < 0.3) playHiss();
        return;
    }
    if (other.customMeta.fluidKind !== 'water' || other.customMeta.sour) return;
    if (acid.customMeta.thinned || other.customMeta.thinned || physicsRandom() > chance) return;
    other.customMeta.thinned = true;
    state.pendingDissolve.add(other);
    if (thinAcid(acid)) {
        acid.customMeta.thinned = true;
        state.pendingDissolve.add(acid);
    }
}

// The drop of sour water a thinned drop turns into, moving the way it was
function sourWater(drop) {
    const r = drop.circleRadius || 4;
    const d = makeFluidDrop(drop.position.x, drop.position.y, 'water', r, drop.frictionAir);
    Object.assign(d.customMeta, { sour: true, derived: true, wasConsumed: true });
    Body.setVelocity(d, { x: drop.velocity.x, y: drop.velocity.y });
    return d;
}

export function processDissolves() {
    const list = [...state.pendingDissolve];
    state.pendingDissolve.clear();
    const melted = list.filter(b => !(b.customMeta && b.customMeta.isFluid));
    const slag = [];
    melted.forEach(b => {
        burstSparks(b.position.x, b.position.y, 18, ['#d9f99d', '#a3e635', '#fde047', '#71717a'], 3);
        slag.push(...acidGone(b)); // (what acid ate through leaves the last of its slag and fumes)
    });
    if (melted.length > 0) playFxNote('G3', 0.35, 100);
    // Thinned drops are replaced, not changed, so Rewind and Retry bring the acid and the water back
    const thinned = list.filter(b => b.customMeta && b.customMeta.thinned);
    const sour = [];
    thinned.forEach(b => {
        b.customMeta.thinned = false;
        if (!b.customMeta.consumed) sour.push(sourWater(b));
    });
    consumeBodies(list, true);
    if (sour.length > 0) worldAdd(sour);
    if (slag.length > 0) worldAdd(slag);
}

// Solid materials' own ways in heat, and paper (docs/fire-and-materials.md: stage 3 for metal, stone and coal;
// paper from stage 4). materials.js runs the heat and fire model and calls in here:
// - Metal weakens as it heats, as steel does: it keeps half its strength at about 600 °C and a tenth at 800. A hot
//   beam with a load on it gives way where nothing holds it up under the load: it is cut across there and hinged
//   at its top, so it folds (burning.js cutAcross). Joints and ropes on hot metal stretch (their Box2D joints go
//   soft), and a black hole tears hot metal from further out (toys/wells.js). It cools fast in water. Metal that
//   acid has etched is weak the same way, by how deep its pits are (etch-effects.js): cold, it folds under a load
//   at that, and its joints stretch.
// - Stone cracks when it is hot and water hits it (thermal shock): enough drops at once split it into pieces
//   (fracture.js cells), with a crack and sparks. A big piece, still hot, can crack again.
// - (Coal spits as it burns: now and then a pop throws a spark. Sparks are physics/sparks.js's.)
// - Paper soaks water: wet, it keeps a small share of its strength, so it tears under its own weight where it
//   spans a gap, under a load and from a light blow, and joints on it stretch. (Wet, it won't light: materials.js.)
// Everything that moves things or warms them draws on physicsRandom, so the fire lab's scenes repeat.
import { playBurst, playFxNote } from '../audio/audio.js';
import { Body, Composite, Constraint, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { burstSparks } from '../toys/common.js';
import { FIRM_HERTZ, tuneJoint } from './box2d/joints.js';
import { along, cutAcross, pointAlong, spanOf, strokeAt, swapIn } from './burning.js';
import { etchGripSync, etchSpot, etchStrength } from './etch-effects.js';
import { fractureBody } from './fracture.js';
import { thicknessOf, upward } from './heat.js';
import { MATERIALS, applyMaterial, steam } from './materials.js';
import { pointInBody } from './queries.js';
import { physicsRandom } from './random.js';

// ---- Strength in heat and water ----------------------------------------------------------------------------
// Steel's strength by temperature, as a share of its strength cold: [heat, share] (heat 1 is about 1,000 °C; the
// yield strength of structural steel in a fire, as engineers reckon it)
const STEEL = [[0.4, 1], [0.5, 0.78], [0.6, 0.47], [0.7, 0.23], [0.8, 0.11], [0.9, 0.06], [1, 0.04], [1.2, 0.02]];

function steel(heat) {
    if (heat <= STEEL[0][0]) return 1;
    for (let i = 1; i < STEEL.length; i++) {
        const [h1, s1] = STEEL[i];
        if (heat <= h1) {
            const [h0, s0] = STEEL[i - 1];
            return s0 + ((s1 - s0) * (heat - h0)) / (h1 - h0);
        }
    }
    return STEEL[STEEL.length - 1][1];
}

// How strong b is now, as a share of its strength cold and dry: metal (weakens) by its heat and by how far acid has
// etched it (etch-effects.js), paper (wetStrength) by how wet it is; everything else 1
export function strengthOf(b) {
    const meta = b && b.customMeta;
    const mat = meta && meta.material ? MATERIALS[meta.material] : null;
    if (!mat) return 1;
    if (mat.weakens) return steel(meta.heat || 0) * etchStrength(b);
    if (mat.wetStrength && meta.wet > 0) return 1 - (1 - mat.wetStrength) * Math.min(1, meta.wet);
    return 1;
}

// ---- Giving way under a load -------------------------------------------------------------------------------
const WEAK = 0.6; // only a thing weaker than this share of its strength gives way: cold metal and dry paper hold
// whatever the game can put on them (dry paper is licence: it is card for drawing with)
const GIVE_EVERY = 3; // ticks between looks at whether a weak thing gives way, staggered by its id
const GIVE_ASPECT = 4; // a beam is at least this many times as long as it is thick
const HELD_UNDER = 4; // px under it where something that holds it up is looked for
const HOT_FOLD = 0.4; // heat (1 is about 1,000 °C) from which metal that folds is glowing: below it, it is etched metal
const WET_SAGS = 0.3; // wetter than this, paper's own weight counts (it sags and tears where it spans a gap)

// Is there something right under p (against gravity), within the thickness of the thing there and a little
// more: something it lies on, which holds it up there?
function heldAt(b, p, thick, all) {
    const up = upward();
    if (!up) return true; // (no gravity: no weight)
    const d = thick / 2 + HELD_UNDER;
    const q = up.vertical ? { x: p.x, y: p.y - up.up * d } : { x: p.x - up.up * d, y: p.y };
    for (let i = 0; i < all.length; i++) {
        const o = all[i];
        if (o === b || !o.customMeta || o.customMeta.consumed || o.customMeta.isFluid) continue;
        if (pointInBody(o, q)) return true;
    }
    return false;
}

// The upper of two points (against gravity)
function upper(p, q) {
    const up = upward();
    if (!up) return p;
    const at = v => (up.vertical ? v.y : v.x) * up.up;
    return at(q) > at(p) ? q : p;
}

// Each body with a material, each tick (materials.js): stone's stress from water eases, and a weak beam gives way
// under its load. load: the mass lying on it; lx, ly: where the heaviest of that lies; all: the bodies this tick;
// consume: materials.js's way of taking a body out. Returns true when b gave way (it is out of the world then).
export function solidTick(b, meta, load, lx, ly, tick, all, consume) {
    if (meta.shocked > 0) meta.shocked = Math.max(0, meta.shocked - SHOCK_EASES);
    const mat = MATERIALS[meta.material];
    if (!mat || !mat.yields || b.isStatic || meta.burning || (tick + b.id) % GIVE_EVERY !== 0) return false;
    if (!(load > 0) && !(mat.wetStrength && meta.wet > WET_SAGS)) return false;
    const s = strengthOf(b);
    if (s >= WEAK) return false;
    // A beam holds a load across its middle of 4 x yields x thickness² / length, by its strength now (as charred
    // wood does, burning.js snapUnderLoad): a 300x12 metal beam 173 cold, 81 at 600 °C, 19 at 800
    const span = spanOf(b, meta, thicknessOf(b) * GIVE_ASPECT);
    if (!span) return false;
    const length = span.hi - span.lo;
    if (length < GIVE_ASPECT * span.thick) return false;
    const holds = (4 * mat.yields * span.thick * span.thick * s) / length;
    if (load + b.mass / 2 <= holds) return false;
    // Where the load lies, or where acid has eaten deepest when that is what made it weak (it gives way there)
    const at = etchSpot(b, meta) || (load > 0 ? { x: lx, y: ly } : b.position);
    const sAt = Math.max(span.lo + span.thick, Math.min(span.hi - span.thick, along(span, at)));
    const p = span.pts ? strokeAt(span.pts, sAt) : pointAlong(b, span, sAt);
    if (heldAt(b, p, span.thick, all)) return false;
    const torn = !!mat.wetStrength;
    const tilt = torn ? (physicsRandom() - 0.5) * 0.6 : 0;
    const cut = cutAcross(b, span, [sAt], span.pts ? 0 : tilt, true);
    if (!cut) return false;
    // (the pieces of a stroke are made as plain strokes: they are given its material again)
    if (span.pts) {
        cut.pieces.forEach(piece => {
            applyMaterial(piece, meta.material);
            piece.customMeta.color = meta.color;
        });
    }
    swapIn(b, cut.pieces, cut.pins, false, consume);
    if (torn) {
        // Wet paper tears apart
        burstSparks(p.x, p.y, 6, ['#e7e5e4', '#d6d3d1', '#a8a29e'], 1.5);
        playBurst('tear');
    } else {
        // Hot metal folds where it gave way: the two halves hinged at the top of the cut (soft, as joints on hot
        // metal are: softenJoints)
        const [a, z] = cut.pieces;
        const hinge = upper(cut.pins[0][0], cut.pins[0][1]);
        worldAdd(Constraint.create({
            bodyA: a, pointA: { x: hinge.x - a.position.x, y: hinge.y - a.position.y },
            bodyB: z, pointB: { x: hinge.x - z.position.x, y: hinge.y - z.position.y },
            length: 0, stiffness: 1, damping: 0,
            customMeta: { jointType: 'chain', hidden: true, hotHinge: true }
        }));
        // (cold, etched metal gives way in a spray of grey and acid green)
        const hot = (meta.heat || 0) > HOT_FOLD;
        burstSparks(p.x, p.y, 8, hot ? ['#fde047', '#fb923c', '#7c2d12'] : ['#d9f99d', '#a3e635', '#94a3b8'], 2);
        playFxNote('E2', 0.4, 90);
    }
    return true;
}

// ---- Joints on hot metal and wet paper stretch ---------------------------------------------------------------
const JOINTS_EVERY = 5; // ticks between looks at the joints
const SOFTEST = 0.6; // Hz: the softest a joint goes (it gives about 30 px under its load's weight, slowly)
const softened = new Set(); // joints made soft: they are made firm again when their ends have cooled or dried

// How firmly a joint holds with its weaker end this strong: firm up to about 500 °C, soft as a spring by cherry red
function hertzFor(s) {
    return s >= 1 ? FIRM_HERTZ : Math.max(SOFTEST, FIRM_HERTZ * s * s * s);
}

function softenJoints() {
    const joints = Composite.allConstraints(world);
    let soft = null;
    for (let i = 0; i < joints.length; i++) {
        const c = joints[i];
        if ((c.bodyA && c.bodyA.customMeta && c.bodyA.customMeta.consumed) || (c.bodyB && c.bodyB.customMeta && c.bodyB.customMeta.consumed)) continue;
        const s = Math.min(strengthOf(c.bodyA), strengthOf(c.bodyB));
        if (s >= 1) continue;
        tuneJoint(c, hertzFor(s));
        softened.add(c);
        (soft || (soft = new Set())).add(c);
    }
    if (softened.size === 0) return;
    // Firm again what has cooled. Only a joint still in the world: one gone (the world cleared, a level left, a
    // body consumed) keeps a record of a Box2D joint whose id Box2D may have given to a new joint since, which this
    // would retune
    const live = softened.size > 0 ? new Set(joints) : null;
    softened.forEach(c => {
        if (soft && soft.has(c)) return;
        if (live.has(c)) tuneJoint(c, FIRM_HERTZ);
        softened.delete(c);
    });
}

// ---- Stone: thermal shock -------------------------------------------------------------------------------------
const SHOCK_EASES = 0.02; // stress lost a tick: water has to come fast, a drop now and then doesn't crack it
const CRACK_LEAST = 500; // px²: a smaller stone doesn't crack (it cools through at once)
const CRACK_GENS = 3; // pieces of pieces of pieces...
const cracking = new Map(); // stone -> where the water hit that cracks it (cracked at the end of the tick)

// Drops at once it takes to crack a hot stone: 4 for a 40x40 block, 9 for a 60x60, 16 at most
function dropsToCrack(b) {
    return Math.max(3, Math.min(16, b.area / 400));
}

// A drop of water on a hot stone (materials.js touchWater): the outside cools and shrinks round the hot inside,
// and enough of it at once cracks the stone
export function quenchShock(b, meta, water) {
    if (b.isStatic || meta.terrain || meta.obsidian || meta.crust) return;
    meta.shocked = (meta.shocked || 0) + 1 / dropsToCrack(b);
    if (meta.shocked >= 1 && b.area >= CRACK_LEAST && (meta.gen || 0) < CRACK_GENS && !cracking.has(b)) {
        cracking.set(b, { x: water.position.x, y: water.position.y });
    }
}

function crackStones() {
    cracking.forEach((at, b) => {
        const meta = b.customMeta;
        if (!meta || meta.consumed) return;
        const count = Math.max(2, Math.min(5, Math.round(b.area / 900)));
        const heat = meta.heat || 0;
        const pieces = fractureBody(b, at, { x: 0, y: 1 }, { count });
        pieces.forEach(p => {
            const m = p.customMeta;
            m.shocked = 0;
            m.heat = heat * 0.9;
            // The pieces jump apart a little: the crack lets go of the stress
            const dx = p.position.x - b.position.x;
            const dy = p.position.y - b.position.y;
            const d = Math.hypot(dx, dy) || 1;
            const kick = 0.6 + physicsRandom() * 0.8;
            Body.setVelocity(p, { x: p.velocity.x + (dx / d) * kick, y: p.velocity.y + (dy / d) * kick });
        });
        if (pieces.length > 0) {
            burstSparks(at.x, at.y, 10, ['#fff7ed', '#fde68a', '#fb923c'], 4);
            steamAt(at.x, at.y, 6);
            playBurst('crack');
        }
    });
    cracking.clear();
}

// ---- Clearing ----------------------------------------------------------------------------------------------------
// (a level's Retry, a cleared canvas, Rewind: materials.js)
export function clearSolids() {
    cracking.clear();
}

// ---- The tick's end ---------------------------------------------------------------------------------------------
// After the materials step (materials.js): stones that cracked break, joints soften or firm up, etched metal's grip
// is put right
export function stepSolids(all, tick) {
    etchGripSync(); // (etched metal's grip follows how much is etched, which Rewind can change)
    if (cracking.size > 0) crackStones();
    if (tick % JOINTS_EVERY === 0) softenJoints();
}

// ---- Paper: a blow tears it wet ----------------------------------------------------------------------------------
const WET_TEAR = 2.5; // impact energy that tears a 5 px sheet of soaked paper (thicker takes more)

// A blow of this energy on paper (materials.js materialImpact): wet, it tears
export function wetBlow(b, meta, mat, energy, at) {
    if (!(meta.wet > WET_SAGS) || meta.shard) return;
    if (energy > (WET_TEAR * thicknessOf(b)) / 5 / Math.max(0.2, meta.wet)) state.pendingShatter.set(b, at);
}

// ---- Small helpers -----------------------------------------------------------------------------------------------
// (the steam goes into the gas, as all steam does: materials.js steam, physics/gas.js)
function steamAt(x, y, count) {
    steam(x, y, count);
}

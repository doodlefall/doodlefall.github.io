// What acid does to what it eats (docs/fire-and-materials.md, stage 4). fluids.js decides how fast a thing is
// eaten (corrode: its melt goes from 0 to 1); here, as it goes, the thing
//   - fizzes and gives off fumes (pale, harmless, gone in seconds: physics/gas.js), or hydrogen from metal,
//   - shrinks, down to a fifth of its area, before the last of it goes (fixed things keep their size),
//   - and leaves slag: grey-green grains (fluids.js FLUID_TYPES.slag) that settle like sand and stay, a grain for
//     every SLAG_GRAIN px² eaten, by its material. Wood blackens first, as it does in strong acid.
// A drop of acid is used up by what it eats: it goes once it has eaten its share (EATS: eats). Water thins it by
// steps and ash uses it up (fluids.js mixFluids). Stone and glass it doesn't touch (their acid is 0); ice it melts
// into water (fluids.js). Rewind and Retry put back how far each thing was eaten, and how much of each drop is used
// up and how strong it is.
import { worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { scaleBody } from './burning.js';
import { makeFluidDrop } from './fluids.js';
import { etchAt, etches, pitsSnapshot, resetEtch, restorePits, setEtchingMaterials } from './etch.js';
import { etchShape, etchShapeRestore, etchShapeSnapshot } from './etch-shape.js';
import { emitGas } from './gas.js';
import { physicsRandom } from './random.js';

// By material (no material: plain): px² of it a drop of acid eats before it is used up (a drop is about 55 px²:
// metal uses acid up fastest, as it does in life: it turns into metal salts and hydrogen); fumes it gives off, by
// area eaten (metal gives hydrogen); slag it leaves
const EATS = {
    wood: { eats: 100, fumes: 1, slag: 0.5, blackens: true },
    paper: { eats: 100, fumes: 1, slag: 0.3, blackens: true },
    coal: { eats: 100, fumes: 0.8, slag: 0.8 },
    charcoal: { eats: 100, fumes: 0.6, slag: 0.4 },
    rubber: { eats: 100, fumes: 1.2, slag: 0.6 },
    metal: { eats: 30, hydrogen: true, slag: 1.2, etches: true }, // (metal salts; it is eaten spot by spot: etch.js)
    ice: { eats: 150 }, // (it melts into water: fluids.js)
    tnt: { eats: 100, fumes: 1.4, slag: 0.5 },
    balloon: { eats: 100, fumes: 0.6, slag: 0.1 },
    plain: { eats: 450, fumes: 1, slag: 0.7 }
};
const FUMES_PER_AREA = 0.02; // a 40x40 block of wood gives 32 in all
const HYDROGEN_PER_AREA = 0.08; // a 40x40 block of metal gives 128, a pool of 24 drops eats about half of one: a
// cupful pops
const BLACKENS = 10; // wood is black once a tenth of it is eaten
const SHRINKS_TO = 0.2; // share of its area left when it is eaten through (then it goes)
const SHRINK_STEP = 0.08; // it is made smaller once it is due to lose this share of its width (each change builds
// its Box2D body again)
const SHRINKS_AT_ONCE = 6; // things made smaller in one step at most
const SLAG_GRAIN = 260; // px² eaten (by the material's slag) for each grain: a 40x40 block of metal leaves 7
const SLAG_R = 3.2; // px (sand's are 3.6)
const SLAG_CAP = 160; // grains of slag in the world at most
const SLAG_AT_ONCE = 4; // grains a thing leaves in one step at most (the rest later)

const eaten = new Set(); // everything acid has bitten since the scene began (for Rewind and Retry)
const spending = new Set(); // every drop of acid that has eaten something (for Rewind and Retry)
const bitten = new Map(); // bitten this step -> where
let slag = []; // the grains made (counted for the cap)

const kindOf = meta => EATS[meta.material] || EATS.plain;
setEtchingMaterials(Object.keys(EATS).filter(k => EATS[k].etches));

// The drop of acid ate area px² of b: it goes once it has eaten its share (b null: area is the share itself)
export function spendAcid(drop, b, area) {
    const m = drop.customMeta;
    m.spent = (m.spent || 0) + (b ? area / kindOf(b.customMeta).eats : area);
    spending.add(drop);
    if (m.spent >= 1) state.pendingDissolve.add(drop);
}

const WEAKEST = 0.25; // acid thinned weaker than this is sour water (fluids.js mixFluids)
const ASH_NEUTRALISES = 0.25; // share of a drop of acid a grain of ash uses up

// A drop of water thinned this drop of acid (fluids.js mixFluids): it is half as strong (it eats half as fast) and
// half of what was left of it went into the water. True once it is too weak to be acid: it turns to sour water.
export function thinAcid(drop) {
    const m = drop.customMeta;
    m.strength = (m.strength || 1) / 2;
    m.spent = 1 - (1 - (m.spent || 0)) / 2;
    spending.add(drop);
    return m.strength < WEAKEST;
}

// A grain of ash met a drop of acid: ash is alkaline, so the two fizz, the grain goes and some of the acid is used up
export function acidMeetsAsh(drop, grain) {
    state.pendingDissolve.add(grain);
    spendAcid(drop, null, ASH_NEUTRALISES);
    fizz(grain.position, 4);
}

function fizz(at, n) {
    for (let k = 0; k < n && state.particles.length < 600; k++) {
        state.particles.push({
            x: at.x + (Math.random() - 0.5) * 8, y: at.y, vx: (Math.random() - 0.5) * 0.4, vy: -0.4 - Math.random() * 0.6,
            life: 0.7, color: 'rgba(236, 252, 203, 0.8)', size: 1.6, decay: 0.04
        });
    }
}

// share of b eaten just now, by the drop of acid touching it at `at` (fluids.js corrode)
export function acidBite(b, share, at, drop) {
    if (!(share > 0)) return;
    const meta = b.customMeta;
    const kind = kindOf(meta);
    const shrunk = meta.shrunk || 1;
    const area = (share * b.area) / (shrunk * shrunk * (meta.fragile || 1)); // (of it whole; a fragile thing, a crate,
    // is hollow: there is less of it to eat)
    eaten.add(b);
    spendAcid(drop, b, area);
    if (kind.hydrogen) emitGas('hydrogen', at.x, at.y, area * HYDROGEN_PER_AREA);
    else emitGas('fumes', at.x, at.y, area * FUMES_PER_AREA * kind.fumes);
    if (kind.blackens) meta.blackened = Math.min(1, (meta.blackened || 0) + share * BLACKENS);
    meta.slagDue = (meta.slagDue || 0) + (area * kind.slag) / SLAG_GRAIN;
    if (kind.etches && etches(b)) etchAt(b, at, drop.position, area);
    bitten.set(b, { x: at.x, y: at.y });
    fizz(at, 2); // (a few bubbles rising off it)
}

// Fixed things (walls, the ground), a car's parts, jelly and the golden ball keep their size
function shrinkable(b, meta) {
    return !b.isStatic && !meta.terrain && !meta.carWheel && !meta.carLook && !meta.isJellyNode && !meta.isHero;
}

function roomForSlag() {
    if (slag.length > SLAG_CAP / 2) slag = slag.filter(s => !s.customMeta.consumed);
    return SLAG_CAP - slag.length;
}

function makeSlag(x, y, out) {
    const grain = makeFluidDrop(x, y, 'slag', SLAG_R);
    grain.customMeta.derived = true;
    grain.customMeta.wasConsumed = true;
    out.push(grain);
    slag.push(grain);
}

// Each step, after the acid has bitten (loop.js): the slag owed, and things made smaller
export function flushAcid() {
    if (bitten.size === 0) return;
    const fresh = [];
    let shrinks = 0;
    bitten.forEach((at, b) => {
        const meta = b.customMeta;
        if (meta.consumed) return; // (eaten through: acidGone)
        // Its slag, where the acid is
        for (let n = 0; n < SLAG_AT_ONCE && meta.slagDue >= 1 && roomForSlag() > 0; n++) {
            meta.slagDue -= 1;
            const dx = at.x - b.position.x;
            const dy = at.y - b.position.y;
            const d = Math.hypot(dx, dy) || 1;
            makeSlag(at.x + (dx / d) * SLAG_R + (physicsRandom() - 0.5) * 4, at.y + (dy / d) * SLAG_R + (physicsRandom() - 0.5) * 4, fresh);
        }
        // Worn away where it is wet (etch-shape.js), or else smaller all over, by how much is eaten
        if (etches(b) && etchShape(b)) return;
        if (!shrinkable(b, meta) || shrinks >= SHRINKS_AT_ONCE) return;
        const now = meta.shrunk || 1;
        const want = Math.sqrt(1 - (1 - SHRINKS_TO) * Math.min(1, meta.melt || 0));
        if (want > now * (1 - SHRINK_STEP)) return;
        scaleBody(b, want / now);
        meta.shrunk = want;
        shrinks++;
    });
    bitten.clear();
    if (fresh.length > 0) worldAdd(fresh);
}

// b is eaten through (fluids.js processDissolves): the last of it goes to fumes (or hydrogen) and slag, across
// where it was. Returns the grains, for the caller to put in the world.
export function acidGone(b) {
    if (!eaten.has(b)) return [];
    const meta = b.customMeta;
    const kind = kindOf(meta);
    const left = b.area / (meta.fragile || 1); // (what is left of it: all of it, for a fixed thing)
    if (kind.hydrogen) emitGas('hydrogen', b.position.x, b.position.y, left * HYDROGEN_PER_AREA);
    else emitGas('fumes', b.position.x, b.position.y, left * FUMES_PER_AREA * kind.fumes);
    let due = (meta.slagDue || 0) + (left * kind.slag) / SLAG_GRAIN;
    meta.slagDue = 0;
    const out = [];
    const bb = b.bounds;
    while (due > 0 && roomForSlag() > 0 && out.length < 12) {
        if (due < 1 && physicsRandom() >= due) break;
        due -= 1;
        const x = bb.min.x + (bb.max.x - bb.min.x) * (0.2 + 0.6 * physicsRandom());
        const y = bb.min.y + (bb.max.y - bb.min.y) * (0.2 + 0.6 * physicsRandom());
        makeSlag(x, y, out);
    }
    return out;
}

// ---- Rewind and Retry ---------------------------------------------------------------------------------------
// How far each thing acid has bitten was eaten at this moment (its size too, for things with no material:
// materials.js keeps the size of the rest)
// and how much of each drop was used up
export function acidSnapshot() {
    if (eaten.size === 0 && spending.size === 0) return null;
    const out = [];
    eaten.forEach(b => {
        const m = b.customMeta;
        out.push([b, m.melt || 0, m.shrunk || 1, m.blackened || 0, m.slagDue || 0, pitsSnapshot(b), etchShapeSnapshot(b)]);
    });
    spending.forEach(d => out.push([d, d.customMeta.spent || 0, d.customMeta.strength || 1]));
    return out;
}

export function restoreAcid(snap) {
    bitten.clear();
    if (eaten.size === 0 && spending.size === 0) return;
    const then = new Map();
    if (snap) snap.forEach(row => then.set(row[0], row));
    spending.forEach(d => {
        const [, spent, strength] = then.get(d) || [d, 0, 1]; // (not used or thinned yet then: whole again)
        d.customMeta.spent = spent;
        d.customMeta.strength = strength;
    });
    eaten.forEach(b => {
        const m = b.customMeta;
        // (not bitten yet then: whole again)
        const [, melt, shrunk, blackened, slagDue, pits, shape] = then.get(b) || [b, 0, 1, 0, 0, null, null];
        m.melt = melt;
        restorePits(b, pits);
        etchShapeRestore(b, shape);
        m.blackened = blackened;
        m.slagDue = slagDue;
        const now = m.shrunk || 1;
        if (!m.material && Math.abs(now - shrunk) > 1e-6) {
            scaleBody(b, shrunk / now);
            m.shrunk = shrunk;
        }
    });
}

// Nothing eaten (a level's Retry: things are whole again, materials.js resets their size; a cleared canvas)
export function resetAcid() {
    eaten.forEach(b => {
        const m = b.customMeta;
        m.melt = 0;
        m.blackened = 0;
        m.slagDue = 0;
    });
    spending.forEach(d => {
        d.customMeta.spent = 0;
        d.customMeta.strength = 1;
    });
    eaten.forEach(b => etchShapeRestore(b, null));
    resetEtch();
    eaten.clear();
    spending.clear();
    bitten.clear();
    slag = [];
}

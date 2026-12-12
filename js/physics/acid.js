// What acid does to what it eats (docs/fire-and-materials.md, stage 4). fluids.js decides how fast a thing is
// eaten (corrode: its melt goes from 0 to 1); here, as it goes, the thing
//   - fizzes and gives off fumes (pale, harmless, gone in seconds: physics/gas.js), or hydrogen from metal,
//   - shrinks, down to a fifth of its area, before the last of it goes (fixed things keep their size),
//   - and leaves slag: grey-green grains (fluids.js FLUID_TYPES.slag) that settle like sand and stay, a grain for
//     every SLAG_GRAIN px² eaten, by its material. Wood blackens first, as it does in strong acid.
// Stone and glass it doesn't touch (their acid is 0). Rewind and Retry put back how far each thing was eaten.
import { worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { scaleBody } from './burning.js';
import { makeFluidDrop } from './fluids.js';
import { emitGas } from './gas.js';
import { physicsRandom } from './random.js';

// By material (no material: plain): fumes it gives off, by area eaten (metal gives hydrogen); slag it leaves
const EATS = {
    wood: { fumes: 1, slag: 0.5, blackens: true },
    coal: { fumes: 0.8, slag: 0.8 },
    charcoal: { fumes: 0.6, slag: 0.4 },
    rubber: { fumes: 1.2, slag: 0.6 },
    metal: { hydrogen: true, slag: 1.2 }, // (metal salts)
    ice: { fumes: 0.15, slag: 0 }, // (it only thins the acid)
    tnt: { fumes: 1.4, slag: 0.5 },
    balloon: { fumes: 0.6, slag: 0.1 },
    plain: { fumes: 1, slag: 0.7 }
};
const FUMES_PER_AREA = 0.02; // a 40x40 block of wood gives 32 in all
const HYDROGEN_PER_AREA = 0.035; // a 40x40 block of metal gives 56: a cupful pops
const BLACKENS = 3; // wood is black once a third of it is eaten
const SHRINKS_TO = 0.2; // share of its area left when it is eaten through (then it goes)
const SHRINK_STEP = 0.08; // it is made smaller once it is due to lose this share of its width (each change builds
// its Box2D body again)
const SHRINKS_AT_ONCE = 6; // things made smaller in one step at most
const SLAG_GRAIN = 260; // px² eaten (by the material's slag) for each grain: a 40x40 block of metal leaves 7
const SLAG_R = 3.2; // px (sand's are 3.6)
const SLAG_CAP = 160; // grains of slag in the world at most
const SLAG_AT_ONCE = 4; // grains a thing leaves in one step at most (the rest later)

const eaten = new Set(); // everything acid has bitten since the scene began (for Rewind and Retry)
const bitten = new Map(); // bitten this step -> where
let slag = []; // the grains made (counted for the cap)

const kindOf = meta => EATS[meta.material] || EATS.plain;

// share of b eaten just now, by acid touching it at `at` (fluids.js corrode)
export function acidBite(b, share, at) {
    if (!(share > 0)) return;
    const meta = b.customMeta;
    const kind = kindOf(meta);
    const shrunk = meta.shrunk || 1;
    const area = (share * b.area) / (shrunk * shrunk); // (of it whole)
    eaten.add(b);
    if (kind.hydrogen) emitGas('hydrogen', at.x, at.y, area * HYDROGEN_PER_AREA);
    else emitGas('fumes', at.x, at.y, area * FUMES_PER_AREA * kind.fumes);
    if (kind.blackens) meta.blackened = Math.min(1, (meta.blackened || 0) + share * BLACKENS);
    meta.slagDue = (meta.slagDue || 0) + (area * kind.slag) / SLAG_GRAIN;
    bitten.set(b, { x: at.x, y: at.y });
    // A fizz: a few bubbles rising off it
    for (let n = 0; n < 2 && state.particles.length < 600; n++) {
        state.particles.push({
            x: at.x + (Math.random() - 0.5) * 8, y: at.y, vx: (Math.random() - 0.5) * 0.4, vy: -0.4 - Math.random() * 0.6,
            life: 0.7, color: 'rgba(236, 252, 203, 0.8)', size: 1.6, decay: 0.04
        });
    }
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
        // Smaller, by how much is eaten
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
    const left = b.area; // (what is left of it: all of it, for a fixed thing)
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
export function acidSnapshot() {
    if (eaten.size === 0) return null;
    const out = [];
    eaten.forEach(b => {
        const m = b.customMeta;
        out.push([b, m.melt || 0, m.shrunk || 1, m.blackened || 0, m.slagDue || 0]);
    });
    return out;
}

export function restoreAcid(snap) {
    bitten.clear();
    if (eaten.size === 0) return;
    const then = new Map();
    if (snap) snap.forEach(row => then.set(row[0], row));
    eaten.forEach(b => {
        const m = b.customMeta;
        // (not bitten yet then: whole again)
        const [, melt, shrunk, blackened, slagDue] = then.get(b) || [b, 0, 1, 0, 0];
        m.melt = melt;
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
    eaten.clear();
    bitten.clear();
    slag = [];
}

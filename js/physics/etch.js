// Where acid has eaten into a thing, spot by spot (metal: physics/acid.js EATS etches). acid.js still keeps how
// much of it is eaten in all (meta.melt); here each bite is also put down where it happened, as a pit in the
// thing's own frame, so what follows from it can be local:
//   - its look: pits, a dull rough wet side, a mark where the acid stood (render/etch-look.js),
//   - its shape: the wet side wears away, and a pit as deep as the thing is thick eats through (etch-shape.js),
//   - bubbles from the pits that are eating and a hiss (etch-fizz.js),
//   - grip and strength: etched metal is rougher and weaker (etch-effects.js).
// A pit: { x, y } where on the surface, in the body's frame (unturned, from its position); { nx, ny } the way
// out of the surface there (towards the acid), in that frame too; area: px² eaten there in all; last: the step
// it was last bitten; rate: px² a step it is being eaten at, eased (0 once it stops).
// Rewind and Retry keep the pits with the rest of acid's state (acid.js acidSnapshot).
import { state } from '../core/state.js';
import { etchEffects } from './etch-effects.js';
import { etchFizz } from './etch-fizz.js';

const PIT_MERGE = 7; // px: a bite this near a pit facing the same way deepens it, farther starts a new one
const FACING = 0.5; // ...facing the same way: the cosine between their outward ways at least this
const PITS_MAX = 40; // pits on one thing at most: past this the two nearest are made one
const PIT_R_MAX = 14; // px: a pit is drawn no wider than this (pitRadius)
const RATE_EASES = 0.2; // share of the way to this step's rate a pit's rate goes each step

const etched = new Set(); // everything that has pits (for the steps, and Rewind and Retry)
const bitNow = new Map(); // body -> px² eaten this step (for the rates)

// Does acid etch b spot by spot? (by its material: acid.js EATS[material].etches)
let etchingMaterials = new Set();
export function setEtchingMaterials(names) {
    etchingMaterials = new Set(names);
}

export function etches(b) {
    const meta = b.customMeta;
    return !!meta && !meta.isFluid && etchingMaterials.has(meta.material);
}

// A point in the world, in b's frame (unturned, from its position)
export function toLocal(b, p) {
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const dx = p.x - b.position.x;
    const dy = p.y - b.position.y;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
}

// A point in b's frame, in the world
export function toWorld(b, p) {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    return { x: b.position.x + p.x * c - p.y * s, y: b.position.y + p.x * s + p.y * c };
}

// How wide a pit is drawn, by what was eaten there: a half disc of that area, up to PIT_R_MAX
export function pitRadius(pit) {
    return Math.min(PIT_R_MAX, Math.sqrt((2 * pit.area) / Math.PI));
}

export const pitsOf = b => (b.customMeta && b.customMeta.pits) || [];

// The bodies with pits now
export const etchedBodies = () => etched;

// The drop of acid at `from` ate area px² of b where they touch, at `at` (acid.js acidBite)
export function etchAt(b, at, from, area) {
    if (!(area > 0)) return;
    const meta = b.customMeta;
    const p = toLocal(b, at);
    // The way out of the surface: from where they touch towards the drop (in b's frame)
    let n = toLocal(b, from);
    n = { x: n.x - p.x, y: n.y - p.y };
    const len = Math.hypot(n.x, n.y);
    if (len > 1e-6) {
        n.x /= len;
        n.y /= len;
    } else {
        const out = Math.hypot(p.x, p.y) || 1;
        n = { x: p.x / out, y: p.y / out };
    }
    const pits = meta.pits || (meta.pits = []);
    let near = null;
    let best = PIT_MERGE * PIT_MERGE;
    for (const pit of pits) {
        const d = (pit.x - p.x) ** 2 + (pit.y - p.y) ** 2;
        if (d <= best && pit.nx * n.x + pit.ny * n.y >= FACING) {
            best = d;
            near = pit;
        }
    }
    if (near) {
        // (it drifts towards where it is being bitten, by how much of it this bite is)
        const k = area / (near.area + area);
        near.x += (p.x - near.x) * k;
        near.y += (p.y - near.y) * k;
        near.area += area;
        near.last = state.stepCounter;
    } else {
        pits.push({ x: p.x, y: p.y, nx: n.x, ny: n.y, area, last: state.stepCounter, rate: 0 });
        if (pits.length > PITS_MAX) mergeNearest(pits);
    }
    meta.etchArea = (meta.etchArea || 0) + area;
    etched.add(b);
    bitNow.set(b, (bitNow.get(b) || 0) + area);
    etchEffects(b, meta);
}

// The two nearest pits made one (where their areas balance, facing the bigger one's way)
function mergeNearest(pits) {
    let bi = 0, bj = 1, best = Infinity;
    for (let i = 0; i < pits.length; i++) {
        for (let j = i + 1; j < pits.length; j++) {
            const d = (pits[i].x - pits[j].x) ** 2 + (pits[i].y - pits[j].y) ** 2;
            if (d < best) {
                best = d;
                bi = i;
                bj = j;
            }
        }
    }
    const a = pits[bi];
    const b = pits[bj];
    const k = b.area / (a.area + b.area);
    a.x += (b.x - a.x) * k;
    a.y += (b.y - a.y) * k;
    if (b.area > a.area) {
        a.nx = b.nx;
        a.ny = b.ny;
    }
    a.area += b.area;
    a.last = Math.max(a.last, b.last);
    a.rate += b.rate;
    pits.splice(bj, 1);
}

// Each step, after acid has bitten (loop.js, after flushAcid): the pits' rates, then the fizz
export function stepEtch() {
    if (etched.size === 0) return;
    etched.forEach(b => {
        const meta = b.customMeta;
        if (!meta || meta.consumed || !meta.pits) {
            etched.delete(b);
            return;
        }
        const now = state.stepCounter;
        const total = bitNow.get(b) || 0;
        // This step's bites shared out among the pits bitten this step, by how big they are
        let fresh = 0;
        for (const pit of meta.pits) if (pit.last === now) fresh += pit.area;
        for (const pit of meta.pits) {
            const r = pit.last === now && fresh > 0 ? (total * pit.area) / fresh : 0;
            pit.rate += (r - pit.rate) * RATE_EASES;
            if (pit.rate < 1e-4) pit.rate = 0;
        }
    });
    bitNow.clear();
    etchFizz(etched);
}

// ---- Rewind and Retry -------------------------------------------------------------------------------------
// b's pits now, as plain data (acid.js acidSnapshot)
export function pitsSnapshot(b) {
    const pits = b.customMeta && b.customMeta.pits;
    return pits && pits.length > 0 ? pits.map(p => ({ ...p })) : null;
}

export function restorePits(b, snap) {
    const meta = b.customMeta;
    if (snap) {
        meta.pits = snap.map(p => ({ ...p }));
        meta.etchArea = snap.reduce((s, p) => s + p.area, 0);
        etched.add(b);
    } else {
        delete meta.pits;
        meta.etchArea = 0;
        etched.delete(b);
    }
}

export function resetEtch() {
    etched.forEach(b => {
        if (!b.customMeta) return;
        delete b.customMeta.pits;
        b.customMeta.etchArea = 0;
    });
    etched.clear();
    bitNow.clear();
}

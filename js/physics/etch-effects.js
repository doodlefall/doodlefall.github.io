// What etching does to how metal holds and grips (physics/etch.js has the pits).
//   - Grip: etched metal is rough, so it grips more, by how much is etched (etchGrip). It is done as rubber's
//     softening is (fuels.js soften): the body's own bounce and grip are kept in meta.etchGripWas while it is
//     changed, which saving a scene (scene/serialize.js) and Retry (fuels.js) know to put back.
//   - Strength: a pit as deep as a beam is thick leaves little of it, and a metal that is eaten away is weak all
//     over (etchStrength, which solids.js strengthOf multiplies in: so it gives way under a load and its joints
//     stretch, as hot metal's do).
import { thicknessOf } from './heat.js';
import { pitRadius, toWorld } from './etch.js';

// ---- Grip ------------------------------------------------------------------------------------------------------
const ROUGH_DEPTH = 3; // px: eaten this deep on average over its edge, a thing is as rough as it gets
const ROUGH_STEP = 0.05; // the roughness is passed on to the physics only when it has changed by this much
const GRIP_ETCHED = 0.6; // the grip metal has when it is as rough as it gets (a thing that gripped more still does)

const gripped = new Set(); // everything whose grip is changed (to put it right after Rewind: etchGripSync)

// How rough b is, 0 to 1: what is eaten of it over the length of its edge (about four times the side of a square
// of its area) as a depth, over ROUGH_DEPTH
function roughOf(b, meta) {
    const area = meta.etchArea || 0;
    if (!(area > 0)) return 0;
    const edge = 4 * Math.sqrt((b.area || 1) / (meta.shrunk || 1) ** 2);
    return Math.min(1, area / edge / ROUGH_DEPTH);
}

// Puts b's grip right for how rough it is now. Only when the roughness has moved a step: each change goes on to
// Box2D's shapes.
function etchGrip(b, meta) {
    const rough = Math.round(roughOf(b, meta) / ROUGH_STEP) * ROUGH_STEP;
    if (rough === (meta.etchRough || 0)) return;
    if (rough > 0) meta.etchRough = rough;
    else delete meta.etchRough;
    if (rough > 0) {
        if (!meta.etchGripWas) meta.etchGripWas = [b.restitution, b.friction, b.frictionStatic];
        const [, grip, gripStatic] = meta.etchGripWas;
        const most = Math.max(grip, GRIP_ETCHED);
        b.friction = grip + (most - grip) * rough;
        // (it holds on harder from rest in the same proportion)
        b.frictionStatic = gripStatic * (b.friction / grip);
        gripped.add(b);
    } else {
        if (meta.etchGripWas) [b.restitution, b.friction, b.frictionStatic] = meta.etchGripWas;
        delete meta.etchGripWas;
        gripped.delete(b);
    }
}

// Each tick (solids.js stepSolids): what Rewind changed in how much is etched is put right in the grip
export function etchGripSync() {
    if (gripped.size === 0) return;
    gripped.forEach(b => {
        const meta = b.customMeta;
        if (!meta) gripped.delete(b);
        else if (!meta.consumed) etchGrip(b, meta);
    });
}

// b was just bitten (etch.js etchAt)
export function etchEffects(b, meta) {
    etchGrip(b, meta);
}

// ---- Strength --------------------------------------------------------------------------------------------------
const STRENGTH_LEAST = 0.03; // the share of its strength an etched thing keeps at the least
const MELT_WEAKENS = 0.5; // the share of its strength a thing loses by being eaten all through (meta.melt 1)

// The share of its strength b keeps, etched as it is (1: whole). A beam's strength goes by the square of how thick
// it is (docs/fire-and-materials.md: 4 x yields x thickness² / length), so what the deepest pit leaves of the
// thickness there, squared; and some more for how much of it is eaten in all.
export function etchStrength(b) {
    const meta = b.customMeta;
    const pits = meta && meta.pits;
    if (!pits || pits.length === 0) return 1;
    let deepest = 0;
    for (let i = 0; i < pits.length; i++) deepest = Math.max(deepest, pitRadius(pits[i]));
    const left = Math.max(0, 1 - deepest / Math.max(1, thicknessOf(b)));
    const eaten = Math.min(1, meta.melt || 0);
    return Math.max(STRENGTH_LEAST, left * left * (1 - MELT_WEAKENS * eaten));
}

const ETCH_GIVES = 0.6; // the share of its strength an etched thing keeps, under which it gives way where it is etched
// Where b is eaten deepest, in the world, when it is etching that has made it weak (not heat: it breaks where the
// load is then); otherwise null (solids.js solidTick)
export function etchSpot(b, meta) {
    if (!meta.pits || meta.pits.length === 0 || etchStrength(b) >= ETCH_GIVES) return null;
    let deepest = meta.pits[0];
    for (const pit of meta.pits) if (pit.area > deepest.area) deepest = pit;
    return toWorld(b, deepest);
}

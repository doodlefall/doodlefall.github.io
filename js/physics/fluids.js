// Water, sand, acid and lava particles, and how acid and lava melt things.
import { playFxNote, playHiss } from '../audio/audio.js';
import { Bodies, Composite, REALISTIC_DENSITY, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from './body-utils.js';
import { materialOf } from './materials.js';
import { burstSparks, consumeBodies } from '../toys/common.js';

// Liquid or Sand particle emitter
// Particle materials. radius is a share of the Brush / Shape Size slider (14px -> 4.2px water drops).
// alwaysAwake keeps corrosive drops from falling asleep in a puddle and losing their bite.
export const FLUID_TYPES = {
    water: { color: '#38bdf8', count: 3, radius: 0.3, restitution: 0.15, friction: 0.002, frictionStatic: 0, density: 0.7, frictionAir: 0.008 },
    sand: { color: '#fbbf24', count: 4, radius: 0.26, restitution: 0.05, friction: 0.75, frictionStatic: 0.9, density: 1.6, frictionAir: 0.008 },
    acid: { color: '#a3e635', count: 3, radius: 0.3, restitution: 0.1, friction: 0.002, frictionStatic: 0, density: 0.8, frictionAir: 0.008, alwaysAwake: true, corrosion: 1 },
    lava: { color: '#f97316', count: 3, radius: 0.34, restitution: 0, friction: 0.35, frictionStatic: 0.5, density: 1.8, frictionAir: 0.04, alwaysAwake: true, corrosion: 1.7 }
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
        customMeta: { color: type.color, isFluid: true, fluidKind: kind, radius: r }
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
        const ox = x + (Math.random() - 0.5) * spread;
        const oy = y + (Math.random() - 0.5) * spread;
        spawned.push(makeFluidDrop(ox, oy, kind, r));
    }
    if (spawned.length > 0) {
        Composite.add(world, spawned);
        state.actionHistory.push({ bodies: spawned, constraints: [] });
    }
}

// ---- Acid & lava -----------------------------------------------------
export function corrode(victim, drop, collision) {
    const meta = victim.customMeta || (victim.customMeta = {});
    if (victim.isStatic || meta.isFluid || meta.isJellyNode || meta.acidProof || meta.isArenaBound || meta.consumed) return;
    const type = FLUID_TYPES[drop.customMeta.fluidKind];
    // A body with a material: lava heats it instead (physics/materials.js); acid eats some materials
    // faster than others, and glass and stone not at all
    const mat = materialOf(victim);
    if (mat && (drop.customMeta.fluidKind === 'lava' || !mat.acid)) return;
    // Bigger things take more hits: a 26px block ~10 drops, a long stroke ~35. Fragile things melt faster.
    meta.melt = (meta.melt || 0) + (meta.fragile || 1) * (mat ? mat.acid : 1) * type.corrosion / (5 + victim.area / 140);
    const pt = collision && collision.supports && collision.supports[0] ? collision.supports[0] : victim.position;
    burstSparks(pt.x, pt.y, 2, drop.customMeta.fluidKind === 'lava' ? ['#fdba74', '#fde047'] : ['#d9f99d', '#a3e635'], 2);
    playHiss();
    if (meta.melt >= 1) state.pendingDissolve.add(victim);
    // Each splash uses up some of the liquid
    if (Math.random() < (drop.customMeta.fluidKind === 'lava' ? 0.08 : 0.22)) state.pendingDissolve.add(drop);
}

export function processDissolves() {
    const list = [...state.pendingDissolve];
    state.pendingDissolve.clear();
    const melted = list.filter(b => !(b.customMeta && b.customMeta.isFluid));
    melted.forEach(b => {
        burstSparks(b.position.x, b.position.y, 18, ['#d9f99d', '#a3e635', '#fde047', '#71717a'], 3);
    });
    if (melted.length > 0) playFxNote('G3', 0.35, 100);
    consumeBodies(list, true);
}

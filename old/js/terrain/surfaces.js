// What the ground is made of: Earth, Sand and Asphalt (drawn by render/terrain.js), or one of the materials.
// Saves keep the surface's name (customMeta.terrain.surface), and loading calls applySurface again.
import { FLUID_TYPES } from '../physics/fluids.js';
import { MATERIALS, applyMaterial } from '../physics/materials.js';

// color: the surface line; fill: the ground under it; skin: render/terrain.js draws the surface itself
// (Earth's grass, Sand's ripples, Asphalt's road markings) instead of the material renderer
export const SURFACES = {
    earth: {
        label: 'Earth', emoji: '🌱', color: '#4d7c0f', fill: '#5b4331', skin: 'grass',
        friction: 0.9, frictionStatic: 1, restitution: 0.05,
        hint: 'Grippy dirt with grass on top. Good for driving.'
    },
    // Read from the sand particles when asked, not while this module loads: fluids.js can load after it
    // (fluids -> toys/common -> collisions -> challenge -> serialize -> here)
    sand: {
        label: 'Sand', emoji: '⏳', fill: '#b7832f', skin: 'sand',
        get color() { return FLUID_TYPES.sand.color; },
        get friction() { return FLUID_TYPES.sand.friction; },
        get frictionStatic() { return FLUID_TYPES.sand.frictionStatic; },
        get restitution() { return FLUID_TYPES.sand.restitution; },
        hint: 'Soft sand: it grips like the sand particles do, and cars dig in a little.'
    },
    asphalt: {
        label: 'Asphalt', emoji: '🛣️', material: 'stone', color: '#3f3f46', fill: '#57534e', skin: 'road',
        hint: 'A road with markings, made of stone: grippy, and acid and lava barely touch it.'
    },
    stone: { material: 'stone', fill: '#44403c', hint: 'Hard rock: heavy grip, and acid and lava barely touch it.' },
    ice: { material: 'ice', fill: '#0e7490', hint: 'Slippery: cars slide and spin out. Melts near heat.' },
    rubber: { material: 'rubber', fill: '#831843', hint: 'Bouncy ground: everything that lands on it jumps.' },
    wood: { material: 'wood', fill: '#78350f', hint: 'Boardwalk ground. It burns: lava or fire eats it away.' },
    metal: { material: 'metal', fill: '#475569', hint: 'Smooth metal: less grip, and it carries heat a long way.' },
    glass: { material: 'glass', fill: '#0c4a6e', hint: 'See-through ground that shatters under a hard landing.' },
    coal: { material: 'coal', fill: '#1c1917', hint: 'A coal seam: hard to light, then it burns long and hot.' },
    // Not in the picker: the snow Mountains lay on their peaks, white ice that melts like ice does
    snow: { label: 'Snow', emoji: '❄️', material: 'ice', color: '#f1f5f9', fill: '#0e7490', hidden: true, hint: 'Snow on the peaks.' }
};
export const SURFACE_NAMES = Object.keys(SURFACES).filter(n => !SURFACES[n].hidden);

export function surfaceLabel(name) {
    const s = SURFACES[name] || SURFACES.earth;
    const mat = s.material && !s.label ? MATERIALS[s.material] : null;
    return { label: mat ? mat.label : s.label, emoji: mat ? mat.emoji : s.emoji };
}

export function surfaceColor(name) {
    const s = SURFACES[name] || SURFACES.earth;
    return s.color || MATERIALS[s.material].color;
}

export function surfaceFill(name) {
    return (SURFACES[name] || SURFACES.earth).fill;
}

export function surfaceSkin(name) {
    return (SURFACES[name] || SURFACES.earth).skin || null;
}

// Give a ground body its surface: a material's grip, bounce and reactions, or the surface's own.
// An ice slab over a lake has no earth under it: it keeps fill: false (so does a tunnel's ceiling).
export function applySurface(body, name) {
    const s = SURFACES[name] || SURFACES.earth;
    const meta = body.customMeta || (body.customMeta = {});
    const old = meta.terrain || {};
    meta.terrain = { ...old, surface: SURFACES[name] ? name : 'earth', fill: old.fill !== false };
    if (s.skin) meta.terrain.skin = s.skin;
    else delete meta.terrain.skin;
    if (s.material) {
        applyMaterial(body, s.material);
        if (s.color) meta.color = s.color;
    } else {
        delete meta.material;
        meta.color = s.color;
        body.friction = s.friction;
        body.frictionStatic = s.frictionStatic;
        body.restitution = s.restitution;
    }
    // A tunnel's ceiling is the underside of the rock: no grass, sand ripples or road markings on it
    if (old.ceiling && s.skin) meta.color = s.fill;
    return body;
}

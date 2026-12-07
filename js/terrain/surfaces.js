// What the ground is made of: Earth (plain, grippy, grass on top) or one of the materials.
// Saves keep the surface's name (customMeta.terrain.surface), and loading calls applySurface again.
import { MATERIALS, applyMaterial } from '../physics/materials.js';

// color: the surface line; fill: the ground under it
export const SURFACES = {
    earth: {
        label: 'Earth', emoji: '🌱', color: '#4d7c0f', fill: '#5b4331',
        friction: 0.9, frictionStatic: 1, restitution: 0.05,
        hint: 'Grippy dirt with grass on top. Good for driving.'
    },
    stone: { material: 'stone', fill: '#44403c', hint: 'Hard rock: heavy grip, and acid and lava barely touch it.' },
    ice: { material: 'ice', fill: '#0e7490', hint: 'Slippery: cars slide and spin out. Melts near heat.' },
    rubber: { material: 'rubber', fill: '#831843', hint: 'Bouncy ground: everything that lands on it jumps.' }
};
export const SURFACE_NAMES = Object.keys(SURFACES);

export function surfaceLabel(name) {
    const s = SURFACES[name] || SURFACES.earth;
    const mat = s.material ? MATERIALS[s.material] : null;
    return { label: mat ? mat.label : s.label, emoji: mat ? mat.emoji : s.emoji };
}

export function surfaceColor(name) {
    const s = SURFACES[name] || SURFACES.earth;
    return s.material ? MATERIALS[s.material].color : s.color;
}

export function surfaceFill(name) {
    return (SURFACES[name] || SURFACES.earth).fill;
}

// Give a ground body its surface: a material's grip, bounce and reactions, or Earth's own
export function applySurface(body, name) {
    const s = SURFACES[name] || SURFACES.earth;
    const meta = body.customMeta || (body.customMeta = {});
    meta.terrain = { ...(meta.terrain || {}), surface: SURFACES[name] ? name : 'earth', fill: true };
    if (s.material) return applyMaterial(body, s.material);
    delete meta.material;
    meta.color = s.color;
    body.friction = s.friction;
    body.frictionStatic = s.frictionStatic;
    body.restitution = s.restitution;
    return body;
}

// The properties the Select tool edits on a body, as a snapshot that can be put back (for undo), and the
// edits themselves: material, fixed or loose, bounce, friction, weight and colour.
import { Body, REALISTIC_AIR_FRICTION, REALISTIC_DENSITY } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot, wakeBody } from './body-utils.js';
import { applyMaterial } from './materials.js';

const DEFAULT_SLEEP = 60; // the sleep threshold a body is made with (Matter's; nothing sleeps now)

export function snapshotProps(b) {
    const meta = b.customMeta || {};
    return {
        isStatic: b.isStatic,
        restitution: b.restitution,
        friction: b.friction,
        frictionStatic: b.frictionStatic,
        frictionAir: b.frictionAir,
        density: b.isStatic ? (b._original && b._original.density) || null : b.density,
        sleepThreshold: b.sleepThreshold,
        material: meta.material || null,
        color: meta.color,
        acidProof: !!meta.acidProof,
        airFriction: meta.airFriction,
        tuned: meta.tuned ? { ...meta.tuned } : null
    };
}

export function restoreProps(b, s) {
    const meta = b.customMeta || (b.customMeta = {});
    if (b.isStatic !== s.isStatic) setFixed(b, s.isStatic);
    b.restitution = s.restitution;
    b.friction = s.friction;
    b.frictionStatic = s.frictionStatic;
    b.frictionAir = s.frictionAir;
    b.sleepThreshold = s.sleepThreshold;
    if (!b.isStatic && s.density) Body.setDensity(b, s.density);
    if (s.material) meta.material = s.material;
    else delete meta.material;
    meta.color = s.color;
    if (s.acidProof) meta.acidProof = true;
    else delete meta.acidProof;
    if (s.airFriction !== undefined) meta.airFriction = s.airFriction;
    else delete meta.airFriction;
    if (s.tuned) meta.tuned = { ...s.tuned };
    else delete meta.tuned;
    wakeBody(b);
}

// What a body is made of: a material by name, or null for plain (the brush's bounce and friction)
export function setMaterial(b, name) {
    const meta = b.customMeta || (b.customMeta = {});
    delete meta.tuned;
    if (name) {
        applyMaterial(b, name);
    } else {
        delete meta.material;
        delete meta.airFriction;
        if (!meta.isHero) delete meta.acidProof;
        b.restitution = state.restitution;
        b.friction = state.friction;
        b.frictionStatic = 0.5;
        b.frictionAir = state.gravityEnabled ? REALISTIC_AIR_FRICTION : 0.14;
        b.sleepThreshold = DEFAULT_SLEEP;
        if (!b.isStatic) Body.setDensity(b, REALISTIC_DENSITY);
    }
    wakeBody(b);
}

export function setFixed(b, fixed) {
    if (b.isStatic === fixed) return;
    Body.setStatic(b, fixed);
    if (!fixed) {
        Body.setVelocity(b, { x: 0, y: 0 });
        Body.setAngularVelocity(b, 0);
        wakeBody(b);
    }
    recordPoseSnapshot(b);
}

// Tuned values outlive a save: the scene loader puts them back after the material (scene/serialize.js)
function tune(b, key, value) {
    const meta = b.customMeta || (b.customMeta = {});
    meta.tuned = { ...(meta.tuned || {}), [key]: value };
}

export function setBounce(b, v) {
    b.restitution = v;
    tune(b, 'restitution', v);
}

export function setFriction(b, v) {
    b.friction = v;
    b.frictionStatic = Math.max(v, 0.05);
    tune(b, 'friction', v);
}

// Weight as a multiple of a plain body's density
export function setWeight(b, times) {
    tune(b, 'density', REALISTIC_DENSITY * times);
    if (b.isStatic) return;
    Body.setDensity(b, REALISTIC_DENSITY * times);
    wakeBody(b);
}

export function weightOf(b) {
    const d = b.isStatic ? (b._original && b._original.density) || (b.customMeta.tuned && b.customMeta.tuned.density) : b.density;
    return (d || REALISTIC_DENSITY) / REALISTIC_DENSITY;
}

export function setColor(b, color) {
    b.customMeta.color = color;
    tune(b, 'color', color);
}

// After a scene loads: the tuned values on top of what the material set
export function applyTuned(b) {
    const t = b.customMeta && b.customMeta.tuned;
    if (!t) return;
    if (t.restitution !== undefined) b.restitution = t.restitution;
    if (t.friction !== undefined) {
        b.friction = t.friction;
        b.frictionStatic = Math.max(t.friction, 0.05);
    }
    if (t.density && !b.isStatic) Body.setDensity(b, t.density);
    if (t.color) b.customMeta.color = t.color;
}

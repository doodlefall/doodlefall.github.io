// Liquid and sand dispensers: drag to place one pouring the way of the drag (a click pours straight down). While
// the simulation runs it drips drops of its material at the set rate, each drop as big as its volume, until it has
// poured as many drops as its capacity. A dispenser is a body (meta.dispenser: { kind, volume, rate, capacity,
// size, remaining, carry }), saved, undone, erased and moved as any other; size is what the Select tool scaled it
// by. Its drops are derived pieces: a level's Retry clears them and Rewind takes them away again. Acid and lava
// leave it alone (its own puddle would eat it). Its settings are changed through setDispenserField, from the
// tool's panel and the Select panel alike (ui/dispenser-panel.js).
import { Body, Composite, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { FLUID_TYPES } from '../physics/fluids.js';
import { physicsRandom } from '../physics/random.js';
import { makeDrop } from './holes/matter.js';

export const DISPENSER_W = 32; // the tank
export const DISPENSER_H = 34;
export const NOZZLE_LEN = 12; // the cone's painted length past the tank
export const DISPENSER_KINDS = ['water', 'sand', 'acid', 'lava', 'ash', 'oil', 'powder'];
export const DISPENSER_DEFAULT_ANGLE = Math.PI / 2; // a click pours straight down

const BASE_RADIUS = 4.2; // a drop at volume 1 (a water drop at the brush's default size, 14 * 0.3)
const PUSH_SPEED = 2.2; // px a step a fresh drop is pushed out of the nozzle
const SPREAD = 0.14; // radians either way
const STEP_RATE = 60; // physics steps a second: the rate is drops a second
const MOST_PER_STEP = 2; // even a rate set past the sliders' limit can't flood one step

// What each setting may be: the panel's sliders, and what a level may fix (editor/level.js)
export const DISPENSER_LIMITS = {
    volume: { min: 0.5, max: 2.5, step: 0.1, plain: 1 },
    rate: { min: 1, max: 60, step: 1, plain: 15 },
    capacity: { min: 10, max: 500, step: 10, plain: 120 }
};
// The settings a dispenser is made with: what the panel changes and a save, a copy or an undo keeps. The rest of
// meta.dispenser is how far it has poured, and size is the Select tool's.
export const DISPENSER_FIELDS = ['kind', 'volume', 'rate', 'capacity'];
// The Dispenser tool's settings as a level hands them to its player unless it says otherwise (challenges/
// challenge.js), and as the level editor leaves them out of a level's toolSettings
export const PLAIN_DISPENSER_SETTINGS = {
    dispenserKind: 'water',
    dispenserVolume: DISPENSER_LIMITS.volume.plain,
    dispenserRate: DISPENSER_LIMITS.rate.plain,
    dispenserCapacity: DISPENSER_LIMITS.capacity.plain
};

// How the nozzle points: the way of the drag, or straight down for a click
export function dispenserAngle(from, to) {
    return Math.hypot(to.x - from.x, to.y - from.y) >= 10 ? Math.atan2(to.y - from.y, to.x - from.x) : DISPENSER_DEFAULT_ANGLE;
}

function kindOf(kind) {
    return DISPENSER_KINDS.includes(kind) ? kind : 'water';
}

const clamp = (v, { min, max }) => Math.max(min, Math.min(max, v));

// One setting, kept within its limits. A new capacity keeps what has been poured: a tank half-way through a run
// that is made bigger pours the difference, one made smaller than what it has poured is empty.
export function setDispenserField(d, field, value) {
    if (field === 'kind') {
        d.kind = kindOf(value);
        return;
    }
    const limits = DISPENSER_LIMITS[field];
    if (!limits || !Number.isFinite(value)) return;
    if (field !== 'capacity') {
        d[field] = clamp(value, limits);
        return;
    }
    const poured = Math.max(0, (d.capacity || 0) - (d.remaining || 0));
    d.capacity = Math.round(clamp(value, limits));
    d.remaining = Math.max(0, d.capacity - poured);
    if (d.remaining === 0) d.carry = 0;
}

// The tank full again (the Select panel's Refill, a new run, Reset Pose, a level's Retry, a save)
export function refillDispenser(d) {
    d.remaining = Math.max(0, Math.round(d.capacity || 0));
    d.carry = 0;
}

// How big it is drawn and pours from: 1 as placed, more or less once the Select tool has scaled it
export const sizeOf = d => (d && d.size > 0 ? d.size : 1);

export function makeDispenser(p, angle) {
    const kind = kindOf(state.dispenserKind);
    const body = createPrimitiveShape('rectangle', p.x, p.y, DISPENSER_W, DISPENSER_H, FLUID_TYPES[kind].color, state.dispenserFixed);
    if (!body) return null;
    const d = { kind, volume: 1, rate: 15, capacity: 120, size: 1, remaining: 0, carry: 0 };
    setDispenserField(d, 'volume', state.dispenserVolume);
    setDispenserField(d, 'rate', state.dispenserRate);
    d.capacity = Math.round(clamp(state.dispenserCapacity, DISPENSER_LIMITS.capacity));
    refillDispenser(d);
    body.customMeta.dispenser = d;
    body.customMeta.acidProof = true;
    if (angle) Body.rotate(body, angle);
    recordPoseSnapshot(body);
    return body;
}

// Each physics step (loop.js): pour out of every dispenser that still has some left. The drops spawn just past
// the nozzle, pushed the way it points with a little spread.
export function applyDispensers(all) {
    let spawned = null;
    for (let i = 0; i < all.length; i++) {
        const b = all[i];
        const meta = b.customMeta;
        const d = meta && meta.dispenser;
        if (!d || meta.consumed) continue;
        if (!(d.remaining > 0)) {
            d.carry = 0;
            continue;
        }
        const perStep = Math.min(MOST_PER_STEP, Math.max(0, d.rate || 0) / STEP_RATE);
        d.carry = Math.min(MOST_PER_STEP, Math.max(0, d.carry || 0) + perStep);
        let n = 0;
        while (d.carry >= 1 - 1e-9 && d.remaining > 0 && n < MOST_PER_STEP) {
            d.carry -= 1;
            d.remaining -= 1;
            n++;
            const drop = spawnDrop(b, d);
            if (drop) (spawned || (spawned = [])).push(drop);
        }
        if (d.remaining <= 0) d.carry = 0;
    }
    if (spawned) worldAdd(spawned);
}

function spawnDrop(b, d) {
    const kind = kindOf(d.kind);
    const size = sizeOf(d);
    const r = Math.max(1.6, BASE_RADIUS * Math.max(0.2, d.volume || 1));
    const dx = Math.cos(b.angle);
    const dy = Math.sin(b.angle);
    const turn = (physicsRandom() - 0.5) * 2 * SPREAD;
    const ax = dx * Math.cos(turn) - dy * Math.sin(turn);
    const ay = dx * Math.sin(turn) + dy * Math.cos(turn);
    const across = (physicsRandom() - 0.5) * Math.min(DISPENSER_H * 0.45 * size, r * 2.2);
    const out = (DISPENSER_W / 2 + NOZZLE_LEN) * size + r + 1;
    const x = b.position.x + dx * out - dy * across;
    const y = b.position.y + dy * out + dx * across;
    const drop = makeDrop(kind, x, y, r);
    if (!drop) return null;
    const speed = PUSH_SPEED * (0.9 + 0.2 * physicsRandom());
    Body.setVelocity(drop, { x: ax * speed, y: ay * speed });
    return drop;
}

// Every dispenser back to a full tank (a new run of the simulation, Reset Pose, a level's Retry)
export function resetDispensers() {
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        const d = all[i].customMeta && all[i].customMeta.dispenser;
        if (d) refillDispenser(d);
    }
}

// ---- Rewind -------------------------------------------------------------------------------------------------
// How much each dispenser had left at this moment, so scrubbing back fills its tank back up.
export function dispenserSnapshot() {
    const all = Composite.allBodies(world);
    let out = null;
    for (let i = 0; i < all.length; i++) {
        const d = all[i].customMeta && all[i].customMeta.dispenser;
        if (d) (out || (out = [])).push([all[i], d.remaining, d.carry || 0]);
    }
    return out;
}

export function restoreDispenserSnapshot(snap) {
    if (!snap) return;
    for (let i = 0; i < snap.length; i++) {
        const [b, remaining, carry] = snap[i];
        const d = b.customMeta && b.customMeta.dispenser;
        if (!d) continue;
        d.remaining = remaining;
        d.carry = carry;
    }
}

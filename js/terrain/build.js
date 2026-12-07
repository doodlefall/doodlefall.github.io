// Turning a terrain plan into bodies: fixed strokes along the surface, made of the chosen surface, plus
// water in its dips, loose sand on its crests and an ice lake's slab.
import { Composite, world } from '../core/engine.js';
import { createStrokeRigidBody } from '../physics/factories.js';
import { FLUID_TYPES, makeFluidDrop } from '../physics/fluids.js';
import { GROUND_HALF, surfaceAt } from './generate.js';
import { applySurface, surfaceColor } from './surfaces.js';

export const GROUND_THICKNESS = GROUND_HALF * 2; // thick enough that fast wheels don't tunnel through
export const GROUND_EPSILON = 2; // px the stroke may simplify away: hills stay round instead of angular
const CHUNK_POINTS = 25; // a stroke keeps at most 29 points, so long ground is split to keep its detail
const MAX_CHUNKS = 5;
const SLAB_THICKNESS = 12;

// Drops are bodies like any other: a landscape brings at most this many, and none once the world already
// holds a lot of fluid
export const TERRAIN_DROP_BUDGET = 350;
const GRAIN_BUDGET = 150; // of those, loose sand grains
const WORLD_FLUID_LIMIT = 1500;
const BASE_SIZE = 14; // drops are sized like the liquid tool's at the default brush size (as kit.pool does)

// The ground along these points (left to right): a list of fixed stroke bodies whose ends overlap, so
// nothing catches on a seam. Each one carries customMeta.terrain, which the renderer fills under.
export function buildGround(points, surface) {
    if (points.length < 2) return [];
    // Few, long chunks for wide terrain rather than many short ones
    const per = Math.max(CHUNK_POINTS, Math.ceil((points.length - 1) / MAX_CHUNKS) + 1);
    const bodies = [];
    for (let start = 0; start < points.length - 1; start += per - 1) {
        const chunk = points.slice(start, start + per);
        if (chunk.length < 2) break;
        const body = createStrokeRigidBody(chunk, GROUND_THICKNESS, surfaceColor(surface), true, GROUND_EPSILON);
        if (!body) continue;
        applySurface(body, surface);
        bodies.push(body);
    }
    return bodies;
}

// The top of the ground under a circle of radius r centred at x: the highest point across its width
function groundTop(points, x, r) {
    let top = Infinity;
    for (const dx of [-r, 0, r]) {
        const y = surfaceAt(points, x + dx);
        if (y === null) return null;
        top = Math.min(top, y - GROUND_HALF);
    }
    return top;
}

const WATER_R = BASE_SIZE * FLUID_TYPES.water.radius;
const SAND_R = BASE_SIZE * FLUID_TYPES.sand.radius;

// Where a pond's drops go: rows from the bottom up to its water line, each a list of { x, y }
function pondRows(points, pond) {
    const r = WATER_R;
    const step = r * 2 + 0.6;
    const rows = [];
    for (let y = pond.floorY - r - 1; y >= pond.waterY + r; y -= step) {
        const row = [];
        for (let x = pond.x0 + r; x <= pond.x1 - r; x += step) {
            const top = groundTop(points, x, r * 0.8);
            if (top !== null && y + r + 1 <= top) row.push({ x, y });
        }
        if (row.length > 0) rows.push(row);
    }
    return rows;
}

// Where loose sand grains go: one row on the higher, gentler stretches of the surface
function looseSpots(points, budget) {
    const r = SAND_R;
    const step = r * 2 + 0.6;
    const ys = points.map(p => p.y);
    const high = Math.min(...ys);
    const low = Math.max(...ys);
    const crestLine = high + (low - high) * 0.6; // the upper part of the land gets the loose sand
    const spots = [];
    const x0 = points[0].x + r;
    const x1 = points[points.length - 1].x - r;
    // Spread thinner when the crests would take more than the budget
    let room = 0;
    for (let x = x0; x <= x1; x += step) {
        const y = surfaceAt(points, x);
        if (y !== null && y <= crestLine) room++;
    }
    const every = Math.max(1, Math.ceil(room / budget));
    let n = 0;
    for (let x = x0; x <= x1 && spots.length < budget; x += step) {
        const y = surfaceAt(points, x);
        if (y === null || y > crestLine) continue;
        if (n++ % every) continue;
        const slope = Math.abs((surfaceAt(points, x + 4) || y) - (surfaceAt(points, x - 4) || y)) / 8;
        if (slope > 0.65) continue; // past sand's angle of repose (about 33°) they would only slide off
        const top = groundTop(points, x, r);
        if (top !== null) spots.push({ x, y: top - r - 1 });
    }
    return spots;
}

// Where the top of the ground comes up to height y, walking from x towards dir (-1 left, 1 right)
function shore(points, x, y, dir) {
    const end = dir < 0 ? points[0].x : points[points.length - 1].x;
    for (; dir < 0 ? x > end : x < end; x += dir * 4) {
        const s = surfaceAt(points, x);
        if (s !== null && s - GROUND_HALF <= y) return x;
    }
    return end;
}

// A plan with its drops fitted into the budget: loose sand first, then each pond in whole rows from the
// bottom. A pond that can't be filled gets a lower water line, and an ice lake's slab comes down onto the
// water; a pond that gets no water at all is left out. Adds grains and water (the drops' spots) and
// partial (some water was left out). The ghost draws this, and buildTerrain builds it, so the two match.
export function fitPlan(plan, { loose = false } = {}) {
    const grains = loose && plan.points.length >= 2 ? looseSpots(plan.points, GRAIN_BUDGET) : [];
    let left = TERRAIN_DROP_BUDGET - grains.length;
    const ponds = [];
    const water = [];
    let partial = false;
    for (const pond of plan.ponds) {
        const rows = pondRows(plan.points, pond);
        const kept = [];
        for (const row of rows) {
            if (row.length > left) break;
            kept.push(row);
            left -= row.length;
        }
        if (kept.length < rows.length) partial = true;
        if (kept.length === 0) continue;
        kept.forEach(row => water.push(...row));
        if (kept.length === rows.length) {
            ponds.push(pond);
        } else {
            const top = kept[kept.length - 1];
            ponds.push({ ...pond, waterY: top[0].y - WATER_R - 0.5, x0: top[0].x - WATER_R, x1: top[top.length - 1].x + WATER_R });
        }
    }
    let slab = plan.slab;
    if (slab && plan.kind === 'icelake' && ponds.length > 0) {
        // The ice lies on the water, its ends running into the banks
        const lake = ponds[0];
        const y = lake.waterY - SLAB_THICKNESS / 2;
        const mid = (lake.x0 + lake.x1) / 2;
        slab = { x0: shore(plan.points, mid, y, -1) - 18, x1: shore(plan.points, mid, y, 1) + 18, y };
    }
    return { ...plan, ponds, slab, grains, water, partial };
}

// The fixed slab of ice over a lake: no earth under it, so it isn't filled
function buildSlab(slab) {
    const body = createStrokeRigidBody([{ x: slab.x0, y: slab.y }, { x: slab.x1, y: slab.y }], SLAB_THICKNESS, surfaceColor('ice'), true, GROUND_EPSILON);
    if (!body) return null;
    body.customMeta.terrain = { fill: false };
    return applySurface(body, 'ice');
}

function fluidsInWorld() {
    let n = 0;
    for (const b of Composite.allBodies(world)) if (b.customMeta && b.customMeta.isFluid && !b.customMeta.consumed) n++;
    return n;
}

// Everything a fitted plan (see fitPlan) needs. ground: the fixed bodies (checked for overlap before
// building); drops: water and sand; note: why some water was left out, if it was
export function buildTerrain(plan, surface) {
    const ground = buildGround(plan.points, surface);
    if (plan.slab) {
        const slab = buildSlab(plan.slab);
        if (slab) ground.push(slab);
    }
    const grains = plan.grains || [];
    const water = plan.water || [];
    let drops = [];
    let note = null;
    if (grains.length + water.length > 0 && fluidsInWorld() > WORLD_FLUID_LIMIT) {
        note = 'The world already holds a lot of water and sand, so this one comes dry';
    } else {
        drops = [
            ...grains.map(p => makeFluidDrop(p.x, p.y, 'sand', SAND_R)),
            ...water.map(p => makeFluidDrop(p.x, p.y, 'water', WATER_R))
        ];
        if (plan.partial) note = 'Big ponds are only partly filled, to keep the game smooth';
    }
    return { ground, drops, note };
}

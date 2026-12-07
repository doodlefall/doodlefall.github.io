// Terrain shapes: the ground's surface line, as points from left to right. Pure functions, no world access,
// so they can be tried from the console: (await import('/js/terrain/generate.js')).profile('hills', ...)
import { WORLD } from '../core/view.js';
import { rng } from '../physics/fracture.js';

export const SAMPLE_STEP = 16; // px between surface points
const TOP = 60; // the ground never rises above this...
const BOTTOM = WORLD.h - 20; // ...or sinks below this
const EASE_MIN = 90; // px at each end where the hills ease into the base line, so terrain starts where you pressed
const slope = deg => Math.tan((deg * Math.PI) / 180);
// Steep enough to be fun, gentle enough for cars: a road is gentler, a lake's banks steeper
const MAX_SLOPE = { hills: slope(35), dunes: slope(32), road: slope(18), icelake: slope(38) };
export const GROUND_HALF = 13; // half the ground stroke's thickness (terrain/build.js): water sits on top of it

// Smooth 1D value noise: random heights at every lattice point, eased in between. -1..1
function valueNoise(rand) {
    const lattice = Array.from({ length: 64 }, () => rand() * 2 - 1);
    return t => {
        const i = Math.floor(t);
        const f = t - i;
        const a = lattice[((i % 64) + 64) % 64];
        const b = lattice[(((i + 1) % 64) + 64) % 64];
        const s = f * f * (3 - 2 * f);
        return a + (b - a) * s;
    };
}

// Several octaves of noise: roughness 0 is one long swell, 1 adds bumps on bumps. Roughly 0..1
function fbm(seed, roughness) {
    const rand = rng(seed * 0.618 + 0.1234);
    const octaves = 1 + Math.round(roughness * 4);
    const falloff = 0.3 + roughness * 0.3;
    const layers = [];
    let amp = 1;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
        layers.push({ noise: valueNoise(rand), amp, freq: 2 ** o, shift: rand() * 64 });
        total += amp;
        amp *= falloff;
    }
    return x => {
        let v = 0;
        for (const l of layers) v += l.noise(x * l.freq + l.shift) * l.amp;
        // Summed noise bunches up around the middle: stretch it so hills use most of the height
        return Math.max(0, Math.min(1, 0.5 + 0.85 * (v / total)));
    };
}

// Limit how steep each step is, both ways, so no slope is steeper than max (rise over run)
function capSlope(points, max) {
    const most = max * SAMPLE_STEP;
    for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < points.length; i++) {
            const d = points[i].y - points[i - 1].y;
            if (Math.abs(d) > most) points[i].y = points[i - 1].y + Math.sign(d) * most;
        }
        for (let i = points.length - 2; i >= 0; i--) {
            const d = points[i].y - points[i + 1].y;
            if (Math.abs(d) > most) points[i].y = points[i + 1].y + Math.sign(d) * most;
        }
    }
}

const clampY = y => Math.max(TOP, Math.min(BOTTOM, y));

// Each kind's shape: lift(x, t) is how far the ground rises above the base line at world x (t: 0..1 along
// the span; negative digs below the line), and peak is about the most it rises (for easing the ends).
// The world's own x drives the noise, so a landscape keeps its shape wherever its span starts.
function shapeOf(kind, { height, roughness, seed }, depth) {
    const wave = fbm(seed, roughness);
    if (kind === 'dunes') {
        // Crests with a long gentle windward side and a short steep lee side, unevenly spaced, some taller
        const swell = fbm(seed + 11, 0.1);
        const ripple = fbm(seed + 23, 1);
        const wavelength = 300 - roughness * 100;
        return {
            peak: height,
            lift: x => {
                const u = x / wavelength + swell(x / 900) * 1.4;
                const w = u - Math.floor(u);
                const crest = w < 0.72 ? Math.sin((Math.PI / 2) * (w / 0.72)) ** 2 : Math.cos((Math.PI / 2) * ((w - 0.72) / 0.28)) ** 2;
                const amp = 0.45 + 0.55 * swell(x / 500 + 7);
                return height * amp * crest + roughness * 6 * (ripple(x / 40) - 0.5);
            }
        };
    }
    if (kind === 'road') {
        // Long, low rolls: the drag sets the grade
        const roll = fbm(seed, 0);
        return { peak: height * 0.18, lift: x => height * 0.18 * roll(x / 520) };
    }
    if (kind === 'icelake') {
        // A basin with a flat bottom across the middle of the span, low wavy banks either side
        return {
            peak: height * 0.18,
            lift: (x, t) => {
                const d = (t - 0.5) / 0.36;
                const bowl = Math.abs(d) >= 1 ? 0 : 1 - d ** 4;
                return -depth * bowl + height * 0.18 * wave(x / 300) * (1 - bowl);
            }
        };
    }
    const wavelength = 380 - roughness * 120; // px per noise unit: rougher land has shorter hills
    return { peak: height, lift: x => height * wave(x / wavelength) };
}

// The surface from x0 to x1 (either order). yStart and yEnd are the base heights at the two ends; the land
// rises up to about `height` px above the line between them (easing down to it at the ends unless easeEnds
// is false). Same inputs, same points.
export function profile(kind, x0, x1, yStart, yEnd, { height = 160, roughness = 0.45, seed = 1, easeEnds = true } = {}) {
    if (x1 < x0) [x0, x1, yStart, yEnd] = [x1, x0, yEnd, yStart];
    const span = x1 - x0;
    if (span < SAMPLE_STEP * 2) return [];
    const count = Math.max(2, Math.round(span / SAMPLE_STEP));
    // A lake can only be as deep as there is room under its banks
    const depth = Math.max(0, Math.min(height * 0.7, BOTTOM - Math.max(yStart, yEnd) - 30));
    const shape = shapeOf(kind, { height, roughness, seed }, depth);
    const maxSlope = MAX_SLOPE[kind] || MAX_SLOPE.hills;
    // Wide enough that the ease itself is no steeper than the slope limit (a sine ease is π/2 times steeper
    // than a straight ramp), but never more than a third of the span each side
    const easeLen = Math.max(EASE_MIN, Math.min(span / 3, (Math.PI / 2) * shape.peak * 0.8 / maxSlope));
    const points = [];
    for (let i = 0; i <= count; i++) {
        const t = i / count;
        const x = x0 + span * t;
        const base = yStart + (yEnd - yStart) * t;
        const edge = Math.min(x - x0, x1 - x) / easeLen;
        const ease = !easeEnds || edge >= 1 ? 1 : Math.sin((Math.max(0, edge) * Math.PI) / 2);
        const lift = shape.lift(x, t) * ease;
        points.push({ x, y: clampY(base - lift) });
    }
    capSlope(points, maxSlope);
    points.forEach(p => { p.y = Math.round(clampY(p.y) * 10) / 10; });
    return points;
}

// A drawn surface: only points that keep going the way the drawing started count (no overhangs), resampled
// to about one point per SAMPLE_STEP and sorted left to right
export function drawnProfile(raw) {
    if (raw.length < 2) return [];
    const kept = [raw[0]];
    let dir = 0;
    for (let i = 1; i < raw.length; i++) {
        const p = raw[i];
        const last = kept[kept.length - 1];
        const dx = p.x - last.x;
        if (!dir) {
            if (Math.abs(dx) < 4) continue;
            dir = Math.sign(dx);
        }
        if (dx * dir >= SAMPLE_STEP * 0.5) kept.push({ x: p.x, y: clampY(p.y) });
    }
    if (kept.length < 2) return [];
    kept[0] = { x: kept[0].x, y: clampY(kept[0].y) };
    return dir < 0 ? kept.reverse() : kept;
}

// The ground's surface height at x, along points sorted left to right (null outside them)
export function surfaceAt(points, x) {
    if (points.length < 2 || x < points[0].x || x > points[points.length - 1].x) return null;
    let lo = 0;
    let hi = points.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (points[mid].x <= x) lo = mid;
        else hi = mid;
    }
    const a = points[lo];
    const b = points[hi];
    return a.y + (b.y - a.y) * ((x - a.x) / ((b.x - a.x) || 1));
}

// Where the top of the ground crosses height y between points i and j (walking from i toward j)
function crossing(points, i, j, y) {
    const step = j > i ? 1 : -1;
    for (let k = i; k !== j; k += step) {
        const a = points[k];
        const b = points[k + step];
        const ya = a.y - GROUND_HALF;
        const yb = b.y - GROUND_HALF;
        if ((ya - y) * (yb - y) <= 0 && ya !== yb) return a.x + (b.x - a.x) * ((y - ya) / (yb - ya));
    }
    return points[j].x;
}

// Hollows that would hold water: { x0, x1, waterY, floorY, depth, width }, biggest first, none overlapping.
// The water line sits a little under the lower of the two rims.
export function dips(points, { minDepth = 12, minWidth = 40 } = {}) {
    const found = [];
    const seen = new Set();
    for (let i = 1; i < points.length - 1; i++) {
        if (!(points[i].y >= points[i - 1].y && points[i].y > points[i + 1].y)) continue;
        // Walk up both sides to the rims
        let l = i;
        while (l > 0 && points[l - 1].y <= points[l].y) l--;
        let r = i;
        while (r < points.length - 1 && points[r + 1].y <= points[r].y) r++;
        const key = l + ':' + r;
        if (seen.has(key)) continue;
        seen.add(key);
        const waterY = Math.max(points[l].y, points[r].y) - GROUND_HALF + 5;
        const floorY = points[i].y - GROUND_HALF;
        const depth = floorY - waterY;
        if (depth < minDepth) continue;
        const x0 = crossing(points, i, l, waterY);
        const x1 = crossing(points, i, r, waterY);
        if (x1 - x0 < minWidth) continue;
        found.push({ x0, x1, waterY, floorY, depth, width: x1 - x0 });
    }
    found.sort((a, b) => b.depth * b.width - a.depth * a.width);
    const kept = [];
    for (const d of found) {
        if (!kept.some(k => d.x0 < k.x1 && d.x1 > k.x0)) kept.push(d);
    }
    return kept;
}

// What a landscape will hold besides its ground: ponds in its dips, and for an ice lake the slab of ice
// over its basin. opts.ponds: whether to fill dips with water at all (an ice lake always has its water).
const POND_COUNT = { hills: 1, dunes: 2, draw: 2 };

export function planTerrain(kind, points, { ponds = true } = {}) {
    const plan = { kind, points, ponds: [], slab: null };
    if (points.length < 3) return plan;
    if (kind === 'icelake') {
        const lake = dips(points, { minDepth: 8, minWidth: 60 })[0];
        if (lake) {
            plan.ponds.push(lake);
            // The ice rests on both banks, its underside at the water line
            plan.slab = { x0: lake.x0 - 18, x1: lake.x1 + 18, y: lake.waterY - 6 };
        }
        return plan;
    }
    if (ponds && POND_COUNT[kind]) plan.ponds = dips(points).slice(0, POND_COUNT[kind]);
    return plan;
}

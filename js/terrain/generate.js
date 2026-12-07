// Terrain shapes: the ground's surface line, as points from left to right. Pure functions, no world access,
// so they can be tried from the console: (await import('/js/terrain/generate.js')).profile('hills', ...)
import { WORLD } from '../core/view.js';
import { rng } from '../physics/fracture.js';

export const SAMPLE_STEP = 16; // px between surface points
const TOP = 60; // the ground never rises above this...
const BOTTOM = WORLD.h - 20; // ...or sinks below this
const EASE_MIN = 90; // px at each end where the hills ease into the base line, so terrain starts where you pressed
const MAX_SLOPE = { hills: Math.tan((35 * Math.PI) / 180) }; // steep enough to be fun, gentle enough for cars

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

// The surface from x0 to x1 (either order). yStart and yEnd are the base heights at the two ends; the hills
// rise up to `height` px above the line between them (easing down to it at the ends unless easeEnds is
// false). Same inputs, same points.
export function profile(kind, x0, x1, yStart, yEnd, { height = 160, roughness = 0.45, seed = 1, easeEnds = true } = {}) {
    if (x1 < x0) [x0, x1, yStart, yEnd] = [x1, x0, yEnd, yStart];
    const span = x1 - x0;
    if (span < SAMPLE_STEP * 2) return [];
    const count = Math.max(2, Math.round(span / SAMPLE_STEP));
    const wave = fbm(seed, roughness);
    const wavelength = 380 - roughness * 120; // px per noise unit: rougher land has shorter hills
    const maxSlope = MAX_SLOPE[kind] || MAX_SLOPE.hills;
    // Wide enough that the ease itself is no steeper than the slope limit (a sine ease is π/2 times steeper
    // than a straight ramp), but never more than a third of the span each side
    const easeLen = Math.max(EASE_MIN, Math.min(span / 3, (Math.PI / 2) * height * 0.8 / maxSlope));
    const points = [];
    for (let i = 0; i <= count; i++) {
        const t = i / count;
        const x = x0 + span * t;
        const base = yStart + (yEnd - yStart) * t;
        const edge = Math.min(x - x0, x1 - x) / easeLen;
        const ease = !easeEnds || edge >= 1 ? 1 : Math.sin((Math.max(0, edge) * Math.PI) / 2);
        // The world's own x drives the noise, so a landscape keeps its shape wherever its span starts
        const lift = height * wave(x / wavelength) * ease;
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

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
const MAX_SLOPE = { hills: slope(35), dunes: slope(32), road: slope(18), icelake: slope(38), mountains: slope(48), volcano: slope(40), bridge: slope(72), stunt: slope(80) };
export const GROUND_HALF = 13; // half the ground stroke's thickness (terrain/build.js): water sits on top of it

// How wide a bridge's ravine is for a span: no more than 20 planks can cross it
export function bridgeGap(span) {
    return Math.min(800, span * 0.4);
}

// A stunt park's layout, left to right, as shares of its span: a run-up, a kicker ramp up to its lip, a pit,
// a landing ramp back down, a flat stretch (TNT), a rubber hump and a last flat (a glass pane)
export const STUNT = { kick: 0.1, lip: 0.3, land: 0.365, landEnd: 0.56, hump: 0.68, humpEnd: 0.84 };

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
function shapeOf(kind, { height, roughness, seed }, depth, span) {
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
    if (kind === 'bridge') {
        // Two cliffs with a ravine between them: tops that run flat into the edges (for the towers), steep
        // walls, and a rough floor
        const gap = bridgeGap(span);
        // Walls no steeper than the slope limit (a smoothstep is 1.5 times steeper than a ramp at its middle),
        // so capping never pushes them into the cliff tops; a narrow ravine comes out V-shaped
        const wall = Math.max(Math.min(60, gap * 0.15), (1.5 * depth) / (MAX_SLOPE.bridge * 0.95));
        const floor = fbm(seed + 31, 0.6);
        return {
            peak: height * 0.12,
            lift: (x, t) => {
                const d = gap / 2 - Math.abs(t - 0.5) * span; // px into the gap from the nearer edge (< 0: on a cliff)
                if (d <= 0) return height * 0.12 * wave(x / 300) * Math.min(1, -d / 120);
                const s = Math.min(1, d / wall);
                return -depth * (0.85 + 0.15 * floor(x / 120)) * s * s * (3 - 2 * s);
            }
        };
    }
    if (kind === 'stunt') {
        // Made, not grown: smooth ramps with no noise. The kicker curves up ever steeper to its lip (never
        // past about 36 degrees), the pit drops below the base line, and the landing ramp starts a little
        // lower than the lip, so a fast enough car clears the gap.
        const L = STUNT;
        const lip = Math.min(height * 0.6, (L.lip - L.kick) * span * 0.45);
        const landing = lip * 0.75;
        const pit = Math.min(60, depth);
        const most = MAX_SLOPE.stunt * 0.95;
        const gapW = (L.land - L.lip) * span;
        // Walls no steeper than the limit (smoothsteps), squeezed to fit a narrow pit (capping evens them out)
        let wallA = (1.5 * (lip + pit)) / most;
        let wallB = (1.5 * (landing + pit)) / most;
        const squeeze = Math.min(1, gapW / (wallA + wallB));
        wallA *= squeeze;
        wallB *= squeeze;
        const hump = Math.min(height * 0.3, (L.humpEnd - L.hump) * span * 0.25);
        const ss = s => s * s * (3 - 2 * s);
        return {
            peak: lip,
            lift: (x, t) => {
                if (t < L.kick) return 0;
                if (t < L.lip) return lip * ((t - L.kick) / (L.lip - L.kick)) ** 1.6;
                if (t < L.land) {
                    const a = (t - L.lip) * span;
                    const b = (L.land - t) * span;
                    if (a < wallA) return lip - (lip + pit) * ss(a / wallA);
                    if (b < wallB) return landing - (landing + pit) * ss(b / wallB);
                    return -pit;
                }
                if (t < L.landEnd) return (landing * (1 + Math.cos((Math.PI * (t - L.land)) / (L.landEnd - L.land)))) / 2;
                if (t >= L.hump && t < L.humpEnd) return hump * Math.sin((Math.PI * (t - L.hump)) / (L.humpEnd - L.hump)) ** 2;
                return 0;
            }
        };
    }
    if (kind === 'mountains') {
        // Ridged noise: sharp peaks where the noise crosses its middle and wide valleys between, on a slow swell
        const swell = fbm(seed + 5, 0.15);
        const wavelength = 460 - roughness * 160;
        const top = height * 2.2;
        return {
            peak: top,
            lift: x => {
                const ridge = 1 - Math.abs(2 * wave(x / wavelength) - 1);
                return top * (0.25 * swell(x / 900) + 0.75 * ridge ** 2.2);
            }
        };
    }
    if (kind === 'volcano') {
        // One cone in the middle of the span with a crater at the top, and low foothills either side. A
        // narrow drag makes a lower cone: one too steep for the slope limit would be flattened, crater and all.
        const half = 0.38 * span;
        const rim = 0.28; // the crater's radius, as a share of the cone's half-width
        const power = 1.15; // flanks a little steeper near the top
        const most = MAX_SLOPE.volcano * 0.8;
        const top = Math.min(height * 1.8, (most * (1 - rim) * half) / power);
        const crater = Math.min(70, top * 0.3, (MAX_SLOPE.volcano * 0.9 * rim * half * 2) / Math.PI);
        return {
            peak: top,
            lift: (x, t) => {
                const d = (Math.abs(t - 0.5) * span) / half;
                const foot = height * 0.08 * wave(x / 260);
                if (d >= 1) return foot;
                // The crater's walls curve in gently, so the slope limit doesn't flatten it away
                const cone = d <= rim ? top - crater * (1 + Math.cos((Math.PI * d) / rim)) / 2 : top * ((1 - d) / (1 - rim)) ** power;
                return Math.max(cone, foot);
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
    // A lake (or a ravine) can only be as deep as there is room under its banks
    const depth = Math.max(0, Math.min(height * (kind === 'bridge' ? 1.2 : 0.7), BOTTOM - Math.max(yStart, yEnd) - 30));
    const shape = shapeOf(kind, { height, roughness, seed }, depth, span);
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

// Snow on a mountain range: the runs of surface points above its snow line (none on low land)
function snowRuns(points) {
    const ys = points.map(p => p.y);
    const high = Math.min(...ys);
    const low = Math.max(...ys);
    if (low - high < 80) return [];
    const line = high + (low - high) * 0.28;
    const runs = [];
    let run = [];
    for (const p of points) {
        if (p.y <= line) {
            run.push(p);
            continue;
        }
        if (run.length >= 3) runs.push(run);
        run = [];
    }
    if (run.length >= 3) runs.push(run);
    return runs.slice(0, 6);
}

// What each kind is dressed with, at full width (fewer on a shorter span)
const PROPS = {
    hills: { tree: 3, rock: 3 },
    draw: { tree: 2, rock: 2 },
    dunes: { palm: 2 },
    road: { crate: 3, bump: 1 },
    icelake: { pine: 4 },
    mountains: { coal: 1, pine: 3, rock: 4 }, // the seam first: it needs a face, and the others fit round it
    volcano: { rock: 4 },
    bridge: { pine: 2, rock: 2 }
};
// slope: the steepest ground each stands on (rise over run; coal wants a face at least min steep);
// gap: px it keeps from other props
const PROP_RULES = {
    tree: { slope: 0.45, gap: 70 },
    pine: { slope: 0.6, gap: 50 },
    palm: { slope: 0.45, gap: 60 },
    rock: { slope: 0.3, gap: 60 },
    crate: { slope: 0.15, gap: 130 },
    bump: { slope: 0.08, gap: 160 },
    coal: { slope: 1.1, min: 0.35, gap: 120 }
};

function shuffle(list, rand) {
    for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
}

// One prop's description at x: { type, x, y (the top of the ground there), ...its size }. terrain/build.js
// turns it into bodies, and the ghost draws its outline.
function describeProp(type, kind, x, points, rand) {
    const y = surfaceAt(points, x) - GROUND_HALF;
    if (type === 'tree') return { type, x, y, h: 40 + rand() * 30, r: 16 + rand() * 10 };
    if (type === 'pine') return { type, x, y, h: 60 + rand() * 40 };
    if (type === 'palm') return { type, x, y, h: 60 + rand() * 30, lean: (rand() - 0.5) * 0.5 };
    if (type === 'rock') return { type, x, y, s: kind === 'mountains' ? 22 + rand() * 16 : 14 + rand() * 10, angle: rand() * Math.PI * 2 };
    if (type === 'crate') return { type, x, y, s: 28 + rand() * 10 };
    if (type === 'bump') return { type, x, y, w: 64 };
    return { type, x, y, n: 3 + Math.floor(rand() * 2) }; // a coal seam of n blocks running down the face
}

// Trees, rocks, crates and the rest for a kind, on spots gentle enough for each, clear of ponds and each other
function planProps(kind, points, ponds, seed) {
    const want = PROPS[kind];
    if (!want || points.length < 3) return [];
    // Clear of the ends (and of the tool rail when the land runs off the left edge)
    const margin = Math.min(100, (points[points.length - 1].x - points[0].x) * 0.12);
    const x0 = points[0].x + margin;
    const x1 = points[points.length - 1].x - margin;
    if (x1 - x0 < 120) return [];
    const rand = rng(seed * 1.37 + 0.71);
    const scale = Math.max(0.3, Math.min(1.4, (x1 - x0) / 1200));
    const ys = points.map(p => p.y);
    const high = Math.min(...ys);
    const low = Math.max(...ys);
    const wet = x => ponds.some(p => x > p.x0 - 30 && x < p.x1 + 30);
    const slopeAt = x => Math.abs(surfaceAt(points, x + 6) - surfaceAt(points, x - 6)) / 12;
    const taken = [];
    const props = [];
    for (const [type, n] of Object.entries(want)) {
        const rule = PROP_RULES[type];
        let spots = [];
        for (let x = x0; x <= x1; x += 8) {
            const s = slopeAt(x);
            if (s > rule.slope || s < (rule.min || 0) || wet(x)) continue;
            // A coal seam shows in a face partway up, not at the foot or the summit
            if (type === 'coal') {
                const y = surfaceAt(points, x);
                if (y < high + (low - high) * 0.2 || y > high + (low - high) * 0.85) continue;
            }
            spots.push(x);
        }
        if (type === 'palm' && ponds.length > 0) {
            // Palms grow by the water first, then wherever there is room
            const byWater = x => ponds.some(p => Math.min(Math.abs(x - p.x0), Math.abs(x - p.x1)) < 110);
            spots = [...shuffle(spots.filter(byWater), rand), ...shuffle(spots.filter(x => !byWater(x)), rand)];
        } else {
            shuffle(spots, rand);
        }
        const count = Math.max(1, Math.round(n * scale));
        let placed = 0;
        for (const x of spots) {
            if (placed >= count) break;
            if (taken.some(t => Math.abs(t - x) < rule.gap)) continue;
            taken.push(x);
            placed++;
            props.push(describeProp(type, kind, x, points, rand));
        }
    }
    return props;
}

// ---- Tunnels ------------------------------------------------------------------------------------------
export const TUNNEL_CLEAR = 100; // px of headroom between the tunnel's floor and its ceiling (a monster truck fits)
const TUNNEL_RISE = TUNNEL_CLEAR + 2 * GROUND_HALF; // from the floor stroke's centre line to the ceiling's
const TUNNEL_COVER = 40; // px the peak's surface keeps above the ceiling's, at least
// Walking down from a peak, climbing back up this much means the next mountain: far feet make a long tunnel,
// near ones (the bottom of the next valley) a short one that misses a lower peak further down the slope
const FOOT_REBOUNDS = [90, 45, 20];
const TUNNEL_GRADE = 0.3; // the steepest floor (rise over run)
export const TUNNEL_KINDS = ['mountains', 'volcano'];

// Walk from point i toward dir down to the foot of the slope: the lowest point before the land climbs
// rebound px back up (or the end of the land)
function footOf(points, i, dir, rebound) {
    let low = i;
    for (let k = i + dir; k >= 0 && k < points.length; k += dir) {
        if (points[k].y >= points[low].y) low = k;
        else if (points[low].y - points[k].y > rebound) break;
    }
    return points[low];
}

// A tunnel through one peak: a straight floor from slope to slope, and a ceiling TUNNEL_RISE above it. The
// surface is cut away where it runs between the two (the portals: x0..c0 and c1..x1), and the rock above
// the ceiling (c0..c1) is kept. The floor runs between the peak's feet, raised up the slopes as far as the
// rock over it allows when that makes the portals shorter: the best tunnel is long, under rock, with short
// cuttings. Returns { x0, x1, c0, c1, floor: [a, b], ceiling: [a, b] }, or null if no peak is tall enough.
export function planTunnel(points) {
    if (points.length < 5) return null;
    let best = null;
    // Out from the peak to where the surface drops under the ceiling, then under the floor; in between, it
    // must not climb back over the ceiling (the cut would leave a hole in a second hill)
    const walk = (p, end, dir, floorAt) => {
        const next = x => ((x + dir * 2 - end) * dir > 0 ? end : x + dir * 2); // stop at the foot
        let x = p.x;
        while (x !== end && surfaceAt(points, next(x)) < floorAt(next(x)) - TUNNEL_RISE) x = next(x);
        const c = x;
        while (x !== end && surfaceAt(points, next(x)) < floorAt(next(x))) {
            x = next(x);
            if (surfaceAt(points, x) < floorAt(x) - TUNNEL_RISE) return null;
        }
        return { c, x };
    };
    for (let i = 1; i < points.length - 1; i++) {
        const p = points[i];
        if (!(p.y <= points[i - 1].y && p.y < points[i + 1].y)) continue;
        for (const rebound of FOOT_REBOUNDS) {
            const L = footOf(points, i, -1, rebound);
            const R = footOf(points, i, 1, rebound);
            if (R.x - L.x < 200 || Math.abs(R.y - L.y) > (R.x - L.x) * TUNNEL_GRADE) continue;
            const feet = x => L.y + ((R.y - L.y) * (x - L.x)) / (R.x - L.x);
            const room = feet(p.x) - TUNNEL_RISE - p.y - TUNNEL_COVER; // how far the floor may rise
            for (let up = 0; up <= room; up += 6) {
                const floorAt = x => feet(x) - up;
                const a = walk(p, L.x, -1, floorAt);
                const b = walk(p, R.x, 1, floorAt);
                if (!a || !b || b.c - a.c < 60) continue;
                const score = b.c - a.c - (a.c - a.x) - (b.x - b.c);
                if (best && score <= best.score) continue;
                best = {
                    score,
                    x0: a.x, x1: b.x, c0: a.c, c1: b.c,
                    floor: [{ x: a.x, y: floorAt(a.x) }, { x: b.x, y: floorAt(b.x) }],
                    ceiling: [{ x: a.c, y: floorAt(a.c) - TUNNEL_RISE }, { x: b.c, y: floorAt(b.c) - TUNNEL_RISE }]
                };
            }
        }
    }
    return best;
}

// The space a tunnel opens up, as a polygon: the old surface over the portals, the ceiling under the rock,
// and back along the floor. Drawn in shadow, so the mountain keeps its outline with the tunnel in it.
export function tunnelHollow(points, t) {
    const at = x => ({ x, y: surfaceAt(points, x) });
    const between = (a, b) => points.filter(p => p.x > a + 1 && p.x < b - 1);
    return [
        at(t.x0), ...between(t.x0, t.c0), { ...t.ceiling[0] }, { ...t.ceiling[1] }, ...between(t.c1, t.x1), at(t.x1),
        { ...t.floor[1] }, { ...t.floor[0] }
    ];
}

// The surface with a tunnel's portals cut out: { left, cap, right }, each a list of points (left and right
// may be empty when the tunnel runs out at an end of the land)
export function tunnelPieces(points, t) {
    const at = x => ({ x, y: surfaceAt(points, x) });
    const between = (a, b) => points.filter(p => p.x > a + 1 && p.x < b - 1);
    const left = t.x0 > points[0].x + 1 ? [...between(-Infinity, t.x0), at(t.x0)] : [];
    const right = t.x1 < points[points.length - 1].x - 1 ? [at(t.x1), ...between(t.x1, Infinity)] : [];
    return { left, cap: [at(t.c0), ...between(t.c0, t.c1), at(t.c1)], right };
}

// What a landscape will hold besides its ground: ponds in its dips (an ice lake's water, a volcano's lava),
// an ice lake's slab, a mountain range's snow, a stunt park's rubber and the props. opts.ponds: whether to fill dips with water;
// opts.props: whether to dress it; opts.seed: which trees and rocks go where.
const POND_COUNT = { hills: 1, dunes: 2, draw: 2, mountains: 1, bridge: 1 };

// Where a bridge goes over a ravine: from the left cliff's edge to the right one's, at the top of the ground
function planBridge(points) {
    const x0 = points[0].x;
    const span = points[points.length - 1].x - x0;
    const mid = x0 + span / 2;
    const gap = bridgeGap(span);
    if (gap < 140) return null; // a shorter drag makes just the ravine
    // Walk from each cliff top toward the middle while the ground stays level with it
    const edge = dir => {
        let x = mid - (dir * gap) / 2 - dir * 24;
        const top = surfaceAt(points, x);
        if (top === null) return null;
        while (Math.abs(x - mid) > 10 && surfaceAt(points, x + dir * 2) <= top + 4) x += dir * 2;
        return { x, y: top - GROUND_HALF };
    };
    const a = edge(1); // the left cliff, walking right
    const b = edge(-1); // the right cliff, walking left
    if (!a || !b || b.x - a.x < 120 || Math.abs(b.y - a.y) > (b.x - a.x) * 0.5) return null;
    return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
}

// A stunt park's pit pond, the rubber on its hump, and its TNT and glass (props: at set places, not random)
function planStunt(plan, { ponds, props, lava }) {
    const { points } = plan;
    const x0 = points[0].x;
    const span = points[points.length - 1].x - x0;
    const at = t => x0 + span * t;
    const top = x => surfaceAt(points, x) - GROUND_HALF;
    // The pit holds water (or lava) up to a good way under its lower rim
    const mid = at((STUNT.lip + STUNT.land) / 2);
    const floorY = top(mid);
    const rim = Math.max(top(at(STUNT.lip)), top(at(STUNT.land)));
    const waterY = floorY - Math.min(90, (floorY - rim) * 0.6);
    if (ponds && floorY - waterY > 10) {
        let a = mid;
        while (a > at(STUNT.lip) && top(a - 2) > waterY) a -= 2;
        let b = mid;
        while (b < at(STUNT.land) && top(b + 2) > waterY) b += 2;
        if (b - a > 16) plan.ponds.push({ x0: a, x1: b, waterY, floorY, depth: floorY - waterY, width: b - a, ...(lava ? { fluid: 'lava' } : {}) });
    }
    const hump = points.filter(p => p.x >= at(STUNT.hump) && p.x <= at(STUNT.humpEnd));
    if (hump.length >= 3) plan.strips.push({ surface: 'rubber', points: hump });
    if (!props) return;
    // A row of TNT on the flat after the landing, apart so they don't stick together, then a glass pane
    const flatA = at(STUNT.landEnd) + 20;
    const flatB = at(STUNT.hump) - 20;
    const n = Math.max(0, Math.min(3, Math.floor((flatB - flatA) / 50)));
    const c = (flatA + flatB) / 2;
    for (let i = 0; i < n; i++) {
        const x = c + (i - (n - 1) / 2) * 50;
        plan.props.push({ type: 'tnt', x, y: top(x), s: 34 });
    }
    const gx = at((STUNT.humpEnd + 1) / 2);
    if (at(1) - gx > 40) plan.props.push({ type: 'glass', x: gx, y: top(gx), w: 14, h: 96 });
}

export function planTerrain(kind, points, { ponds = true, props = true, seed = 1, lava = false, tunnel = false } = {}) {
    // strips: thin ground lying on the ground, { surface, points } (a mountain's snow, a stunt park's rubber)
    const plan = { kind, points, ponds: [], slab: null, strips: [], props: [], bridge: null, tunnel: null };
    if (points.length < 3) return plan;
    if (tunnel && TUNNEL_KINDS.includes(kind)) plan.tunnel = planTunnel(points);
    // Nothing may pool or stand in a tunnel's portals, where the surface is cut away
    const portals = plan.tunnel ? [{ x0: plan.tunnel.x0 - 30, x1: plan.tunnel.c0 + 30 }, { x0: plan.tunnel.c1 - 30, x1: plan.tunnel.x1 + 30 }] : [];
    const dry = pond => !portals.some(q => pond.x0 < q.x1 && pond.x1 > q.x0);
    if (kind === 'icelake') {
        const lake = dips(points, { minDepth: 8, minWidth: 60 })[0];
        if (lake) {
            plan.ponds.push(lake);
            // The ice rests on both banks, its underside at the water line
            plan.slab = { x0: lake.x0 - 18, x1: lake.x1 + 18, y: lake.waterY - 6 };
        }
    } else if (kind === 'volcano') {
        // Lava in the crater: the highest hollow
        const crater = dips(points, { minDepth: 8, minWidth: 24 }).filter(dry).sort((a, b) => a.floorY - b.floorY)[0];
        if (crater) plan.ponds.push({ ...crater, fluid: 'lava' });
    } else if (ponds && POND_COUNT[kind]) {
        plan.ponds = dips(points).filter(dry).slice(0, POND_COUNT[kind]).map(p => (lava ? { ...p, fluid: 'lava' } : p));
    }
    if (kind === 'bridge') {
        plan.bridge = planBridge(points);
        // The river fills the ravine between the cliff edges (its floor's bumps would split it into puddles
        // for dips), and keeps well under the deck: lava would set it alight
        plan.ponds = [];
        const br = plan.bridge;
        if (br && ponds) {
            const floorY = Math.max(...points.filter(p => p.x > br.x0 && p.x < br.x1).map(p => p.y)) - GROUND_HALF;
            const waterY = Math.max(br.y0, br.y1) + 50;
            if (floorY - waterY > 8) {
                plan.ponds.push({ x0: br.x0, x1: br.x1, waterY, floorY, depth: floorY - waterY, width: br.x1 - br.x0, ...(lava ? { fluid: 'lava' } : {}) });
            }
        }
    }
    if (kind === 'mountains') plan.strips = snowRuns(points).map(run => ({ surface: 'snow', points: run }));
    if (kind === 'stunt') {
        planStunt(plan, { ponds, props, lava });
        return plan;
    }
    // Props keep off the ponds, and off the bridge and its towers
    const keepOff = [...plan.ponds, ...portals, ...(plan.bridge ? [{ x0: plan.bridge.x0 - 50, x1: plan.bridge.x1 + 50 }] : [])];
    if (props) plan.props = planProps(kind, points, keepOff, seed);
    return plan;
}

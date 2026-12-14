// Blasts as waves that travel (docs/tnt-blast.md). TNT, the bomb tool, gunpowder going bang and a gas cloud popping
// all start one here. A blast has an energy E in blocks (a 36x36 block of TNT is 1) and everything about distance goes
// by the scaled distance Z = r / E^(1/3), as real blasts scale: four blocks reach 1.6 times as far.
//
// The front runs out as a strong blast wave does, r ∝ t^(2/5): very fast at first, slowing as it spreads (a block's
// crosses BLAST_REACH px in STEPS steps). A body is hit once, in the step the front reaches its nearest point (not its
// centre), nearest first. The push is the pressure there times the width the body shows the blast, over its mass: a
// sheet flies, a thick dense block hardly moves, a tall plank turns over. Under that it lights, breaks, pops and warms
// things as blasts always did (materials.js blastHits). TNT the front reaches close by goes off with it
// (sympathetically, wet or not); further out it lights the fuse of dry TNT.
// Solid things shelter what is behind them, and a charge closed in blows out of its open side (stage 2: Shelter).
// Waves in flight are kept in Rewind's snapshots; the ring render/effects.js draws is the front.
import { playBoom } from '../audio/audio.js';
import { Body, Composite, REALISTIC_DENSITY, engine, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { burstSparks } from '../toys/common.js';
import { wakeBody } from './body-utils.js';
import { pointInConvex } from './geometry.js';
import { thicknessOf } from './heat.js';
import { blastHits, detonate, processMaterialEvents } from './materials.js';

export const BLAST_REACH = 320; // px: how far a block's wave reaches (where it would no longer move a grain of sand)...
const STEPS = 15; // ...in this many steps (the time scales as the reach does: E^(1/3))
const LEAST_STEPS = 4;
const Z0 = 50; // px (scaled): the fireball. Inside it the pressure is at its height; outside it falls as 1/Z²
const KICK = 28; // px a step: what a block's wave gives a 12 px plank of wood face on, inside the fireball
const PLANK = 12 * 0.4 * REALISTIC_DENSITY; // the mass of such a plank per px of width
const BY_MASS = 0.45; // the push goes as (exposed width over mass)^this: lighter for its size flies further
const FASTEST = 40; // px a step: no faster (Box2D would let it through what it hits)
const LIFT = 0.15; // a share of the push goes up, against gravity (things are thrown up off the ground)
const MOST_SPIN = 0.4; // rad a step
const SYMPATHETIC = 60; // px (scaled) from the charge's edge: TNT this close goes off with it...
const LIGHTS_FUSE = 0.08; // ...and dry TNT where the pressure is above this lights its fuse (about 160 px)

// { x, y, E, cube, reach, steps, t, half, heat, hit: Set, ring, base, shade (Shelter), channelled }
let waves = [];

// ---- Starting one -----------------------------------------------------------------------------------------
// A blast of energy E at pt. half: the size of the charge (half its width): distances are from its edge.
// heat: how much it warms what is at its centre (materials.js addHeat)
export function startBlast(pt, E, { half = 0, heat = 0 } = {}) {
    if (!(E > 0)) return;
    const cube = Math.cbrt(E);
    const reach = BLAST_REACH * cube + half;
    const ring = { x: pt.x, y: pt.y, maxR: reach, life: 1, r: 0 };
    state.shockwaves.push(ring);
    waves.push({
        x: pt.x, y: pt.y, E, cube, reach, steps: Math.max(LEAST_STEPS, Math.round(STEPS * cube)), t: 0, half, heat,
        hit: new Set(), ring, base: new Float32Array(BINS).fill(1), shade: new Array(BINS).fill(null), channelled: 1
    });
    state.shake = Math.min(22, Math.max(state.shake, 6 + 8 * cube));
    burstSparks(pt.x, pt.y, Math.min(80, Math.round(36 * cube)), ['#fb923c', '#fde047', '#f43f5e'], 3 + 4 * cube);
    playBoom(0.4 + 0.6 * cube);
}

// The pressure at scaled distance z, as a share of the fireball's
function pressure(z) {
    return z <= Z0 ? 1 : (Z0 / z) * (Z0 / z);
}

// ---- Where a body is ----------------------------------------------------------------------------------------
const near = { d: 0, x: 0, y: 0 };

// The point of b nearest (x, y), into near (d 0: inside it)
function nearestOf(b, x, y) {
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    let best = Infinity;
    for (const part of parts) {
        const vs = part.vertices;
        if (pointInConvex(vs, { x, y })) {
            near.d = 0;
            near.x = x;
            near.y = y;
            return near;
        }
        for (let i = 0; i < vs.length; i++) {
            const a = vs[i];
            const c = vs[(i + 1) % vs.length];
            const ex = c.x - a.x;
            const ey = c.y - a.y;
            const len2 = ex * ex + ey * ey;
            const s = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / len2)) : 0;
            const px = a.x + ex * s;
            const py = a.y + ey * s;
            const d = Math.hypot(px - x, py - y);
            if (d < best) {
                best = d;
                near.x = px;
                near.y = py;
            }
        }
    }
    near.d = best;
    return near;
}

// ---- Shelter and channelling (stage 2) --------------------------------------------------------------------
// Each wave looks out along BINS rays. Each ray keeps the shadows cast along it: [how far out, the share stopped].
// A body takes the pressure times how much of the wave reaches it along the rays it covers, each at the distance it
// starts along that ray (a little from the rays either side too: the wave bends round edges). Then it casts its own
// shadow along them: STOPS a 12 px thickness of it, by material, so a stone wall shelters what is behind it and a
// sheet of paper hardly does; a body the wave broke or popped stops half as much (it gave way). A shadow fills in
// with distance behind what cast it, gone FILL px (scaled) on.
// At the start, what closes the charge in (within CLOSE_IN of it, and not to be broken: fixed things, the ground,
// stone, metal and rubber at least HEAVIER times the charge's mass; a lighter one is what it throws) sends its share of the wave into the open rays: a charge on the ground throws more up and
// sideways, and one in a pipe fires out of its open end.
const BINS = 180;
const PER_RAD = BINS / (Math.PI * 2);
const STOPS = { stone: 0.7, metal: 0.8, rubber: 0.9, wood: 0.4, coal: 0.5, charcoal: 0.2, ice: 0.3, glass: 0.2, paper: 0.03, tnt: 0.4, balloon: 0 };
const STOPS_PLAIN = 0.5; // a thing with no material...
const STOPS_FIXED = 0.7; // ...fixed (the ground, walls)...
const STOPS_DROP = 0.05; // ...a drop or a grain
const MOST_STOPPED = 0.95; // (nothing stops all of it: some always gets round or through)
const BENDS = 0.2; // the share that comes from each of the rays either side
const FILL = 250; // px (scaled)
const CLOSES = new Set(['stone', 'metal', 'rubber']);
const HEAVIER = 4;
const CHARGE = 36 * 36 * 0.7 * REALISTIC_DENSITY; // the mass of a block of TNT
const CLOSE_IN = 15; // px (scaled) from the charge's edge: what closes it in is about this close (tamped)
const CHANNEL = 0.8; // the share of what the closed sides would have taken that goes out of the open ones...
const MOST_CHANNEL = 4; // ...up to this many times the wave
const CONTACT = 6; // px from the charge's edge: touching it. Nothing shelters it (and in stage 3 it takes the brunt)

function stopsOf(b) {
    const meta = b.customMeta;
    if (meta.isFluid) return STOPS_DROP;
    const s = meta.material !== undefined && STOPS[meta.material] !== undefined ? STOPS[meta.material] : b.isStatic ? STOPS_FIXED : STOPS_PLAIN;
    return Math.min(MOST_STOPPED, (s * thicknessOf(b)) / 12);
}

// How far out along the ray from (x, y) at angle a the convex part starts (Infinity: it misses)
function entry(vs, x, y, a) {
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let best = Infinity;
    for (let i = 0; i < vs.length; i++) {
        const p = vs[i];
        const q = vs[(i + 1) % vs.length];
        const ex = q.x - p.x;
        const ey = q.y - p.y;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((p.x - x) * ey - (p.y - y) * ex) / den;
        const u = ((p.x - x) * dy - (p.y - y) * dx) / den;
        if (t >= 0 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return best;
}

// The rays b covers, seen from (x, y), and how far out along each it starts: into rays and dists. d: its nearest
// point, for a ray that only grazes it. A part that holds the point covers every ray from 0.
const rays = [];
const dists = [];
function raysOf(b, x, y, d) {
    rays.length = 0;
    dists.length = 0;
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    for (const part of parts) {
        const vs = part.vertices;
        if (pointInConvex(vs, { x, y })) {
            for (let k = 0; k < BINS; k++) {
                rays.push(k);
                dists.push(0);
            }
            continue;
        }
        const mid = Math.atan2(part.position.y - y, part.position.x - x);
        let lo = Infinity;
        let hi = -Infinity;
        for (const v of vs) {
            let a = Math.atan2(v.y - y, v.x - x) - mid;
            if (a > Math.PI) a -= Math.PI * 2;
            else if (a < -Math.PI) a += Math.PI * 2;
            if (a < lo) lo = a;
            if (a > hi) hi = a;
        }
        const k0 = Math.floor((mid + lo) * PER_RAD);
        const k1 = Math.floor((mid + hi) * PER_RAD);
        for (let k = k0; k <= k1; k++) {
            const at = entry(vs, x, y, (k + 0.5) / PER_RAD);
            rays.push(((k % BINS) + BINS) % BINS);
            dists.push(Number.isFinite(at) ? at : d);
        }
    }
}

// How much of wave w gets out along ray k to distance d
function along(w, k, d) {
    let t = w.base[k];
    const sh = w.shade[k];
    if (sh) {
        const fill = FILL * w.cube;
        for (let i = 0; i < sh.length; i += 2) {
            const behind = d - sh[i];
            if (behind > 0.5) t *= 1 - sh[i + 1] * Math.max(0, 1 - behind / fill);
        }
    }
    return t;
}

// How much of wave w reaches the body over the rays it covers (raysOf first)
function openTo(w) {
    if (rays.length === 0) return 1;
    let sum = 0;
    for (let i = 0; i < rays.length; i++) {
        const k = rays[i];
        const d = dists[i];
        sum += along(w, k, d) * (1 - 2 * BENDS) + (along(w, (k + BINS - 1) % BINS, d) + along(w, (k + 1) % BINS, d)) * BENDS;
    }
    return sum / rays.length;
}

// The body casts its shadow along the rays it covers (raysOf first). Shadows that start within MERGE of the last one
// on a ray are one (a heap casts one shadow, not one per piece), and a ray keeps at most MOST_SHADES.
const MERGE = 12; // px
const MOST_SHADES = 8;
function block(w, share) {
    if (!(share > 0)) return;
    for (let i = 0; i < rays.length; i++) {
        const k = rays[i];
        const d = dists[i];
        const sh = w.shade[k] || (w.shade[k] = []);
        const n = sh.length;
        if (n > 0 && (Math.abs(d - sh[n - 2]) < MERGE || n >= MOST_SHADES * 2)) {
            sh[n - 2] = Math.min(sh[n - 2], d);
            sh[n - 1] = Math.min(MOST_STOPPED, 1 - (1 - sh[n - 1]) * (1 - share));
        } else {
            sh.push(d, share);
        }
    }
}

// What closes the charge in sends the wave out of the open sides (its first step)
function channel(w, all) {
    const r = CLOSE_IN * w.cube + w.half;
    const closed = new Uint8Array(BINS);
    for (const b of all) {
        const meta = b.customMeta;
        if (!meta || meta.consumed || meta.isFluid || b.isSensor) continue;
        if (!b.isStatic && !(CLOSES.has(meta.material) && b.mass >= HEAVIER * CHARGE * w.E)) continue;
        const bb = b.bounds;
        if (bb.min.x > w.x + r || bb.max.x < w.x - r || bb.min.y > w.y + r || bb.max.y < w.y - r) continue;
        const n = nearestOf(b, w.x, w.y);
        if (n.d > r) continue;
        raysOf(b, w.x, w.y, n.d);
        for (const k of rays) closed[k] = 1;
    }
    let shut = 0;
    for (let k = 0; k < BINS; k++) shut += closed[k];
    if (shut === 0 || shut === BINS) return;
    const share = shut / BINS;
    const more = Math.min(MOST_CHANNEL, 1 + (CHANNEL * share) / (1 - share));
    for (let k = 0; k < BINS; k++) if (!closed[k]) w.base[k] = more;
    w.channelled = more;
}

// ---- The push -----------------------------------------------------------------------------------------------
// The push of wave w on body b, struck along (nx, ny); f: the pressure there
function push(w, b, nx, ny, f) {
    // The width b shows the blast: its outline across the way the blast goes, and the middle of that
    const px = -ny;
    const py = nx;
    let lo = Infinity;
    let hi = -Infinity;
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    for (const part of parts) {
        for (const v of part.vertices) {
            const s = v.x * px + v.y * py;
            if (s < lo) lo = s;
            if (s > hi) hi = s;
        }
    }
    const width = Math.max(1, hi - lo);
    const off = (lo + hi) / 2 - (b.position.x * px + b.position.y * py);
    const dv = Math.min(FASTEST, KICK * w.cube * f * Math.pow((width * PLANK) / Math.max(1e-6, b.mass), BY_MASS));
    const g = engine.gravity;
    const gl = Math.hypot(g.x, g.y);
    const ux = gl > 0 ? -g.x / gl : 0;
    const uy = gl > 0 ? -g.y / gl : 0;
    wakeBody(b);
    Body.setVelocity(b, { x: b.velocity.x + (nx + ux * LIFT) * dv, y: b.velocity.y + (ny + uy * LIFT) * dv });
    // Pushed off its middle, it turns
    const k2 = b.inertia / b.mass;
    if (Number.isFinite(k2) && k2 > 0) {
        const spin = Math.max(-MOST_SPIN, Math.min(MOST_SPIN, (-off * dv) / k2));
        Body.setAngularVelocity(b, b.angularVelocity + spin);
    }
}

// ---- Each step --------------------------------------------------------------------------------------------
export const blastTimes = { waves: 0, rays: 0, breaks: 0 }; // ms in all, for js/dev/blastlab.js
// Moves every wave's front on and hits what it reaches this step, nearest first (before the physics step: loop.js)
export function stepBlasts() {
    if (waves.length === 0) return;
    const t0 = performance.now();
    let inRays = 0;
    const all = Composite.allBodies(world);
    const going = waves;
    const boom = [];
    waves = [];
    for (const w of going) {
        if (w.t === 0) channel(w, all);
        const from = w.t === 0 ? -1 : w.reach * Math.pow(w.t / w.steps, 0.4);
        w.t++;
        const to = w.reach * Math.pow(w.t / w.steps, 0.4);
        w.ring.r = to;
        const hits = [];
        for (let i = 0; i < all.length; i++) {
            const b = all[i];
            const meta = b.customMeta;
            if (!meta || meta.consumed || w.hit.has(b)) continue;
            const bb = b.bounds;
            // (outside the ring's box: not reached yet)
            if (bb.min.x > w.x + to || bb.max.x < w.x - to || bb.min.y > w.y + to || bb.max.y < w.y - to) continue;
            const n = nearestOf(b, w.x, w.y);
            if (n.d > to || n.d <= from) continue;
            hits.push({ b, d: n.d, x: n.x, y: n.y });
        }
        hits.sort((p, q) => p.d - q.d);
        for (const h of hits) {
            const b = h.b;
            if (b.customMeta.consumed) continue;
            w.hit.add(b);
            const edge = Math.max(0, h.d - w.half);
            const contact = edge < CONTACT;
            const r0 = performance.now();
            raysOf(b, w.x, w.y, h.d);
            const open = openTo(w);
            inRays += performance.now() - r0;
            const f = pressure(edge / w.cube) * (contact ? Math.max(1, open) : open);
            let nx = h.x - w.x;
            let ny = h.y - w.y;
            let len = Math.hypot(nx, ny);
            if (len < 0.5) {
                nx = b.position.x - w.x;
                ny = b.position.y - w.y;
                len = Math.hypot(nx, ny);
            }
            if (len > 0.001) {
                nx /= len;
                ny /= len;
            } else {
                nx = 0;
                ny = -1;
            }
            if (b.customMeta.material === 'tnt' && edge < SYMPATHETIC * w.cube && (contact || open > 0.5)) {
                boom.push(b);
                block(w, stopsOf(b));
                continue;
            }
            if (!b.isStatic) push(w, b, nx, ny, f);
            blastHits(b, Math.min(1, f), w.heat, { x: h.x, y: h.y }, f > LIGHTS_FUSE);
            const stops = stopsOf(b);
            block(w, state.pendingShatter.has(b) || state.pendingPop.has(b) ? stops / 2 : stops);
        }
        if (w.t < w.steps) waves.push(w);
    }
    // What the wave broke breaks now, where it struck, and its pieces fly as it was pushed
    const t1 = performance.now();
    processMaterialEvents();
    blastTimes.breaks += performance.now() - t1;
    blastTimes.waves += t1 - t0;
    blastTimes.rays += inRays;
    boom.forEach(detonate);
}

// ---- Rewind and Clear ---------------------------------------------------------------------------------------
const copyWave = (w, hit) => ({ ...w, hit, base: w.base.slice(), shade: w.shade.map(sh => sh && sh.slice()) });

export function blastSnapshot() {
    return waves.length === 0 ? null : waves.map(w => copyWave(w, [...w.hit]));
}

export function restoreBlasts(snap) {
    waves = snap ? snap.map(w => copyWave(w, new Set(w.hit))) : [];
}

export function clearBlasts() {
    waves = [];
}

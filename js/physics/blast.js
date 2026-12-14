// Blasts as waves that travel (docs/tnt-blast.md, stage 1). TNT, the bomb tool, gunpowder going bang and a gas cloud
// popping all start one here. A blast has an energy E in blocks (a 36x36 block of TNT is 1) and everything about
// distance goes by the scaled distance Z = r / E^(1/3), as real blasts scale: four blocks reach 1.6 times as far.
//
// The front runs out as a strong blast wave does, r ∝ t^(2/5): very fast at first, slowing as it spreads (a block's
// crosses REACH px in STEPS steps). A body is hit once, in the step the front reaches its nearest point (not its
// centre). The push is the pressure there times the width the body shows the blast, over its mass: a sheet flies, a
// thick dense block hardly moves, a tall plank turns over. Under that it lights, breaks, pops and warms things as
// blasts always did (materials.js blastHits). TNT the front reaches close by goes off with it (sympathetically, wet
// or not); further out it lights the fuse of dry TNT.
// Waves in flight are kept in Rewind's snapshots; the ring render/effects.js draws is the front.
import { playBoom } from '../audio/audio.js';
import { Body, Composite, REALISTIC_DENSITY, engine, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { burstSparks } from '../toys/common.js';
import { wakeBody } from './body-utils.js';
import { pointInConvex } from './geometry.js';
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

let waves = []; // { x, y, E, cube, reach, steps, t, half, heat, hit: Set, ring }

// ---- Starting one -----------------------------------------------------------------------------------------
// A blast of energy E at pt. half: the size of the charge (half its width): distances are from its edge.
// heat: how much it warms what is at its centre (materials.js addHeat)
export function startBlast(pt, E, { half = 0, heat = 0 } = {}) {
    if (!(E > 0)) return;
    const cube = Math.cbrt(E);
    const reach = BLAST_REACH * cube + half;
    const ring = { x: pt.x, y: pt.y, maxR: reach, life: 1, r: 0 };
    state.shockwaves.push(ring);
    waves.push({ x: pt.x, y: pt.y, E, cube, reach, steps: Math.max(LEAST_STEPS, Math.round(STEPS * cube)), t: 0, half, heat, hit: new Set(), ring });
    state.shake = Math.min(22, Math.max(state.shake, 6 + 8 * cube));
    burstSparks(pt.x, pt.y, Math.min(80, Math.round(36 * cube)), ['#fb923c', '#fde047', '#f43f5e'], 3 + 4 * cube);
    playBoom(0.4 + 0.6 * cube);
}

// The pressure at scaled distance z, as a share of the fireball's
function pressure(z) {
    return z <= Z0 ? 1 : (Z0 / z) * (Z0 / z);
}

// ---- Each step ----------------------------------------------------------------------------------------------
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

// The push of wave w on body b, whose nearest point is at distance d along (nx, ny); f: the pressure there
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

// Moves every wave's front on and hits what it reaches this step (before the physics step: loop.js)
export function stepBlasts() {
    if (waves.length === 0) return;
    const all = Composite.allBodies(world);
    const going = waves;
    const boom = [];
    waves = [];
    for (const w of going) {
        const from = w.t === 0 ? -1 : w.reach * Math.pow(w.t / w.steps, 0.4);
        w.t++;
        const to = w.reach * Math.pow(w.t / w.steps, 0.4);
        w.ring.r = to;
        for (let i = 0; i < all.length; i++) {
            const b = all[i];
            const meta = b.customMeta;
            if (!meta || meta.consumed || w.hit.has(b)) continue;
            const bb = b.bounds;
            // (outside the ring's box: not reached yet)
            if (bb.min.x > w.x + to || bb.max.x < w.x - to || bb.min.y > w.y + to || bb.max.y < w.y - to) continue;
            const n = nearestOf(b, w.x, w.y);
            if (n.d > to || n.d <= from) continue;
            w.hit.add(b);
            const edge = Math.max(0, n.d - w.half);
            const f = pressure(edge / w.cube);
            let nx = n.x - w.x;
            let ny = n.y - w.y;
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
            const pt = { x: n.x, y: n.y }; // (glass cracks out from where the wave struck it)
            if (meta.material === 'tnt' && edge < SYMPATHETIC * w.cube) {
                boom.push(b);
                continue;
            }
            if (!b.isStatic) push(w, b, nx, ny, f);
            blastHits(b, f, w.heat, pt, f > LIGHTS_FUSE);
        }
        if (w.t < w.steps) waves.push(w);
    }
    // What the wave broke breaks now, where it struck, and its pieces fly as it was pushed
    processMaterialEvents();
    boom.forEach(detonate);
}

// ---- Rewind and Clear ---------------------------------------------------------------------------------------
export function blastSnapshot() {
    return waves.length === 0 ? null : waves.map(w => ({ ...w, hit: [...w.hit] }));
}

export function restoreBlasts(snap) {
    waves = snap ? snap.map(w => ({ ...w, hit: new Set(w.hit) })) : [];
}

export function clearBlasts() {
    waves = [];
}

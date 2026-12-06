// Black holes and white holes.
import { playFxNote } from '../audio/audio.js';
import { Body, Composite, REALISTIC_GRAVITY_SCALE, REALISTIC_GRAVITY_Y, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { refreshJellyMembers } from '../physics/jelly.js';
import { autoSaveScene } from '../scene/serialize.js';
import { burstSparks, consumeBodies } from './common.js';
import { showToast } from '../ui/toast.js';

const WELL_REACH = 650;
// ---- Black holes & white holes --------------------------------------
export function placeAttractor(pt, invert) {
    let mode = state.wellMode;
    if (invert) mode = mode === 'pull' ? 'push' : 'pull';
    const well = { x: pt.x, y: pt.y, mode, strength: state.wellStrength, swallow: state.wellSwallow };
    state.attractors.push(well);
    state.actionHistory.push({ bodies: [], constraints: [], attractor: well });
    const live = state.gravityEnabled ? '' : ' Turn on gravity to set it loose.';
    showToast((mode === 'pull' ? 'Black Hole placed!' : 'White Hole placed!') + live);
    autoSaveScene();
}

export function applyGravityWells(bodies) {
    if (state.attractors.length === 0) return;
    const worldG = REALISTIC_GRAVITY_Y * REALISTIC_GRAVITY_SCALE; // forces below are in "world gravity" units
    for (let w = 0; w < state.attractors.length; w++) {
        const well = state.attractors[w];
        const sign = well.mode === 'push' ? -1 : 1;
        const swirl = well.mode === 'pull' ? 0.15 : 0; // a sideways tug makes matter spiral in
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (b.isStatic) continue;
            const dx = well.x - b.position.x;
            const dy = well.y - b.position.y;
            const dist = Math.hypot(dx, dy);
            if (dist > WELL_REACH || dist < 0.001) continue;
            // 8x world gravity at 50px, 1x at 400px: strong enough to beat gravity across most of the screen
            const accel = (worldG * well.strength * 4) / (Math.max(dist, 25) / 100);
            const f = accel * b.mass;
            const nx = dx / dist;
            const ny = dy / dist;
            wakeBody(b);
            b.force.x += (nx * sign - ny * swirl) * f;
            b.force.y += (ny * sign + nx * swirl) * f;
            // Drag in the accretion disc: orbits decay, so things spiral in instead of circling forever
            if (sign > 0 && dist < 220) {
                const keep = 1 - 0.05 * well.strength * (1 - dist / 220);
                Body.setVelocity(b, { x: b.velocity.x * keep, y: b.velocity.y * keep });
            }
        }
    }
}

// How far point p is from body b: 0 when it is inside
function distanceToBody(b, p) {
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    let best = Infinity;
    for (const part of parts) {
        const v = part.vertices;
        if (Matter.Vertices.contains(v, p)) return 0;
        for (let i = 0; i < v.length; i++) {
            const a = v[i];
            const c = v[(i + 1) % v.length];
            const ex = c.x - a.x;
            const ey = c.y - a.y;
            const len2 = ex * ex + ey * ey;
            const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / len2)) : 0;
            best = Math.min(best, Math.hypot(p.x - (a.x + ex * t), p.y - (a.y + ey * t)));
        }
    }
    return best;
}

const MAX_SHARDS = 36;
const MAX_WORLD_BODIES = 1500; // past this, big things are eaten whole instead of shredded

// Tidal forces tear a big body into small chunks the hole can eat one by one
function shredBody(b) {
    const { min, max } = b.bounds;
    const cell = Math.max(12, Math.sqrt(b.area / MAX_SHARDS));
    let points = [];
    for (let y = min.y + cell / 2; y < max.y; y += cell) {
        for (let x = min.x + cell / 2; x < max.x; x += cell) {
            if (distanceToBody(b, { x, y }) === 0) points.push({ x, y });
        }
    }
    if (points.length < 2) points = (b.parts.length > 1 ? b.parts.slice(1) : [b]).map(p => ({ ...p.position }));
    if (points.length > MAX_SHARDS) {
        const stride = points.length / MAX_SHARDS;
        points = Array.from({ length: MAX_SHARDS }, (_, i) => points[Math.floor(i * stride)]);
    }
    const color = (b.customMeta && b.customMeta.color) || '#a78bfa';
    const size = Math.max(12, cell * 0.8);
    const shards = points.map(p => {
        const s = createPrimitiveShape(Math.random() < 0.5 ? 'square' : 'triangle', p.x, p.y, size, size, color, false);
        if (!s) return null;
        Body.setAngle(s, Math.random() * Math.PI * 2);
        // Keep the body's motion, spin included
        const w = b.angularVelocity;
        Body.setVelocity(s, {
            x: b.velocity.x - w * (p.y - b.position.y),
            y: b.velocity.y + w * (p.x - b.position.x)
        });
        s.frictionAir = b.frictionAir;
        s.customMeta.shard = true;
        s.customMeta.wasConsumed = true; // rewinding to before the shredding takes the shards away again
        return s;
    }).filter(Boolean);
    consumeBodies([b], false);
    if (shards.length > 0) Composite.add(world, shards);
    burstSparks(b.position.x, b.position.y, 20, ['#c4b5fd', '#f472b6', '#818cf8', color], 4);
    playFxNote('A2', 0.5, 160);
}

export function swallowIntoWells(bodies, constrained) {
    let eaten = null;
    let shredded = null;
    let torn = null;
    const canShred = bodies.length < MAX_WORLD_BODIES;
    for (let w = 0; w < state.attractors.length; w++) {
        const well = state.attractors[w];
        if (well.mode !== 'pull' || !well.swallow) continue;
        const horizon = 10 + well.strength * 6;
        const h2 = horizon * horizon;
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (b.isStatic) continue;
            const meta = b.customMeta;
            if (meta && (meta.consumed || meta.isHero)) continue; // the golden ball is too dense to eat
            // A jelly is eaten bead by bead, and each bead takes its springs with it
            const isBead = !!(meta && meta.isJellyNode);
            // Anything touching the core: joints are ripped off, and big things are torn apart
            const isJointed = !isBead && constrained.has(b);
            const isBig = !isBead && Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y) > horizon * 2.4;
            const reach = horizon * 0.6;
            if ((isJointed || isBig)
                && well.x > b.bounds.min.x - reach && well.x < b.bounds.max.x + reach
                && well.y > b.bounds.min.y - reach && well.y < b.bounds.max.y + reach
                && distanceToBody(b, well) <= reach) {
                if (isJointed) (torn || (torn = [])).push(b);
                if (isBig && canShred && !(meta && meta.isFluid)) {
                    (shredded || (shredded = new Set())).add(b);
                    continue;
                }
            }
            if (isJointed) continue; // torn loose now: it can be eaten from the next step on
            // Closest point of this step's path, so fast bodies can't skip over the core
            const px = b.positionPrev.x;
            const py = b.positionPrev.y;
            const sx = b.position.x - px;
            const sy = b.position.y - py;
            const len2 = sx * sx + sy * sy;
            const t = len2 > 0 ? Math.max(0, Math.min(1, ((well.x - px) * sx + (well.y - py) * sy) / len2)) : 1;
            const dx = well.x - (px + sx * t);
            const dy = well.y - (py + sy * t);
            if (dx * dx + dy * dy < h2) {
                (eaten || (eaten = [])).push(b);
            }
        }
    }
    if (torn) {
        const set = new Set(torn);
        const joints = Composite.allConstraints(world).filter(c => set.has(c.bodyA) || set.has(c.bodyB));
        if (joints.length > 0) Composite.remove(world, joints);
    }
    if (shredded) shredded.forEach(shredBody);
    if (eaten) {
        consumeBodies(eaten, false);
        if (eaten.some(b => b.customMeta && b.customMeta.isJellyNode)) {
            // What is left of a bitten jelly closes up; scraps too small to be a jelly go down too
            const crumbs = refreshJellyMembers();
            if (crumbs.length > 0) {
                consumeBodies(crumbs, false);
                refreshJellyMembers();
            }
        }
        const big = eaten.find(b => !(b.customMeta && b.customMeta.isFluid));
        if (big) {
            burstSparks(big.position.x, big.position.y, 14, ['#c4b5fd', '#f472b6', '#818cf8'], 3);
            playFxNote('C3', 0.5, 120);
        }
    }
}

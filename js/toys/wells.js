// Black holes and white holes.
import { playFxNote } from '../audio/audio.js';
import { Body, REALISTIC_GRAVITY_SCALE, REALISTIC_GRAVITY_Y } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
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

export function swallowIntoWells(bodies, constrained) {
    let eaten = null;
    for (let w = 0; w < state.attractors.length; w++) {
        const well = state.attractors[w];
        if (well.mode !== 'pull' || !well.swallow) continue;
        const horizon = 10 + well.strength * 6;
        const h2 = horizon * horizon;
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (b.isStatic || constrained.has(b)) continue;
            const meta = b.customMeta;
            if (meta && (meta.isJellyNode || meta.consumed || meta.isHero)) continue; // the golden ball is too dense to eat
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
    if (eaten) {
        consumeBodies(eaten, false);
        const big = eaten.find(b => !(b.customMeta && b.customMeta.isFluid));
        if (big) {
            burstSparks(big.position.x, big.position.y, 14, ['#c4b5fd', '#f472b6', '#818cf8'], 3);
            playFxNote('C3', 0.5, 120);
        }
    }
}

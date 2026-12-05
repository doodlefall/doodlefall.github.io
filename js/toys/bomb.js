// The bomb tool.
import { playBoom } from '../audio/audio.js';
import { updateChallengeHud } from '../challenges/challenge.js';
import { Body, Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
import { setGravityState } from '../scene/simulation.js';
import { burstSparks } from './common.js';
import { resumeFromRewind } from './rewind.js';

// ---- Bomb ------------------------------------------------------------
export function detonateBomb(pt) {
    if (state.timePaused) resumeFromRewind();
    if (!state.gravityEnabled) setGravityState(true);
    const radius = 110 + state.brushSize * 6;
    const power = state.bombPower;
    const bodies = Composite.allBodies(world);
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.isStatic) continue;
        const dx = b.position.x - pt.x;
        const dy = b.position.y - pt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;
        const falloff = 1 - dist / radius;
        const nx = dist > 0.001 ? dx / dist : 0;
        const ny = dist > 0.001 ? dy / dist : -1;
        // Heavy things budge less than light ones
        const kick = (power * 16 * falloff) / Math.pow(Math.max(0.5, b.mass), 0.25);
        wakeBody(b);
        Body.setVelocity(b, {
            x: b.velocity.x + nx * kick,
            y: b.velocity.y + ny * kick - power * 2 * falloff
        });
        Body.setAngularVelocity(b, b.angularVelocity + (Math.random() - 0.5) * 0.4 * falloff * power);
    }
    state.shockwaves.push({ x: pt.x, y: pt.y, maxR: radius, life: 1 });
    state.shake = Math.min(18, 6 + power * 5);
    burstSparks(pt.x, pt.y, 36, ['#fb923c', '#fde047', '#f43f5e'], 3 + power * 4);
    playBoom(power);
    if (state.challenge) {
        state.challenge.used++;
        updateChallengeHud();
    }
}

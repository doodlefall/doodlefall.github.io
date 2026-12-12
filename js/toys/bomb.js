// The bomb tool, and the blast that bombs and TNT share.
import { playBoom } from '../audio/audio.js';
import { updateChallengeHud } from '../challenges/challenge.js';
import { Body, Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
import { setGravityState } from '../scene/simulation.js';
import { blastHits, setExploder } from '../physics/materials.js';
import { physicsRandom } from '../physics/random.js';
import { burstSparks, consumeBodies } from './common.js';
import { resumeFromRewind } from './rewind.js';

// ---- Bomb ------------------------------------------------------------
export function detonateBomb(pt) {
    if (state.timePaused) resumeFromRewind();
    if (!state.gravityEnabled) setGravityState(true);
    blast(pt, 110 + state.brushSize * 6, state.bombPower, { costsPiece: true, heat: 0.6 });
}

// A blast at pt: shoves everything within radius away (light things more than heavy ones), and lights,
// breaks and pops materials (physics/materials.js). heat: how much it warms things at its centre.
export function blast(pt, radius, power, { costsPiece = false, heat = 0 } = {}) {
    const bodies = Composite.allBodies(world);
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const dx = b.position.x - pt.x;
        const dy = b.position.y - pt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;
        const falloff = 1 - dist / radius;
        blastHits(b, falloff, heat, pt);
        if (b.isStatic) continue;
        const nx = dist > 0.001 ? dx / dist : 0;
        const ny = dist > 0.001 ? dy / dist : -1;
        // Heavy things budge less than light ones
        const kick = (power * 16 * falloff) / Math.pow(Math.max(0.5, b.mass), 0.25);
        wakeBody(b);
        Body.setVelocity(b, {
            x: b.velocity.x + nx * kick,
            y: b.velocity.y + ny * kick - power * 2 * falloff
        });
        Body.setAngularVelocity(b, b.angularVelocity + (physicsRandom() - 0.5) * 0.4 * falloff * power);
    }
    state.shockwaves.push({ x: pt.x, y: pt.y, maxR: radius, life: 1 });
    state.shake = Math.min(18, Math.max(state.shake, 6 + power * 5));
    burstSparks(pt.x, pt.y, 36, ['#fb923c', '#fde047', '#f43f5e'], 3 + power * 4);
    playBoom(power);
    if (costsPiece && state.challenge) {
        state.challenge.used++;
        updateChallengeHud();
    }
}

// TNT going off: the block goes, and blasts by its size (a 40x40 block about like a normal bomb)
function explodeTnt(b) {
    const pt = { x: b.position.x, y: b.position.y };
    const size = Math.sqrt(b.area);
    consumeBodies([b], true);
    blast(pt, 80 + size * 1.6, 0.6 + Math.min(1.2, size / 50), { heat: 1 });
}
setExploder(explodeTnt);

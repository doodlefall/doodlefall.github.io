// Magnets: click to place one (Shift-click for one that pushes). It pulls things made of metal, and nothing else,
// harder the nearer they are; metal glowing past about 770 °C (heat 0.77, its Curie point) isn't pulled. A loose
// magnet is pulled back as hard, so one on a rope or a car picks scrap up, and one near a fixed metal beam is drawn
// to it. A magnet is a body (meta.magnet: { pull, strength }): it is saved, undone, erased and moved as any other.
import { Body } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot, wakeBody } from '../physics/body-utils.js';
import { FLAG, has } from '../matter/registry.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { addForce } from '../physics/forces.js';
import { poweredShare } from '../physics/electricity.js';

const G = 0.00045 * 0.95; // gravity's pull on a unit of mass, in the game's force units
const RANGE = 260; // px a magnet of strength 1 reaches
const NEAR = 60; // px: at this far from its face it pulls metal three times as hard as gravity...
const AT_NEAR = 3;
const MOST = 12; // ...and never more than this many times
const FACE = 22; // px from a magnet's middle to its face, about
const CURIE = 0.77;
export const MAGNET_W = 48;
export const MAGNET_H = 30;

export function makeMagnet(p, repel, angle = 0) {
    const body = createPrimitiveShape('rectangle', p.x, p.y, MAGNET_W, MAGNET_H, repel ? '#3b82f6' : '#ef4444', state.magnetFixed);
    if (!body) return null;
    body.customMeta.magnet = { pull: !repel, strength: state.magnetStrength };
    if (state.magnetElectric) body.customMeta.magnet.electric = true; // (pulls only while a current runs through it)
    if (angle) Body.rotate(body, angle);
    recordPoseSnapshot(body);
    return body;
}

// Each physics step (loop.js)
export function applyMagnets(all) {
    let magnets = null;
    for (let i = 0; i < all.length; i++) {
        const m = all[i].customMeta;
        if (m && m.magnet && !m.consumed) (magnets || (magnets = [])).push(all[i]);
    }
    if (!magnets) return;
    for (const mag of magnets) {
        const { pull, electric } = mag.customMeta.magnet;
        const strength = electric ? mag.customMeta.magnet.strength * poweredShare(mag.customMeta.amps) : mag.customMeta.magnet.strength;
        if (!(strength > 0)) continue; // (an electromagnet with no current: nothing)
        const range = RANGE * Math.sqrt(strength);
        const face = FACE * (mag.customMeta.magnet.size > 0 ? mag.customMeta.magnet.size : 1); // (the Select tool's scaling)
        const sign = pull ? 1 : -1;
        for (let i = 0; i < all.length; i++) {
            const b = all[i];
            const meta = b.customMeta;
            if (b === mag || !meta || !has(meta.material, FLAG.magnetic) || meta.consumed || (meta.hottest || meta.heat || 0) > CURIE) continue;
            if (b.isStatic && mag.isStatic) continue;
            const dx = mag.position.x - b.position.x;
            const dy = mag.position.y - b.position.y;
            const dist = Math.hypot(dx, dy);
            const size = Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y) / 2;
            if (dist > range + size || dist < 1e-6) continue;
            const d = Math.max(12, dist - face - size * 0.5);
            const fall = Math.max(0, 1 - (dist / (range + size)) ** 2); // (it fades out at the edge of its reach)
            const a = Math.min(MOST, AT_NEAR * strength * (NEAR / d) ** 2) * G * fall;
            // The pull on the lighter of the two moves it: the heavier is pulled as hard, and moves less
            const f = a * (b.isStatic ? mag.mass : mag.isStatic ? b.mass : Math.min(b.mass, mag.mass * 4));
            const fx = (dx / dist) * f * sign;
            const fy = (dy / dist) * f * sign;
            if (!b.isStatic) {
                addForce(b, fx, fy);
                wakeBody(b);
            }
            if (!mag.isStatic) {
                addForce(mag, -fx, -fy);
                wakeBody(mag);
            }
        }
    }
}

// Fans: drag to place one blowing the way of the drag. The wind pushes what is in front of it by how big it is, not
// how heavy, so light things (paper, balloons, drops of water, sand) fly and heavy ones barely move; it weakens with
// distance and spreads a little. It blows smoke and steam along too (physics/gas.js blowGas). A loose fan is pushed
// back the other way, so one on a car or a raft drives it. A fan is a body (meta.fan: { power }), blowing along its
// own x axis: it turns with the body, and is saved, undone, erased and moved as any other.
import { Body } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot, wakeBody } from '../physics/body-utils.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { addForce } from '../physics/forces.js';
import { blowGas } from '../physics/gas.js';

const REACH = 340; // px a fan of power 1 blows
const WIND = 1.3e-5; // force on a thing as wide as 1 px, right in front of a fan of power 1
const SPREAD = 0.3; // the wind widens this much a px out...
const MOUTH = 22; // ...from this half-width at the fan
const PUSH = 0.0024; // how hard a loose fan is pushed back, at power 1 (a rocket on a body of mass 3 or so)
export const FAN_W = 24;
export const FAN_H = 44;

export function makeFan(p, angle) {
    const body = createPrimitiveShape('rectangle', p.x, p.y, FAN_W, FAN_H, '#38bdf8', state.fanFixed);
    if (!body) return null;
    body.customMeta.fan = { power: state.fanPower };
    if (angle) Body.rotate(body, angle);
    recordPoseSnapshot(body);
    return body;
}

// Each physics step (loop.js)
export function applyFans(all) {
    let fans = null;
    for (let i = 0; i < all.length; i++) {
        const m = all[i].customMeta;
        if (m && m.fan && !m.consumed) (fans || (fans = [])).push(all[i]);
    }
    if (!fans) return;
    for (const fan of fans) {
        const power = fan.customMeta.fan.power;
        const size = fan.customMeta.fan.size > 0 ? fan.customMeta.fan.size : 1; // (the Select tool's scaling)
        const mouth = MOUTH * size;
        const dx = Math.cos(fan.angle);
        const dy = Math.sin(fan.angle);
        const ox = fan.position.x + dx * (FAN_W / 2) * size;
        const oy = fan.position.y + dy * (FAN_W / 2) * size;
        const reach = REACH * Math.sqrt(power);
        for (let i = 0; i < all.length; i++) {
            const b = all[i];
            const meta = b.customMeta;
            if (b === fan || b.isStatic || !meta || meta.consumed || meta.isArenaBound) continue;
            const rx = b.position.x - ox;
            const ry = b.position.y - oy;
            const along = rx * dx + ry * dy;
            const rad = Math.sqrt(b.area) / 2;
            if (along < -rad || along > reach) continue;
            const across = Math.abs(rx * dy - ry * dx);
            const width = mouth + Math.max(0, along) * SPREAD;
            if (across > width + rad) continue;
            const s = power * (1 - Math.max(0, along) / reach) * (1 - 0.5 * Math.min(1, across / (width + rad)));
            const f = WIND * s * 2 * rad;
            addForce(b, dx * f, dy * f);
            wakeBody(b);
        }
        if (!fan.isStatic) {
            addForce(fan, -dx * PUSH * power, -dy * PUSH * power);
            wakeBody(fan);
        }
        if (state.stepCounter % 2 === 0) blowGas(ox, oy, dx, dy, reach, power);
    }
}

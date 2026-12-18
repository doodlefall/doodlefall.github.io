// Lamps (docs/electricity.md, stage 4): click to place a bulb. A current through it lights it, brighter with more
// power (physics/electricity.js lampGlow; drawn by render/workshop.js drawLamp). It conducts anywhere on it, with a
// resistance of its own, so a lamp in a circuit takes some of the current. A lamp is a body (meta.lamp): it is saved,
// undone, erased and moved as any other.
import { Body } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape } from '../physics/factories.js';

export const LAMP_D = 24;

export function makeLamp(p, angle = 0, fixed = state.lampFixed) {
    const body = createPrimitiveShape('circle', p.x, p.y, LAMP_D, LAMP_D, '#fef3c7', fixed);
    if (!body) return null;
    body.customMeta.lamp = { size: LAMP_D };
    if (angle) Body.rotate(body, angle);
    recordPoseSnapshot(body);
    return body;
}

// Batteries (docs/electricity.md): click to place one. A battery has a + end and a − end (its outer quarter at each
// end along its length; the middle is its casing and insulates). Wires touching both ends close a circuit, and a
// current runs through them, heating them (physics/electricity.js). A battery is a body (meta.battery: { strength,
// length }): it is saved, undone, erased and moved as any other.
import { Body } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape } from '../physics/factories.js';

export const BATTERY_W = 56;
export const BATTERY_H = 22;

export function makeBattery(p, angle = 0, strength = state.batteryStrength, fixed = state.batteryFixed) {
    const body = createPrimitiveShape('rectangle', p.x, p.y, BATTERY_W, BATTERY_H, '#27272a', fixed);
    if (!body) return null;
    body.customMeta.battery = { strength, length: BATTERY_W };
    if (angle) Body.rotate(body, angle);
    recordPoseSnapshot(body);
    return body;
}

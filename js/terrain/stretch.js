// One stretch of terrain built in code, as the Terrain tool would lay it: for presets and levels.
import { buildTerrain, fitPlan } from './build.js';
import { planTerrain, profile } from './generate.js';

// Terrain from x0 to x1 (world coordinates), its ends at heights y0 and y1, with its props kept off `clear`
// (an x-range a car stands on) and off `clearAlso` (more x-ranges: a ball, a cup). Returns its bodies, joints
// included, its surface points and its plan (plan.tunnel says whether a tunnel was cut).
export function terrainStretch(kind, x0, x1, y0, y1, surface, {
    height, seed, roughness = 0.45, lava = false, loose = false, clear = null, clearAlso = [], ponds = true,
    props = true, tunnel = false
}) {
    const points = profile(kind, x0, x1, y0, y1, { height, roughness, seed });
    const plan = fitPlan(planTerrain(kind, points, { ponds, props, seed, lava, tunnel }), { loose });
    const keepOff = [clear, ...clearAlso].filter(Boolean);
    plan.props = plan.props.filter(p => !keepOff.some(([a, b]) => p.x >= a && p.x <= b));
    const { ground, drops, props: built, bridge } = buildTerrain(plan, surface);
    const span = bridge ? [...bridge.fixed, ...bridge.loose, ...bridge.constraints] : [];
    return { bodies: [...ground, ...span, ...built.flat(), ...drops], points, plan };
}

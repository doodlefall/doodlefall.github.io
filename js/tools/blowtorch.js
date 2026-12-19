// The blowtorch: hold it on something to heat the spot under the flame. The heat goes into the cells there
// (physics/grid.js), so a big thing gets hot where the flame is, and the materials step does the rest as it does for
// any heat: metal glows and gives way under a load, glass softens and melts, wood and paper char and catch, ice
// melts, a balloon pops, TNT's fuse lights, a wooden pulley rope catches (physics/rope-fire.js). It works while things move (with gravity on or off), not while drawing.
import { playHiss } from '../audio/audio.js';
import { Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { DT, heatStoreOf } from '../physics/heat.js';
import { addHeatAt, gridable, heatAtPoint } from '../physics/grid.js';
import { MATERIALS, isBurning } from '../physics/materials.js';
import { distToBody } from './swap.js';
import { torchRopes } from '../physics/rope-fire.js';

const FLAME = 1.3; // the flame's heat (about 1,300 °C): above glass's melting point, and wood lights in a second or two
const POWER = 0.9; // how fast it heats: of what a 40 px block of wood would take, a share a second
const TICK = 2; // physics steps between heatings, as the materials step

// The flame's reach, px: the brush size, with a least
export function torchRadius() {
    return Math.max(10, state.brushSize * 1.1);
}

// Each physics step while the torch is held (loop.js). state.torchAt: the points the flame is on (one per
// kaleidoscope copy), set by the pointer (input/pointer.js)
export function torchStep() {
    const at = state.torchAt;
    if (!at || state.stepCounter % TICK !== 0) return;
    const r = torchRadius();
    let any = false;
    for (const b of Composite.allBodies(world)) {
        const meta = b.customMeta;
        const mat = meta && meta.material && MATERIALS[meta.material];
        if (!mat || meta.consumed || meta.isFluid || isBurning(b)) continue;
        const bb = b.bounds;
        for (const p of at) {
            if (p.x < bb.min.x - r || p.x > bb.max.x + r || p.y < bb.min.y - r || p.y > bb.max.y + r) continue;
            const d = distToBody(b, p);
            if (d > r) continue;
            // Heated where the flame meets it: the point under the flame, or the nearest of it
            const spot = d === 0 ? p : nearest(b, p);
            const grid = gridable(b);
            const heat = grid ? heatAtPoint(b, spot.x, spot.y) : meta.heat || 0;
            if (heat >= FLAME) continue;
            const gain = (FLAME - heat) * Math.min(0.5, (POWER * DT * (1 - (0.6 * d) / r)) / heatStoreOf(b, mat));
            if (grid) addHeatAt(b, spot.x, spot.y, gain, FLAME);
            else {
                meta.heat = heat + gain;
                meta.hottest = Math.max(meta.hottest || 0, meta.heat);
            }
            any = true;
        }
    }
    // A wooden pulley rope under the flame cooks at its hottest point, and catches there (physics/rope-fire.js)
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of at) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
    }
    torchRopes({ at, minX, minY, maxX, maxY }, r, FLAME, DT);
    if (any) playHiss();
}

function nearest(b, p) {
    let best = p;
    let bestDist = Infinity;
    for (const part of b.parts.length > 1 ? b.parts.slice(1) : [b]) {
        const v = part.vertices;
        for (let i = 0; i < v.length; i++) {
            const a = v[i];
            const c = v[(i + 1) % v.length];
            const ex = c.x - a.x;
            const ey = c.y - a.y;
            const l2 = ex * ex + ey * ey;
            const k = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2)) : 0;
            const q = { x: a.x + ex * k, y: a.y + ey * k };
            const d = Math.hypot(q.x - p.x, q.y - p.y);
            if (d < bestDist) {
                bestDist = d;
                best = q;
            }
        }
    }
    return best;
}

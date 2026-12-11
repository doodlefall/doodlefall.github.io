// Drawing black and white holes.
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { holesDrawOver, holesDrawUnder } from '../toys/holes/core.js';
import { horizonOf, lookSizeOf } from '../toys/holes/size.js';
import { TAU } from '../toys/common.js';

// What the look keeps track of (holes/core.js says which hooks a feature has)
export const lookFeature = {};

// The black core itself
export function drawHoleCore(well) {
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(well.x, well.y, horizonOf(well), 0, TAU);
    ctx.fill();
}

export function drawBlackHole(well, t) {
    const size = lookSizeOf(well);
    const g = ctx.createRadialGradient(well.x, well.y, size * 0.2, well.x, well.y, size * 2.4);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.3, 'rgba(10,0,24,0.95)');
    g.addColorStop(0.42, 'rgba(168,85,247,0.5)');
    g.addColorStop(0.62, 'rgba(99,102,241,0.16)');
    g.addColorStop(1, 'rgba(99,102,241,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(well.x, well.y, size * 2.4, 0, TAU);
    ctx.fill();
    // Spinning accretion arcs
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = k % 2 ? 'rgba(244,114,182,0.6)' : 'rgba(196,181,253,0.75)';
        const start = t * (2.4 - k * 0.6) + k * 2.1;
        ctx.beginPath();
        ctx.arc(well.x, well.y, size * (0.9 + k * 0.28), start, start + 1.3);
        ctx.stroke();
    }
    drawHoleCore(well);
    // A starving hole reaches out for what is wedged around it (toys/wells.js): a faint ring that far out
    if (well.grown > 0.5) {
        const reach = horizonOf(well) + well.grown;
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = `rgba(196,181,253,${Math.min(0.45, well.grown / 20)})`;
        ctx.beginPath();
        ctx.arc(well.x, well.y, reach, 0, TAU);
        ctx.stroke();
    }
}

export function drawWhiteHole(well, t) {
    const size = lookSizeOf(well);
    const g = ctx.createRadialGradient(well.x, well.y, 2, well.x, well.y, size * 1.6);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(165,243,252,0.45)');
    g.addColorStop(1, 'rgba(165,243,252,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(well.x, well.y, size * 1.6, 0, TAU);
    ctx.fill();
    // Outward ripples
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
        const phase = (t * 0.8 + k / 3) % 1;
        ctx.strokeStyle = `rgba(165,243,252,${(1 - phase) * 0.5})`;
        ctx.beginPath();
        ctx.arc(well.x, well.y, size * (0.5 + phase * 2), 0, TAU);
        ctx.stroke();
    }
}

// Under the bodies: each hole, then what its behaviours draw there
export function drawHolesUnder() {
    const wells = state.attractors;
    if (wells.length === 0) return;
    const t = performance.now() / 1000;
    for (let i = 0; i < wells.length; i++) {
        const well = wells[i];
        // (a shot from the hole gun is drawn by the gun: toys/holes/gun.js)
        if (!well.shot) {
            ctx.save();
            if (well.mode === 'pull') drawBlackHole(well, t);
            else drawWhiteHole(well, t);
            ctx.restore();
        }
        holesDrawUnder(well, t);
    }
}

// Over the bodies: what the holes' behaviours draw there
export function drawHolesOver() {
    holesDrawOver(performance.now() / 1000);
}

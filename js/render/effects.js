// Drawing gravity wells, portals, the challenge goal and bomb shockwaves.
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { dragRect } from '../editor/level.js';
import { SPIKE_THICKNESS } from '../challenges/levels.js';
import { TAU } from '../toys/common.js';

export function drawWellsAndPortals() {
    const t = performance.now() / 1000;
    for (let i = 0; i < state.attractors.length; i++) {
        const well = state.attractors[i];
        const size = 26 + well.strength * 12;
        ctx.save();
        if (well.mode === 'pull') {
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
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(well.x, well.y, 10 + well.strength * 6, 0, TAU);
            ctx.fill();
            // A starving hole reaches out for what is wedged around it (toys/wells.js): a faint ring that far out
            if (well.grown > 0.5) {
                const reach = 10 + well.strength * 6 + well.grown;
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = `rgba(196,181,253,${Math.min(0.45, well.grown / 20)})`;
                ctx.beginPath();
                ctx.arc(well.x, well.y, reach, 0, TAU);
                ctx.stroke();
            }
        } else {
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
        ctx.restore();
    }

    const drawPortal = (pos, r, rgb, label) => {
        ctx.save();
        const g = ctx.createRadialGradient(pos.x, pos.y, r * 0.1, pos.x, pos.y, r * 1.3);
        g.addColorStop(0, 'rgba(0,0,0,0.92)');
        g.addColorStop(0.72, `rgba(${rgb},0.28)`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r * 1.3, 0, TAU);
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = `rgb(${rgb})`;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(${rgb},0.6)`;
        for (let k = 0; k < 2; k++) {
            const start = t * 3 + k * Math.PI;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r * 0.66, start, start + 1.6);
            ctx.stroke();
        }
        if (label) {
            ctx.fillStyle = `rgba(${rgb},0.9)`;
            ctx.font = '600 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText(label, pos.x, pos.y - r - 7);
        }
        ctx.restore();
    };
    const many = state.portals.length > 1;
    state.portals.forEach((pair, i) => {
        drawPortal(pair.a, pair.r, '251,146,60', many ? String(i + 1) : '');
        drawPortal(pair.b, pair.r, '56,189,248', many ? String(i + 1) : '');
    });
    if (state.portalPending) {
        const pp = state.portalPending;
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(251,146,60,0.85)';
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, pp.r, 0, TAU);
        ctx.stroke();
        ctx.restore();
    }
}

function drawGoalZone(g, solved, label) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    ctx.save();
    ctx.fillStyle = solved ? 'rgba(52,211,153,0.18)' : `rgba(250,204,21,${0.06 + pulse * 0.06})`;
    ctx.strokeStyle = solved ? 'rgba(52,211,153,0.9)' : 'rgba(250,204,21,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.roundRect(g.x, g.y, g.w, g.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = solved ? 'rgba(52,211,153,0.95)' : 'rgba(250,204,21,0.9)';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, g.x + g.w / 2, g.y - 6);
    ctx.restore();
}

export function drawChallengeGoal() {
    const c = state.challenge;
    if (!c) return;
    if (c.carZone) drawCarZone(c.carZone);
    const left = c.chimes.filter(b => !b.customMeta.chimeLit).length;
    drawGoalZone(c.goal, c.solved, c.solved ? 'SOLVED' : (left > 0 ? `RING ${left} ♪` : 'GOAL'));
}

// A car level's start area: cars may only be dropped in here
function drawCarZone(z) {
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(52,211,153,0.6)';
    ctx.fillStyle = 'rgba(52,211,153,0.06)';
    ctx.beginPath();
    ctx.roundRect(z.x, z.y, z.w, z.h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(52,211,153,0.9)';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('START', z.x + z.w / 2, z.y - 6);
    ctx.restore();
}

// A five-pointed star path around (0, 0)
function starPath(outer, inner) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
}

// One star pickup: spinning and bobbing, or a faint outline where one was collected
function drawPickup(p, i, t) {
    ctx.save();
    if (p.taken) {
        ctx.translate(p.x, p.y);
        ctx.strokeStyle = 'rgba(250,204,21,0.18)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        starPath(13, 5.5);
        ctx.stroke();
        ctx.restore();
        return;
    }
    const bob = Math.sin(t * 2.2 + i * 1.7) * 3;
    ctx.translate(p.x, p.y + bob);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    glow.addColorStop(0, 'rgba(250,204,21,0.45)');
    glow.addColorStop(1, 'rgba(250,204,21,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, TAU);
    ctx.fill();
    // Spin about the vertical axis: squash the width
    ctx.scale(Math.max(0.15, Math.abs(Math.cos(t * 2 + i))), 1);
    starPath(14, 6);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
}

// Star pickups, drawn over the bodies, so one behind a crate still shows
export function drawChallengePickups() {
    const c = state.challenge;
    if (!c || !c.pickups || c.pickups.length === 0) return;
    const t = performance.now() / 1000;
    c.pickups.forEach((p, i) => drawPickup(p, i, t));
}

// The level editor: the goal zone under the bodies...
export function drawEditorGoal() {
    const ed = state.editorLevel;
    if (state.mode !== 'editor' || !ed || !ed.goal) return;
    drawGoalZone(ed.goal, false, 'GOAL');
}

// ...and the star pickups and what is being dragged out over them
export function drawEditorOverlay() {
    const ed = state.editorLevel;
    if (state.mode !== 'editor' || !ed) return;
    const t = performance.now() / 1000;
    ed.pickups.forEach((p, i) => drawPickup(p, i, t));
    const drag = state.editorDrag;
    const pt = state.pointerPos;
    if (!drag || !pt) return;
    ctx.save();
    if (drag.tool === 'spikes') {
        ctx.strokeStyle = 'rgba(239,68,68,0.7)';
        ctx.lineWidth = SPIKE_THICKNESS;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(drag.start.x, drag.start.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
    } else {
        const r = dragRect(drag.start, pt);
        const goal = drag.tool === 'goal';
        ctx.setLineDash(goal ? [6, 5] : []);
        ctx.lineWidth = 2;
        ctx.strokeStyle = goal ? 'rgba(250,204,21,0.8)' : 'rgba(217,119,6,0.9)';
        ctx.fillStyle = goal ? 'rgba(250,204,21,0.08)' : 'rgba(180,83,9,0.35)';
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, goal ? 6 : 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(r.w)} × ${Math.round(r.h)}`, r.x + r.w / 2, r.y + r.h + 14);
    }
    ctx.restore();
}

export function drawShockwaves() {
    const list = state.shockwaves;
    let keep = 0;
    for (let i = 0; i < list.length; i++) {
        const s = list[i];
        s.life -= 0.045;
        if (s.life <= 0) continue;
        list[keep++] = s;
        const r = s.maxR * (1 - s.life * s.life);
        ctx.save();
        if (s.life > 0.75) {
            ctx.fillStyle = `rgba(255,247,237,${(s.life - 0.75) * 2.4})`;
            ctx.beginPath();
            ctx.arc(s.x, s.y, Math.max(8, r * 0.7), 0, TAU);
            ctx.fill();
        }
        ctx.strokeStyle = `rgba(253,186,116,${s.life * 0.8})`;
        ctx.lineWidth = 3 + 7 * s.life;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, TAU);
        ctx.stroke();
        ctx.restore();
    }
    list.length = keep;
}

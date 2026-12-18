// Drawing gravity wells, portals, the challenge goal and blasts (rings, shimmer, streaks, scorches, cracks).
import { canvas, ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { dragRect } from '../editor/level.js';
import { SPIKE_THICKNESS } from '../challenges/levels.js';
import { TAU } from '../toys/common.js';
import { drawHolesUnder } from './holes.js';
import { cracked, scorches, streaks } from '../physics/blast.js';
import { lowGraphics } from '../core/settings.js';

export function drawWellsAndPortals() {
    const t = performance.now() / 1000;
    drawHolesUnder();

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

// Scorch marks where blasts went off by the ground (physics/blast.js), fading by the clock
function drawScorches() {
    const now = performance.now() / 1000;
    let keep = 0;
    for (let i = 0; i < scorches.length; i++) {
        const s = scorches[i];
        const left = 1 - (now - s.born) / s.seconds;
        if (left <= 0) continue;
        scorches[keep++] = s;
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
        g.addColorStop(0, `rgba(12,10,9,${0.55 * left})`);
        g.addColorStop(0.6, `rgba(28,25,23,${0.3 * left})`);
        g.addColorStop(1, 'rgba(28,25,23,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, TAU);
        ctx.fill();
    }
    scorches.length = keep;
}

// Hairline cracks on what a blast wore but didn't break (physics/blast.js crack), clipped to the body: a few
// jagged branches from where it was struck, into it, longer the more worn it is. Seeded, so they hold still
function drawCracks() {
    for (const b of cracked) {
        const meta = b.customMeta;
        if (!meta || meta.consumed || !meta.blastCracks || !(meta.blastWear > 0)) {
            if (!meta || meta.consumed) cracked.delete(b);
            continue;
        }
        ctx.save();
        ctx.beginPath();
        for (const part of b.parts.length > 1 ? b.parts.slice(1) : [b]) {
            const v = part.vertices;
            ctx.moveTo(v[0].x, v[0].y);
            for (let i = 1; i < v.length; i++) ctx.lineTo(v[i].x, v[i].y);
            ctx.closePath();
        }
        ctx.clip();
        ctx.translate(b.position.x, b.position.y);
        ctx.rotate(b.angle);
        ctx.strokeStyle = 'rgba(15,12,10,0.75)';
        ctx.lineWidth = 1.1;
        ctx.lineJoin = 'round';
        const reach = 10 + 60 * meta.blastWear;
        ctx.beginPath();
        for (const c of meta.blastCracks) {
            let seed = c.seed;
            const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
            const branches = 2 + Math.floor(rnd() * 3);
            for (let k = 0; k < branches; k++) {
                let a = c.a + (rnd() - 0.5) * 1.4;
                let x = c.x;
                let y = c.y;
                ctx.moveTo(x, y);
                const len = reach * (0.5 + rnd() * 0.5);
                for (let s = 0; s < 5; s++) {
                    a += (rnd() - 0.5) * 0.9;
                    x += Math.cos(a) * len / 5;
                    y += Math.sin(a) * len / 5;
                    ctx.lineTo(x, y);
                }
            }
        }
        ctx.stroke();
        ctx.restore();
    }
}

// The air bends just behind a blast's front: the band of the picture there is drawn again pushed a little
// outwards, wobbling, so what is behind the front shimmers as it passes. It works on the finished picture, like
// render/holes-lens.js, but on the 2D canvas: copied out (only ever drawn from, never read back) and put back,
// scaled about the blast, clipped to the band. Off on low graphics; at most SHIMMERS fronts a frame
const SHIMMERS = 3;
let shimmerOn = true; // dev: setShimmer(false) leaves the picture as it is, to compare
export function setShimmer(to) {
    shimmerOn = !!to;
}
let shimmerCut = null;
let shimmerCtx = null;
function drawShimmer() {
    let done = 0;
    const m = ctx.getTransform();
    const k = m.a;
    const t = performance.now() / 1000;
    for (const s of state.shockwaves) {
        if (done >= SHIMMERS) break;
        if (s.r === undefined || !(s.r > 4) || s.r >= s.maxR * 0.98) continue; // (a blast's front, still running)
        const cube = Math.max(0.3, s.maxR / 320);
        const R = s.r * k;
        const band = Math.min(s.r * 0.6, 30 * cube) * k;
        const cx = m.a * s.x + m.e;
        const cy = m.d * s.y + m.f;
        const x0 = Math.max(0, Math.floor(cx - R));
        const y0 = Math.max(0, Math.floor(cy - R));
        const w = Math.min(canvas.width, Math.ceil(cx + R)) - x0;
        const h = Math.min(canvas.height, Math.ceil(cy + R)) - y0;
        if (w < 4 || h < 4) continue;
        if (!shimmerCut) {
            shimmerCut = document.createElement('canvas');
            shimmerCtx = shimmerCut.getContext('2d');
        }
        if (shimmerCut.width < w || shimmerCut.height < h) {
            shimmerCut.width = Math.max(shimmerCut.width, w);
            shimmerCut.height = Math.max(shimmerCut.height, h);
        }
        shimmerCtx.clearRect(0, 0, w, h);
        shimmerCtx.drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
        // Fades as the front runs out; pushed out by a few px, wobbling
        const fade = 1 - s.r / s.maxR;
        const push = (4 + 7 * cube) * k * fade * (0.7 + 0.3 * Math.sin(t * 47 + s.x));
        const sc = 1 + push / Math.max(R, 1);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, TAU);
        ctx.arc(cx, cy, Math.max(0, R - band), 0, TAU, true);
        ctx.clip();
        ctx.drawImage(shimmerCut, 0, 0, w, h, cx + (x0 - cx) * sc, cy + (y0 - cy) * sc, w * sc, h * sc);
        ctx.restore();
        done++;
    }
}

// Glowing streaks behind pieces a blast sent flying fast (physics/blast.js streaks), fading over their time
function drawStreaks() {
    const now = performance.now();
    ctx.save();
    ctx.lineCap = 'round';
    for (const b of streaks) {
        const meta = b.customMeta;
        const left = meta && !meta.consumed ? (meta.streakUntil - now) / 380 : 0;
        if (left <= 0) {
            streaks.delete(b);
            continue;
        }
        const vx = b.velocity.x;
        const vy = b.velocity.y;
        const speed = Math.hypot(vx, vy);
        if (speed < 2) continue;
        const len = Math.min(90, speed * 3);
        const tx = b.position.x - (vx / speed) * len;
        const ty = b.position.y - (vy / speed) * len;
        const g = ctx.createLinearGradient(b.position.x, b.position.y, tx, ty);
        g.addColorStop(0, `rgba(255,236,190,${0.85 * left})`);
        g.addColorStop(0.35, `rgba(251,146,60,${0.55 * left})`);
        g.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1.5, Math.min(7, Math.sqrt(b.area || 100) / 4));
        ctx.beginPath();
        ctx.moveTo(b.position.x, b.position.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
    }
    ctx.restore();
}

export function drawShockwaves() {
    if (shimmerOn && !lowGraphics() && state.shockwaves.length > 0) drawShimmer();
    if (streaks.size > 0) drawStreaks();
    if (scorches.length > 0) drawScorches();
    if (cracked.size > 0) drawCracks();
    // A big blast's flash over the whole view (physics/blast.js)
    if (state.blastFlash > 0.02) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0); // (screen space, whatever the camera does)
        ctx.fillStyle = `rgba(255,244,230,${state.blastFlash * 0.55})`;
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.restore();
        state.blastFlash *= 0.8;
    } else if (state.blastFlash) {
        state.blastFlash = 0;
    }
    const list = state.shockwaves;
    let keep = 0;
    for (let i = 0; i < list.length; i++) {
        const s = list[i];
        s.life -= 0.045;
        if (s.life <= 0) continue;
        list[keep++] = s;
        const r = s.r !== undefined ? s.r : s.maxR * (1 - s.life * s.life); // (a blast's: its front, physics/blast.js)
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

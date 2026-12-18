// The workshop tools' looks: the blowtorch's flame, the hammer's blows, the drill's bit and swarf, and the magnets
// and fans themselves (render/bodies.js hands them here). The laser cutter has its own (render/laser.js), the liquid
// dispensers theirs (render/dispensers.js).
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { torchRadius } from '../tools/blowtorch.js';
import { drillRadius, holes } from '../tools/drill.js';
import { blows } from '../tools/hammer.js';
import { sizeOf } from '../toys/dispensers.js';
import { FAN_H, FAN_W } from '../toys/fans.js';
import { MAGNET_H, MAGNET_W } from '../toys/magnets.js';

const TAU = Math.PI * 2;

function drawFlame(p, r, t) {
    // An outer orange plume licking upwards, a blue cone in it, and a white-hot core where it meets things
    const flick = 0.85 + 0.15 * Math.sin(t * 0.031 + p.x) * Math.sin(t * 0.017 + p.y);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    let g = ctx.createRadialGradient(p.x, p.y - r * 0.3, 0, p.x, p.y - r * 0.3, r * 1.6 * flick);
    g.addColorStop(0, 'rgba(253,186,116,0.55)');
    g.addColorStop(0.5, 'rgba(234,88,12,0.25)');
    g.addColorStop(1, 'rgba(234,88,12,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y - r * 0.3, r * 1.6 * flick, 0, TAU);
    ctx.fill();
    g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * flick);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(147,197,253,0.7)');
    g.addColorStop(1, 'rgba(59,130,246,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * flick, 0, TAU);
    ctx.fill();
    ctx.restore();
}

function drawRings(list, color, grow) {
    let keep = 0;
    for (let i = 0; i < list.length; i++) {
        const o = list[i];
        o.life -= 0.06;
        if (o.life <= 0) continue;
        list[keep++] = o;
        ctx.strokeStyle = color(o.life);
        ctx.lineWidth = 1 + 2.5 * o.life;
        ctx.beginPath();
        ctx.arc(o.x, o.y, (o.r || 0) + grow * (1 - o.life), 0, TAU);
        ctx.stroke();
    }
    list.length = keep;
}

// Over everything (loop.js)
export function drawWorkshop() {
    const t = performance.now();
    if (state.torchAt) for (const p of state.torchAt) drawFlame(p, torchRadius(), t);
    if (blows.length || holes.length) {
        ctx.save();
        drawRings(blows, l => `rgba(255,255,255,${(0.7 * l).toFixed(2)})`, 26);
        drawRings(holes, l => `rgba(253,186,116,${(0.8 * l).toFixed(2)})`, 8);
        ctx.restore();
    }
    // What a click would do, where the pointer is
    const tool = state.activeTool;
    if (state.pointerInCanvas && !state.isDrawing && !state.grabbedBody && (tool === 'drill' || (tool === 'blowtorch' && !state.torchAt))) {
        const p = state.pointerPos;
        ctx.save();
        ctx.setLineDash([3, 5]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = tool === 'drill' ? 'rgba(229,231,235,0.7)' : 'rgba(251,146,60,0.7)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, tool === 'drill' ? drillRadius(state.brushSize) : torchRadius(), 0, TAU);
        ctx.stroke();
        ctx.restore();
    }
}

// ---- Magnets and fans (from render/bodies.js, as bodies) ------------------------------------------------------------
function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

// A horseshoe magnet in its own frame, the poles facing down (+y), and its field pulsing round it
export function drawMagnet(b, meta) {
    const { pull, strength } = meta.magnet;
    const w = MAGNET_W;
    const h = MAGNET_H;
    const t = performance.now();
    ctx.save();
    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle);
    // The field: rings that run in (pulling) or out (pushing)
    const phase = ((t / 900) % 1);
    for (let k = 0; k < 2; k++) {
        const f = (phase + k / 2) % 1;
        const r = 30 + 70 * Math.sqrt(strength) * (pull ? 1 - f : f);
        ctx.strokeStyle = pull ? `rgba(248,113,113,${(0.22 * Math.sin(f * Math.PI)).toFixed(2)})` : `rgba(96,165,250,${(0.22 * Math.sin(f * Math.PI)).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.stroke();
    }
    // The horseshoe: a thick U, red (pulling) or blue (pushing), with steel tips, as big as the Select tool made it
    const size = sizeOf(meta.magnet);
    ctx.scale(size, size);
    const body = meta.color || (pull ? '#ef4444' : '#3b82f6');
    const arm = w * 0.3;
    ctx.fillStyle = body;
    roundRect(-w / 2, -h / 2, w, h * 0.55, 8);
    ctx.fill();
    ctx.fillRect(-w / 2, -h / 2 + 6, arm, h - 6);
    ctx.fillRect(w / 2 - arm, -h / 2 + 6, arm, h - 6);
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(-w / 2, h / 2 - 8, arm, 8);
    ctx.fillRect(w / 2 - arm, h / 2 - 8, arm, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, 3);
    if (b.isStatic) {
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = 1.5;
        roundRect(-w / 2, -h / 2, w, h, 6);
        ctx.stroke();
    }
    ctx.restore();
}

// A box fan in its own frame, blowing along +x: a housing, blades spinning, and streaks of wind ahead of it
export function drawFan(b, meta) {
    const power = meta.fan.power;
    const w = FAN_W;
    const h = FAN_H;
    const t = performance.now();
    ctx.save();
    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle);
    // Wind streaks
    const reach = 340 * Math.sqrt(power);
    const size = sizeOf(meta.fan);
    ctx.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
        const f = ((t / (700 / power)) + k / 7) % 1;
        const x = (w / 2) * size + f * reach;
        const y = Math.sin(k * 2.3) * (22 + f * reach * 0.3) * 0.8;
        ctx.strokeStyle = `rgba(186,230,253,${(0.35 * Math.sin(f * Math.PI)).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 14 + 10 * power, y);
        ctx.stroke();
    }
    // Housing, as big as the Select tool made it
    ctx.scale(size, size);
    ctx.fillStyle = '#1e293b';
    roundRect(-w / 2, -h / 2, w, h, 5);
    ctx.fill();
    ctx.strokeStyle = meta.color || '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Blades, seen edge-on from the side: they sweep up and down the opening
    const spin = t * 0.02 * power;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
        const y = Math.sin(spin + (k * TAU) / 3) * (h / 2 - 6);
        ctx.beginPath();
        ctx.moveTo(w / 2 - 6, y - 3);
        ctx.lineTo(w / 2 - 2, y + 3);
        ctx.stroke();
    }
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(-2, 0, 4, 0, TAU);
    ctx.fill();
    if (b.isStatic) {
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = 1.5;
        roundRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 6);
        ctx.stroke();
    }
    ctx.restore();
}

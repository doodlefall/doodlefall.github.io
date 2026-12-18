// Drawing cars: the body in one piece with windows and a headlight, and wheels with spokes and a hub.
import { ctx } from '../core/canvas.js';

function trace(vs) {
    ctx.beginPath();
    ctx.moveTo(vs[0].x, vs[0].y);
    for (let i = 1; i < vs.length; i++) ctx.lineTo(vs[i].x, vs[i].y);
    ctx.closePath();
}

function shrink(poly, k) {
    const c = poly.reduce((a, p) => ({ x: a.x + p.x / poly.length, y: a.y + p.y / poly.length }), { x: 0, y: 0 });
    return poly.map(p => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }));
}

export function drawCarBody(b, meta, color, fade) {
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    const look = meta.carLook || {};
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.lineJoin = 'round';
    // A dark outline round the whole body: stroke every part, then fill them all over it, so the seams
    // between parts don't show
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    parts.forEach(p => { trace(p.vertices); ctx.stroke(); });
    ctx.fillStyle = color;
    parts.forEach(p => { trace(p.vertices); ctx.fill(); });

    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle);
    const facing = look.facing || 1;

    // Windows: tinted glass with a glint
    (look.windows || []).forEach(w => {
        if (w.length < 3) return;
        trace(w);
        ctx.fillStyle = 'rgba(186,230,253,0.8)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.stroke();
        const xs = w.map(p => p.x);
        const ys = w.map(p => p.y);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        ctx.save();
        trace(w);
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0 + (x1 - x0) * 0.25, y1);
        ctx.lineTo(x0 + (x1 - x0) * 0.55, y0);
        ctx.stroke();
        ctx.restore();
    });

    // A roll cage: an open frame with a bar across
    if (look.cage) {
        const inner = shrink(look.cage, 0.7);
        trace(inner);
        ctx.fillStyle = 'rgba(9,9,11,0.55)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        const top = inner.reduce((a, p) => (p.y < a.y ? p : a));
        const midX = inner.reduce((a, p) => a + p.x / inner.length, 0);
        const bottomY = Math.max(...inner.map(p => p.y));
        ctx.beginPath();
        ctx.moveTo(midX, top.y);
        ctx.lineTo(midX, bottomY);
        ctx.stroke();
    }

    // The antenna
    if (look.antenna) {
        ctx.strokeStyle = '#a1a1aa';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(look.antenna.x, look.antenna.y);
        ctx.lineTo(look.antenna.x - facing * 4, look.antenna.y - 16);
        ctx.stroke();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(look.antenna.x - facing * 4, look.antenna.y - 17, 2.5, 0, Math.PI * 2);
        ctx.fill();
    }

    // The headlight, and its beam while honking
    if (look.light) {
        const l = look.light;
        if (look.flashUntil && performance.now() < look.flashUntil) {
            const g = ctx.createLinearGradient(l.x, 0, l.x + facing * 90, 0);
            g.addColorStop(0, 'rgba(254,240,138,0.55)');
            g.addColorStop(1, 'rgba(254,240,138,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(l.x, l.y - 2);
            ctx.lineTo(l.x + facing * 90, l.y - 22);
            ctx.lineTo(l.x + facing * 90, l.y + 18);
            ctx.lineTo(l.x, l.y + 2);
            ctx.closePath();
            ctx.fill();
        }
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(l.x, l.y, 3, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

export function drawCarWheel(b, meta, fade) {
    const r = b.circleRadius;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle);
    // Tyre
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = meta.color || '#27272a';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.stroke();
    // Tread: little notches round the tyre, so it shows turning even when the rim is hidden
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(1, r * 0.08);
    const notches = Math.max(8, Math.round(r * 0.6));
    ctx.beginPath();
    for (let k = 0; k < notches; k++) {
        const a = (k / notches) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
        ctx.lineTo(Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97);
    }
    ctx.stroke();
    // Rim, spokes and hub
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = meta.rim || '#a1a1aa';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2.5, r * 0.18), 0, Math.PI * 2);
    ctx.fillStyle = '#e4e4e7';
    ctx.fill();
    ctx.restore();
}

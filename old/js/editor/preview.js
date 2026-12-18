// A small picture of a level (scene format v4) for My Levels and shared-level cards: its bodies, goal zone,
// ball, star pickups, wells and portals, drawn flat from the saved data without building any physics.
import { WORLD } from '../core/view.js';

function drawBody(ctx, b) {
    const m = b.meta || {};
    const color = m.color || '#818cf8';
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle || 0);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (m.isHero) {
        ctx.fillStyle = '#facc15';
        ctx.shadowColor = 'rgba(250,204,21,0.9)';
        ctx.shadowBlur = 30;
        ctx.beginPath();
        ctx.arc(0, 0, (b.circleRadius || 15) * 1.25, 0, Math.PI * 2);
        ctx.fill();
    } else if (m.isStroke && Array.isArray(m.localPoints) && m.localPoints.length >= 2) {
        ctx.lineWidth = m.thickness || 14;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        m.localPoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
    } else if (b.circleRadius || m.shapeKind === 'circle' || m.shapeKind === 'star') {
        ctx.beginPath();
        ctx.arc(0, 0, b.circleRadius || m.radius || 16, 0, Math.PI * 2);
        ctx.fill();
    } else if (m.shapeKind === 'triangle') {
        const w = m.width || 32;
        const h = m.height || 32;
        ctx.beginPath();
        ctx.moveTo(0, -h / 2);
        ctx.lineTo(w / 2, h / 2);
        ctx.lineTo(-w / 2, h / 2);
        ctx.closePath();
        ctx.fill();
    } else {
        const w = m.width || 28;
        const h = m.height || 28;
        ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
}

export function drawLevelPreview(canvas, def) {
    const ctx = canvas.getContext('2d');
    const s = canvas.width / WORLD.w;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0b10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    // A faint grid, like the real world
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 2;
    for (let x = 100; x < WORLD.w; x += 100) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD.h); ctx.stroke();
    }
    for (let y = 100; y < WORLD.h; y += 100) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD.w, y); ctx.stroke();
    }
    const level = def.level || {};
    if (level.goal) {
        const g = level.goal;
        ctx.fillStyle = 'rgba(250,204,21,0.12)';
        ctx.strokeStyle = 'rgba(250,204,21,0.85)';
        ctx.lineWidth = 6;
        ctx.setLineDash([22, 16]);
        ctx.fillRect(g.x, g.y, g.w, g.h);
        ctx.strokeRect(g.x, g.y, g.w, g.h);
        ctx.setLineDash([]);
    }
    (def.attractors || []).forEach(w => {
        ctx.fillStyle = w.mode === 'push' ? 'rgba(226,232,240,0.85)' : 'rgba(168,85,247,0.85)';
        ctx.beginPath();
        ctx.arc(w.x, w.y, 26 + (w.strength || 1) * 8, 0, Math.PI * 2);
        ctx.fill();
    });
    (def.portals || []).forEach(pp => {
        ctx.lineWidth = 8;
        [[pp.a, '#fb923c'], [pp.b, '#38bdf8']].forEach(([end, color]) => {
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.arc(end.x, end.y, pp.r || 30, 0, Math.PI * 2);
            ctx.stroke();
        });
    });
    // The ball last, so it shows on top
    const bodies = def.bodies || [];
    bodies.filter(b => !(b.meta && b.meta.isHero)).forEach(b => drawBody(ctx, b));
    (level.pickups || []).forEach(p => {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? 22 : 9;
            const a = -Math.PI / 2 + (i * Math.PI) / 5;
            ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
    });
    bodies.filter(b => b.meta && b.meta.isHero).forEach(b => drawBody(ctx, b));
}

// A preview canvas element for a card
export function levelPreviewCanvas(def, cls = '') {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 270;
    canvas.className = `block w-full aspect-video rounded-xl border border-white/5 ${cls}`;
    drawLevelPreview(canvas, def);
    return canvas;
}

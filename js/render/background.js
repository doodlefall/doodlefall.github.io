// The background grid.
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';

export function drawBackgroundGrid() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // Deep studio backdrop
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-30, -30, w + 60, h + 60); // margin for screen shake

    // Subtle drafting dot matrix
    const spacing = 36;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    for (let x = spacing / 2; x < w; x += spacing) {
        for (let y = spacing / 2; y < h; y += spacing) {
            ctx.fillRect(x, y, 1.5, 1.5);
        }
    }

    // Kaleidoscope symmetry axis guides when Symmetry brush is active
    if (state.activeTool === 'symmetry') {
        const cx = w / 2;
        const cy = h / 2;
        const radius = Math.hypot(w, h);
        ctx.save();
        ctx.strokeStyle = 'rgba(129, 140, 248, 0.16)';
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 6]);
        for (let i = 0; i < state.symmetryAxes; i++) {
            const angle = (i * Math.PI) / state.symmetryAxes;
            ctx.beginPath();
            ctx.moveTo(cx - Math.cos(angle) * radius, cy - Math.sin(angle) * radius);
            ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
            ctx.stroke();
        }
        ctx.restore();
    }

    // Visual indicator for the solid arena floor
    if (state.floorEnabled) {
        ctx.save();
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, h - 6);
        ctx.lineTo(w, h - 6);
        ctx.stroke();
        ctx.restore();
    }
}

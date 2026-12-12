// The sparks coal throws as it pops (physics/solids.js): short glowing streaks along their flight, yellow when
// fresh, cooling to orange and dull red. They are drawn only: where they land is the physics' business.
import { ctx } from '../core/canvas.js';
import { solidSparks } from '../physics/solids.js';

export function drawSparks() {
    const sparks = solidSparks();
    if (sparks.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        const t = Math.min(1, s.age / s.life);
        const g = Math.round(230 - 170 * t);
        const b = Math.round(120 - 110 * Math.min(1, t * 2));
        ctx.strokeStyle = `rgba(255,${g},${b},${(1 - 0.6 * t).toFixed(2)})`;
        ctx.lineWidth = 1.8 - 0.8 * t;
        ctx.beginPath();
        ctx.moveTo(s.x - s.vx * 2.5, s.y - s.vy * 2.5);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
    }
    ctx.restore();
}

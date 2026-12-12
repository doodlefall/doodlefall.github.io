// The sparks fires throw and coal spits (physics/sparks.js): short glowing streaks along their flight, coloured by
// their heat: yellow-white fresh from the fire, cooling through orange to a dull red before they go out. They are
// drawn only: where they fly and land is the physics' business.
import { ctx } from '../core/canvas.js';
import { allSparks } from '../physics/sparks.js';

const HOT = 1; // heat drawn as the brightest
const DARK = 0.3; // (physics/sparks.js: a spark goes out below this)

export function drawSparks() {
    const sparks = allSparks();
    if (sparks.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        const glow = Math.max(0, Math.min(1, (s.heat - DARK) / (HOT - DARK)));
        const g = Math.round(60 + 170 * glow);
        const b = Math.round(10 + 110 * Math.max(0, glow * 2 - 1));
        ctx.strokeStyle = `rgba(255,${g},${b},${(0.4 + 0.6 * glow).toFixed(2)})`;
        ctx.lineWidth = 1 + 0.8 * glow;
        ctx.beginPath();
        ctx.moveTo(s.x - s.vx * 2.5, s.y - s.vy * 2.5);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
    }
    ctx.restore();
}

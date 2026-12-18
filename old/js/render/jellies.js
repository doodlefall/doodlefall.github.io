// Drawing soft-body jellies.
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { outlinesOf } from '../physics/jelly.js';

export function drawSoftBodyJellies() {
    for (let i = 0; i < state.jellyGroups.length; i++) {
        const jg = state.jellyGroups[i];
        if (!jg.perimeter || jg.perimeter.length < 3) continue;

        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        // Smooth closed quadratic curve around the perimeter nodes (one per piece of a bitten jelly)
        ctx.beginPath();
        for (const outline of outlinesOf(jg)) {
            const perim = outline.perimeter;
            const n = perim.length;
            if (n < 3) continue;
            for (let k = 0; k < n; k++) {
                const curr = perim[k].position;
                const next = perim[(k + 1) % n].position;
                const midX = (curr.x + next.x) / 2;
                const midY = (curr.y + next.y) / 2;
                if (k === 0) {
                    const prev = perim[(n - 1) % n].position;
                    ctx.moveTo((prev.x + curr.x) / 2, (prev.y + curr.y) / 2);
                }
                ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
            }
            ctx.closePath();
        }

        // Outer translucent gelatin membrane (aligned with physical nodeRadius)
        ctx.lineWidth = jg.nodeRadius * 1.92;
        ctx.strokeStyle = jg.color;
        ctx.globalAlpha = 0.42;
        ctx.stroke();

        ctx.fillStyle = jg.color;
        ctx.globalAlpha = 0.36;
        ctx.fill();

        // Glossy inner rim highlight
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.globalAlpha = 0.75;
        ctx.stroke();

        // Subtle internal nodes
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = '#ffffff';
        for (let k = 0; k < jg.nodes.length; k++) {
            const p = jg.nodes[k].position;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }
}

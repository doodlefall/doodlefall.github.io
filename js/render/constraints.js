// Drawing joints, ropes, motors and thrusters.
import { ctx } from '../core/canvas.js';
import { Composite, Constraint, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { localToWorld } from '../physics/queries.js';
import { FULL_AMPS, generatorAmps } from '../physics/electricity.js';
import { drawPulleyRope, drawSnappedRopes } from './pulleys.js';

export function drawConstraintsAndThrusters() {
    const constraints = Composite.allConstraints(world);
    for (let i = 0; i < constraints.length; i++) {
        const c = constraints[i];
        const meta = c.customMeta || {};
        if (meta.jointType === 'jelly' || meta.axle || meta.hidden) continue; // a car's wheel draws its own hub
        if (meta.jointType === 'pulley') {
            drawPulleyRope(c, meta); // (strands and arcs over its wheels: render/pulleys.js)
            continue;
        }

        const pA = Constraint.pointAWorld(c);
        const pB = Constraint.pointBWorld(c);
        const color = meta.breakStress ? '#fb7185' : (meta.color || '#cbd5e1');

        ctx.save();
        if (meta.jointType === 'weld') {
            // A bead of a weld (tools/welder.js): grey metal, white-hot while fresh and cooling through orange
            const glow = meta.glow || 0;
            ctx.beginPath();
            ctx.arc(pA.x, pA.y, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = '#6b7280';
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#d1d5db';
            ctx.stroke();
            if (glow > 0) {
                ctx.globalCompositeOperation = 'lighter';
                ctx.beginPath();
                ctx.arc(pA.x, pA.y, 4.5 + 5 * glow, 0, Math.PI * 2);
                ctx.fillStyle = `hsla(${(15 + 40 * glow).toFixed(0)}, 100%, ${(50 + 40 * glow).toFixed(0)}%, ${(0.75 * glow).toFixed(2)})`;
                ctx.fill();
                meta.glow = glow > 0.01 ? glow - 0.012 : 0;
            }
        } else if (meta.jointType === 'pin' && meta.generator) {
            // A generator's hub: amber, a ring of coil round it, glowing with the current it gives
            const share = Math.min(1, generatorAmps(c) / FULL_AMPS);
            if (share > 0.01) {
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                ctx.beginPath();
                ctx.arc(pA.x, pA.y, 10 + 10 * share, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(253,224,71,${(0.35 * share).toFixed(3)})`;
                ctx.fill();
                ctx.restore();
            }
            ctx.beginPath();
            ctx.arc(pA.x, pA.y, 8, 0, Math.PI * 2);
            ctx.fillStyle = '#f59e0b';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(pA.x, pA.y, 12, 0, Math.PI * 2);
            ctx.strokeStyle = share > 0.01 ? `rgb(253,${Math.round(186 + 50 * share)},${Math.round(60 + 120 * share)})` : '#b45309';
            ctx.setLineDash([2, 2]);
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.setLineDash([]);
        } else if (meta.jointType === 'pin') {
            // Draw pivot / motorized axle hub
            ctx.beginPath();
            ctx.arc(pA.x, pA.y, meta.motorEnabled ? 8 : 6, 0, Math.PI * 2);
            ctx.fillStyle = meta.motorEnabled ? '#10b981' : '#f43f5e';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();

            if (meta.motorEnabled) {
                const spinAngle = (performance.now() * 0.004 * Math.sign(meta.motorSpeed || 1));
                ctx.beginPath();
                ctx.arc(pA.x, pA.y, 12, spinAngle, spinAngle + Math.PI * 1.35);
                ctx.strokeStyle = '#34d399';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
        } else if (meta.jointType === 'spring') {
            // Draw zig-zag coil spring
            const dx = pB.x - pA.x;
            const dy = pB.y - pA.y;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const nx = -uy;
            const ny = ux;
            const coils = Math.max(6, Math.floor(len / 10));

            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            for (let k = 1; k < coils; k++) {
                const t = k / coils;
                const side = k % 2 === 0 ? 6 : -6;
                ctx.lineTo(pA.x + dx * t + nx * side, pA.y + dy * t + ny * side);
            }
            ctx.lineTo(pB.x, pB.y);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2.5;
            ctx.stroke();
        } else {
            // Rigid rod or chain link
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.strokeStyle = color;
            ctx.lineWidth = meta.jointType === 'chain' ? 2.5 : 3.5;
            ctx.stroke();

            if (meta.jointType !== 'chain') {
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(pA.x, pA.y, 3.5, 0, Math.PI * 2);
                ctx.arc(pB.x, pB.y, 3.5, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    }
    drawSnappedRopes(); // (a pulley's rope that snapped lately: its ends falling away)

    // Draw mounted Rocket Thrusters
    for (let i = 0; i < state.thrusters.length; i++) {
        const t = state.thrusters[i];
        if (!t.body) continue;
        const pos = localToWorld(t.body, t.localPos);
        const cos = Math.cos(t.body.angle);
        const sin = Math.sin(t.body.angle);
        const dir = {
            x: t.localDir.x * cos - t.localDir.y * sin,
            y: t.localDir.x * sin + t.localDir.y * cos
        };
        const angle = Math.atan2(dir.y, dir.x);
        const firing = state.gravityEnabled && (t.autoFire || state.boostKeyHeld);

        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(angle);

        // Exhaust flame cone when firing
        if (firing) {
            const flameLen = (16 + Math.random() * 12) * t.power;
            ctx.beginPath();
            ctx.moveTo(-6, -5);
            ctx.lineTo(-6 - flameLen, 0);
            ctx.lineTo(-6, 5);
            ctx.closePath();
            ctx.fillStyle = '#f97316';
            ctx.fill();
        }

        // Nozzle body
        ctx.fillStyle = '#3f3f46';
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-7, -6, 14, 12, 3);
        ctx.fill();
        ctx.stroke();

        // Forward direction chevron
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.moveTo(4, -3);
        ctx.lineTo(9, 0);
        ctx.lineTo(4, 3);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
    }
}

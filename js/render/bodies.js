// Drawing rigid bodies, strokes, fluids and trails.
import { ctx } from '../core/canvas.js';
import { Composite, world } from '../core/engine.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { drawLiquids } from './liquids.js';
import { drawFires, drawMaterialBody } from './materials.js';

export function drawPhysicsBodies() {
    const bodies = Composite.allBodies(world);

    // Update & draw motion trails for fast-moving objects
    if (state.gravityEnabled && !lowGraphics()) {
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            if (b.isStatic || (b.customMeta && (b.customMeta.isJellyNode || b.customMeta.isFluid))) continue;
            const speed = Math.hypot(b.velocity.x, b.velocity.y);
            let trail = state.trails.get(b.id);
            if (speed > 4.2) {
                if (!trail) {
                    trail = [];
                    state.trails.set(b.id, trail);
                }
                trail.push({ x: b.position.x, y: b.position.y });
                if (trail.length > 10) trail.shift();
            } else if (trail && trail.length > 0) {
                trail.shift();
            }

            if (trail && trail.length > 1) {
                ctx.save();
                ctx.strokeStyle = (b.customMeta && b.customMeta.color) || '#818cf8';
                ctx.lineCap = 'round';
                for (let t = 1; t < trail.length; t++) {
                    ctx.globalAlpha = (t / trail.length) * 0.24;
                    ctx.lineWidth = (t / trail.length) * 6;
                    ctx.beginPath();
                    ctx.moveTo(trail[t - 1].x, trail[t - 1].y);
                    ctx.lineTo(trail[t].x, trail[t].y);
                    ctx.stroke();
                }
                ctx.restore();
            }
        }
    }

    // Draw each rigid body (fluid droplets are drawn together below)
    const droplets = [];
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const meta = b.customMeta || {};
        if (meta.isArenaBound || meta.isJellyNode) continue;
        if (meta.isFluid && b.circleRadius) {
            droplets.push(b);
            continue;
        }

        const color = meta.color || '#818cf8';
        const meltFade = meta.melt ? 1 - 0.6 * Math.min(1, meta.melt) : 1;
        if (meta.material && drawMaterialBody(b, meta, meltFade)) continue;
        ctx.save();

        // 1. Custom Freehand / Wall Stroke (rendered as seamless rounded capsule polyline)
        if (meta.isStroke && meta.localPoints && meta.localPoints.length >= 2) {
            ctx.globalAlpha = meltFade;
            ctx.translate(b.position.x, b.position.y);
            ctx.rotate(b.angle);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            ctx.beginPath();
            ctx.moveTo(meta.localPoints[0].x, meta.localPoints[0].y);
            for (let k = 1; k < meta.localPoints.length; k++) {
                ctx.lineTo(meta.localPoints[k].x, meta.localPoints[k].y);
            }

            ctx.lineWidth = meta.thickness;
            ctx.strokeStyle = color;
            ctx.stroke();

            // Inner highlight core
            ctx.lineWidth = Math.max(2, meta.thickness * 0.25);
            ctx.strokeStyle = b.isStatic ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.28)';
            ctx.stroke();

            if (meta.hazard) {
                // Spikes: a bright dashed core along the red stroke
                ctx.lineWidth = Math.max(2, meta.thickness * 0.3);
                ctx.strokeStyle = 'rgba(254,202,202,0.95)';
                ctx.setLineDash([3, 4]);
                ctx.stroke();
                ctx.setLineDash([]);
            } else if (b.isStatic && !meta.note) {
                ctx.setLineDash([4, 6]);
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = 'rgba(0,0,0,0.45)';
                ctx.stroke();
            }

            if (meta.note) {
                const flash = meta.flash || 0;
                if (flash > 0) {
                    ctx.lineWidth = meta.thickness + 12 * flash;
                    ctx.strokeStyle = `rgba(255,255,255,${0.45 * flash})`;
                    ctx.stroke();
                    meta.flash = Math.max(0, flash - 0.06);
                }
                ctx.fillStyle = 'rgba(9,9,11,0.8)';
                ctx.font = '600 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(meta.note, 0, 0.5);
            }

            ctx.restore();
            continue;
        }

        // 2. Circle / Fluid / Chain Node
        if (b.circleRadius) {
            ctx.beginPath();
            ctx.arc(b.position.x, b.position.y, b.circleRadius, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.globalAlpha = (meta.isFluid ? 0.85 : 0.92) * meltFade;
            ctx.fill();

            if (meta.isHero) {
                const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
                ctx.save();
                ctx.beginPath();
                ctx.arc(b.position.x, b.position.y, b.circleRadius + 5 + pulse * 3, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(250,204,21,${0.35 + pulse * 0.3})`;
                ctx.lineWidth = 2.5;
                ctx.stroke();
                ctx.restore();
                ctx.beginPath();
                ctx.arc(b.position.x, b.position.y, b.circleRadius, 0, Math.PI * 2);
            }

            if (!meta.isFluid) {
                ctx.lineWidth = 1.8;
                ctx.strokeStyle = 'rgba(255,255,255,0.35)';
                ctx.stroke();

                // Orientation spoke so rolling/motor rotation is visible
                ctx.beginPath();
                ctx.moveTo(b.position.x, b.position.y);
                ctx.lineTo(
                    b.position.x + Math.cos(b.angle) * (b.circleRadius * 0.78),
                    b.position.y + Math.sin(b.angle) * (b.circleRadius * 0.78)
                );
                ctx.strokeStyle = 'rgba(255,255,255,0.55)';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            ctx.restore();
            continue;
        }

        // 3. Polygons / Stars / Rectangles
        const partsToDraw = b.parts.length > 1 ? b.parts.slice(1) : [b];
        for (let p = 0; p < partsToDraw.length; p++) {
            const part = partsToDraw[p];
            const verts = part.vertices;
            if (!verts || verts.length === 0) continue;
            ctx.beginPath();
            ctx.moveTo(verts[0].x, verts[0].y);
            for (let v = 1; v < verts.length; v++) {
                ctx.lineTo(verts[v].x, verts[v].y);
            }
            ctx.closePath();
            ctx.fillStyle = color;
            ctx.globalAlpha = 0.88 * meltFade;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = b.isStatic ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.3)';
            ctx.stroke();
        }

        ctx.restore();
    }

    // Water, acid and lava as one liquid surface (low graphics: plain droplets); sand stays as grains
    const loose = droplets.length > 0 && !lowGraphics() ? drawLiquids(droplets) : droplets;
    const fluidBatches = new Map();
    loose.forEach(b => {
        const key = b.customMeta.color || '#38bdf8';
        if (!fluidBatches.has(key)) fluidBatches.set(key, []);
        fluidBatches.get(key).push(b);
    });
    if (fluidBatches.size > 0) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        fluidBatches.forEach((list, color) => {
            const kind = list[0].customMeta.fluidKind;
            if (kind === 'acid' || kind === 'lava') {
                // Soft glow under corrosive liquids
                ctx.globalAlpha = 0.14;
                ctx.fillStyle = color;
                for (let k = 0; k < list.length; k++) {
                    const fb = list[k];
                    ctx.beginPath();
                    ctx.arc(fb.position.x, fb.position.y, fb.circleRadius * 2, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.globalAlpha = 0.85;
            }
            ctx.fillStyle = color;
            for (let k = 0; k < list.length; k++) {
                const fb = list[k];
                ctx.beginPath();
                ctx.arc(fb.position.x, fb.position.y, fb.circleRadius, 0, Math.PI * 2);
                ctx.fill();
            }
        });
        ctx.restore();
    }

    // Flames on top of everything that burns
    drawFires();
}

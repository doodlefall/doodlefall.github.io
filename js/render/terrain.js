// Drawing terrain: the earth under each ground stroke (down to the bottom of the world), grass on Earth
// ground, and the Terrain tool's ghost while you drag. Drawn before the bodies, so everything sits in front.
import { ctx } from '../core/canvas.js';
import { Composite, world } from '../core/engine.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { rng } from '../physics/fracture.js';
import { GROUND_THICKNESS } from '../terrain/build.js';
import { surfaceColor, surfaceFill } from '../terrain/surfaces.js';
import { terrainPreview } from '../tools/terrain.js';

const BOTTOM = WORLD.h + 10;
const GRASS_TOP = '#84cc16';

// Mix a #rrggbb colour toward black (k < 0) or white (k > 0)
function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const mix = c => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
    return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

// Ground bodies don't move, so each one's shapes are worked out once (again if it is somehow moved)
const cache = new WeakMap();

function shapesOf(b) {
    const key = `${b.position.x},${b.position.y},${b.angle}`;
    const hit = cache.get(b);
    if (hit && hit.key === key) return hit;
    const meta = b.customMeta;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const pts = meta.localPoints.map(p => ({
        x: b.position.x + p.x * cos - p.y * sin,
        y: b.position.y + p.x * sin + p.y * cos
    }));
    if (pts[0].x > pts[pts.length - 1].x) pts.reverse();
    const fill = new Path2D();
    fill.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) fill.lineTo(pts[i].x, pts[i].y);
    fill.lineTo(pts[pts.length - 1].x, BOTTOM);
    fill.lineTo(pts[0].x, BOTTOM);
    fill.closePath();
    const line = new Path2D();
    line.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) line.lineTo(pts[i].x, pts[i].y);
    // Pebbles in the earth and tufts of grass on top, the same every frame
    const rand = rng(b.id + 0.5);
    const pebbles = [];
    const tufts = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const c = pts[i + 1];
        const len = Math.hypot(c.x - a.x, c.y - a.y);
        for (let d = 0; d < len; d += 14) {
            const t = d / len;
            const x = a.x + (c.x - a.x) * t;
            const y = a.y + (c.y - a.y) * t;
            if (rand() < 0.5) tufts.push({ x, y, lean: rand() - 0.5, h: 4 + rand() * 5 });
            if (rand() < 0.35) {
                const depth = GROUND_THICKNESS + rand() * (BOTTOM - y - GROUND_THICKNESS);
                pebbles.push({ x: x + (rand() - 0.5) * 10, y: y + depth, r: 1.5 + rand() * 3 });
            }
        }
    }
    const shapes = { key, pts, fill, line, pebbles, tufts };
    cache.set(b, shapes);
    return shapes;
}

function terrainBodies() {
    return Composite.allBodies(world).filter(b => {
        const m = b.customMeta;
        return m && m.terrain && m.terrain.fill && m.isStroke && !m.consumed && m.localPoints && m.localPoints.length >= 2;
    });
}

function drawFill(b, s, low) {
    const base = surfaceFill(b.customMeta.terrain.surface);
    // One gradient for the whole world, so neighbouring chunks match at their seams
    const grad = ctx.createLinearGradient(0, WORLD.h * 0.3, 0, WORLD.h);
    grad.addColorStop(0, base);
    grad.addColorStop(1, shade(base, -0.55));
    ctx.fillStyle = grad;
    ctx.fill(s.fill);
    if (low) return;
    // Layers in the ground: the surface line again, deeper down and fainter
    ctx.save();
    ctx.translate(0, 46);
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.stroke(s.line);
    ctx.translate(0, 64);
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(0,0,0,0.1)';
    ctx.stroke(s.line);
    ctx.restore();
    ctx.fillStyle = shade(base, 0.18);
    ctx.globalAlpha = 0.35;
    for (const p of s.pebbles) {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r * 1.4, p.r, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}

// Earth ground draws its own surface: a band of grass with a bright top and tufts (the other surfaces are
// materials, and render/materials.js draws those strokes)
function drawGrass(b, s, low) {
    ctx.lineWidth = GROUND_THICKNESS;
    ctx.strokeStyle = surfaceColor('earth');
    ctx.stroke(s.line);
    ctx.save();
    ctx.translate(0, -GROUND_THICKNESS * 0.32);
    ctx.lineWidth = 5;
    ctx.strokeStyle = GRASS_TOP;
    ctx.globalAlpha = 0.85;
    ctx.stroke(s.line);
    ctx.restore();
    if (low) return;
    ctx.strokeStyle = GRASS_TOP;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (const t of s.tufts) {
        const y = t.y - GROUND_THICKNESS * 0.42;
        ctx.moveTo(t.x - 2, y);
        ctx.lineTo(t.x + t.lean * 4 - 1, y - t.h);
        ctx.moveTo(t.x + 1, y);
        ctx.lineTo(t.x + t.lean * 4 + 2, y - t.h * 0.8);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
}

export function drawTerrain() {
    const list = terrainBodies();
    if (list.length === 0) return;
    const low = lowGraphics();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const shapes = list.map(b => [b, shapesOf(b)]);
    shapes.forEach(([b, s]) => drawFill(b, s, low));
    shapes.forEach(([b, s]) => { if (b.customMeta.terrain.surface === 'earth' && !b.customMeta.material) drawGrass(b, s, low); });
    ctx.restore();
}

// The dashed ghost of what letting go would build; while not dragging, a dashed line down from the pointer
// marks where the ground would start
export function drawTerrainGhost() {
    const pts = terrainPreview();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (pts.length >= 2) {
        const surface = state.terrainSurface;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        pts.forEach(p => ctx.lineTo(p.x, p.y));
        ctx.lineTo(pts[pts.length - 1].x, BOTTOM);
        ctx.lineTo(pts[0].x, BOTTOM);
        ctx.closePath();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = surfaceFill(surface);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        pts.forEach(p => ctx.lineTo(p.x, p.y));
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = GROUND_THICKNESS;
        ctx.strokeStyle = surfaceColor(surface);
        ctx.stroke();
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#e4e4e7';
        ctx.stroke();
    } else if (state.terrainDrag) {
        // Still too short, or a drawn line just started: show the raw drag
        const raw = state.terrainKind === 'draw' ? state.terrainDrag.raw : [state.terrainDrag.start, state.terrainDrag.end];
        ctx.beginPath();
        raw.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#e4e4e7';
        ctx.stroke();
    } else if (state.pointerInCanvas && !state.grabbedBody) {
        const gp = state.pointerPos;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = surfaceColor(state.terrainSurface);
        ctx.beginPath();
        ctx.moveTo(gp.x, gp.y);
        ctx.lineTo(gp.x, WORLD.h);
        ctx.moveTo(gp.x - 14, gp.y);
        ctx.lineTo(gp.x + 14, gp.y);
        ctx.stroke();
    }
    ctx.restore();
}

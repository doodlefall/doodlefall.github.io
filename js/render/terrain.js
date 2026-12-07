// Drawing terrain: the earth under each ground stroke (down to the bottom of the world, or down to a
// tunnel's ceiling, with the tunnel's back wall under it), the surfaces that draw themselves (Earth's grass,
// Sand's ripples, Asphalt's road markings), and the Terrain tool's ghost while you drag. Drawn before the
// bodies, so everything sits in front.
import { ctx } from '../core/canvas.js';
import { Composite, world } from '../core/engine.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { rng } from '../physics/fracture.js';
import { GROUND_THICKNESS } from '../terrain/build.js';
import { GROUND_HALF, surfaceAt, tunnelHollow } from '../terrain/generate.js';
import { surfaceColor, surfaceFill, surfaceSkin } from '../terrain/surfaces.js';
import { terrainPlanPreview } from '../tools/terrain.js';

const BOTTOM = WORLD.h + 10;
const GRASS_TOP = '#84cc16';
const SAND_TOP = '#fde68a';
const SAND_RIPPLE = 'rgba(146,64,14,0.35)';
const ROAD_EDGE = 'rgba(212,212,216,0.75)';
const ROAD_LINE = '#facc15';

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
    const toWorld = p => ({
        x: b.position.x + p.x * cos - p.y * sin,
        y: b.position.y + p.x * sin + p.y * cos
    });
    const pts = meta.localPoints.map(toWorld);
    if (pts[0].x > pts[pts.length - 1].x) pts.reverse();
    // Rock over a tunnel stops at its ceiling (right end, then left) instead of the bottom of the world
    const below = meta.terrain.below ? meta.terrain.below.map(toWorld) : null;
    // A pixel wider on each side, so neighbouring chunks overlap instead of leaving a hairline seam
    const last = pts[pts.length - 1];
    const fill = new Path2D();
    fill.moveTo(pts[0].x - 1, pts[0].y);
    for (let i = 0; i < pts.length; i++) fill.lineTo(pts[i].x, pts[i].y);
    fill.lineTo(last.x + 1, last.y);
    if (below) {
        fill.lineTo(below[0].x + 1, below[0].y);
        fill.lineTo(below[1].x - 1, below[1].y);
    } else {
        fill.lineTo(last.x + 1, BOTTOM);
        fill.lineTo(pts[0].x - 1, BOTTOM);
    }
    fill.closePath();
    // A tunnel floor carries the space the tunnel opens up, drawn as rock in shadow
    let wall = null;
    if (meta.terrain.hollow) {
        wall = new Path2D();
        meta.terrain.hollow.map(toWorld).forEach((p, i) => (i ? wall.lineTo(p.x, p.y) : wall.moveTo(p.x, p.y)));
        wall.closePath();
    }
    const rockBottom = x => (below ? below[1].y + ((below[0].y - below[1].y) * (x - below[1].x)) / ((below[0].x - below[1].x) || 1) : BOTTOM);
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
                const room = rockBottom(x) - y - GROUND_THICKNESS - 6;
                const depth = GROUND_THICKNESS + rand() * room;
                if (room > 0) pebbles.push({ x: x + (rand() - 0.5) * 10, y: y + depth, r: 1.5 + rand() * 3 });
            }
        }
    }
    const shapes = { key, pts, fill, wall, clip: !!below, line, pebbles, tufts };
    cache.set(b, shapes);
    return shapes;
}

// Ground that is filled under, and tunnel ceilings (drawn here too, in the rock's shadow)
function terrainBodies(ceilings = false) {
    return Composite.allBodies(world).filter(b => {
        const m = b.customMeta;
        if (!m || !m.terrain || !m.isStroke || m.consumed || !m.localPoints || m.localPoints.length < 2) return false;
        return ceilings ? !!m.terrain.ceiling : !!m.terrain.fill;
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
    // Layers in the ground: the surface line again, deeper down and fainter (kept out of a tunnel)
    ctx.save();
    if (s.clip) ctx.clip(s.fill);
    ctx.lineCap = 'butt'; // semi-transparent: round caps would darken where two chunks meet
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

// The ghost of a tunnel: the space it opens up in shadow, the floor and the ceiling
function ghostTunnel(pts, t) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#0a0a0a';
    ctx.beginPath();
    tunnelHollow(pts, t).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#e4e4e7';
    ctx.beginPath();
    ctx.moveTo(t.floor[0].x, t.floor[0].y);
    ctx.lineTo(t.floor[1].x, t.floor[1].y);
    ctx.moveTo(t.ceiling[0].x, t.ceiling[0].y);
    ctx.lineTo(t.ceiling[1].x, t.ceiling[1].y);
    ctx.stroke();
    ctx.setLineDash([]);
}

// The surface line again, moved up or down by dy
function strokeLine(s, dy, width, style, alpha = 1, dash = null) {
    ctx.save();
    ctx.translate(0, dy);
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.globalAlpha = alpha;
    if (dash) ctx.setLineDash(dash);
    ctx.stroke(s.line);
    ctx.restore();
}

// Earth: a band of grass with a bright top and tufts
function drawGrass(s, low) {
    strokeLine(s, 0, GROUND_THICKNESS, surfaceColor('earth'));
    strokeLine(s, -GROUND_THICKNESS * 0.32, 5, GRASS_TOP, 0.85);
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

// Sand: a pale band with wind ripples along its top
function drawSand(s, low) {
    strokeLine(s, 0, GROUND_THICKNESS, surfaceColor('sand'));
    strokeLine(s, -GROUND_THICKNESS * 0.34, 4, SAND_TOP, 0.8);
    if (low) return;
    ctx.strokeStyle = SAND_RIPPLE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    s.tufts.forEach((t, i) => {
        if (i % 2) return;
        const y = t.y - GROUND_HALF + 7 + (t.h - 4) * 0.8;
        ctx.moveTo(t.x - 5, y + 1);
        ctx.quadraticCurveTo(t.x, y - 2, t.x + 5, y + 1);
    });
    ctx.stroke();
}

// Asphalt: a dark road with pale edges and a dashed yellow centre line
function drawRoad(s) {
    strokeLine(s, 0, GROUND_THICKNESS, surfaceColor('asphalt'));
    strokeLine(s, -GROUND_HALF + 2, 2, ROAD_EDGE);
    strokeLine(s, GROUND_HALF - 3, 2, ROAD_EDGE, 0.5);
    strokeLine(s, -1, 2.5, ROAD_LINE, 0.9, [18, 14]);
}

const SKINS = { grass: drawGrass, sand: drawSand, road: drawRoad };

// A number that changes when what drawTerrain draws would: which ground there is, where it lies, its shape
// and its surface. render/backdrop-cache.js keeps a picture of the terrain for as long as this stays the same.
export function terrainKey() {
    const bodies = Composite.allBodies(world);
    let key = 0;
    const mix = v => { key = (Math.imul(key, 31) + Math.round(v * 16)) | 0; };
    const mixPoints = pts => {
        mix(pts.length);
        for (let i = 0; i < pts.length; i++) {
            mix(pts[i].x);
            mix(pts[i].y);
        }
    };
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const m = b.customMeta;
        if (!m || !m.terrain || !m.isStroke || m.consumed || !m.localPoints || m.localPoints.length < 2) continue;
        const t = m.terrain;
        if (!t.fill && !t.ceiling) continue;
        mix(b.id);
        mix(b.position.x);
        mix(b.position.y);
        mix(b.angle * 1000);
        mix(t.fill ? 1 : 2);
        const surface = t.surface || '';
        for (let k = 0; k < surface.length; k++) mix(surface.charCodeAt(k));
        mixPoints(m.localPoints);
        if (t.below) mixPoints(t.below);
        if (t.hollow) mixPoints(t.hollow);
    }
    return key;
}

export function drawTerrain() {
    const list = terrainBodies();
    if (list.length === 0) return;
    const low = lowGraphics();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const shapes = list.map(b => [b, shapesOf(b)]);
    // Tunnels' hollows first, so the rock over them and the land around draw on top
    shapes.forEach(([b, s]) => {
        if (!s.wall) return;
        ctx.fillStyle = shade(surfaceFill(b.customMeta.terrain.surface), -0.62);
        ctx.fill(s.wall);
    });
    shapes.forEach(([b, s]) => drawFill(b, s, low));
    terrainBodies(true).forEach(b => {
        const s = shapesOf(b);
        strokeLine(s, 0, GROUND_THICKNESS, shade(surfaceFill(b.customMeta.terrain.surface), -0.35));
        strokeLine(s, GROUND_HALF - 2, 3, 'rgba(0,0,0,0.35)');
    });
    shapes.forEach(([b, s]) => {
        const skin = SKINS[surfaceSkin(b.customMeta.terrain.surface)];
        if (skin) skin(s, low);
    });
    ctx.restore();
}

// The dashed ghost of what letting go would build; while not dragging, a dashed line down from the pointer
// marks where the ground would start
// Water a pond would hold: from its water line down to the top of the ground
function tracePond(pts, pond) {
    ctx.beginPath();
    ctx.moveTo(pond.x0, pond.waterY);
    ctx.lineTo(pond.x1, pond.waterY);
    for (let x = pond.x1; x >= pond.x0; x -= 6) {
        const y = surfaceAt(pts, x);
        if (y !== null) ctx.lineTo(x, Math.max(pond.waterY, y - GROUND_HALF));
    }
    ctx.closePath();
}

// A bridge's towers, deck and cable (as terrain/build.js lays them out)
function ghostBridge(br) {
    const h = 110;
    const ax = br.x0 - 14;
    const bx = br.x1 + 14;
    const sag = (br.y0 + br.y1) / 2 - 30 - (br.y0 + br.y1 - 2 * h) / 2;
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = '#d4d4d8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, br.y0);
    ctx.lineTo(ax, br.y0 - h);
    ctx.moveTo(bx, br.y1);
    ctx.lineTo(bx, br.y1 - h);
    for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        const x = ax + (bx - ax) * t;
        const y = br.y0 - h + (br.y1 - br.y0) * t + sag * 4 * t * (1 - t);
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#b45309';
    ctx.beginPath();
    ctx.moveTo(br.x0, br.y0 + 6);
    ctx.lineTo(br.x1, br.y1 + 6);
    ctx.stroke();
}

// Faint outlines of the trees, rocks and the rest a release would add
function ghostProps(props) {
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#d4d4d8';
    ctx.beginPath();
    for (const p of props) {
        if (p.type === 'tree' || p.type === 'pine' || p.type === 'palm') {
            const top = p.y - p.h;
            const lean = p.type === 'palm' ? p.lean * p.h : 0;
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + lean, top + (p.type === 'tree' ? 0 : p.h * 0.3));
            if (p.type === 'tree') {
                ctx.moveTo(p.x + p.r, top - p.r * 0.35);
                ctx.arc(p.x, top - p.r * 0.35, p.r, 0, Math.PI * 2);
            } else if (p.type === 'pine') {
                ctx.moveTo(p.x, top);
                ctx.lineTo(p.x - p.h * 0.3, p.y - p.h * 0.22);
                ctx.lineTo(p.x + p.h * 0.3, p.y - p.h * 0.22);
                ctx.closePath();
            } else {
                ctx.moveTo(p.x + lean - 30, top + 14);
                ctx.quadraticCurveTo(p.x + lean, top - 14, p.x + lean + 30, top + 14);
            }
        } else if (p.type === 'rock') {
            ctx.moveTo(p.x + p.s / 2, p.y - p.s / 2);
            ctx.arc(p.x, p.y - p.s / 2, p.s / 2, 0, Math.PI * 2);
        } else if (p.type === 'crate' || p.type === 'tnt') {
            ctx.rect(p.x - p.s / 2, p.y - p.s, p.s, p.s);
        } else if (p.type === 'glass') {
            ctx.rect(p.x - p.w / 2, p.y - p.h, p.w, p.h);
        } else if (p.type === 'bump') {
            ctx.moveTo(p.x - p.w / 2, p.y);
            ctx.quadraticCurveTo(p.x, p.y - 14, p.x + p.w / 2, p.y);
        } else if (p.type === 'coal') {
            ctx.rect(p.x - 12, p.y + 6, 24, 14);
        }
    }
    ctx.stroke();
}

export function drawTerrainGhost() {
    const plan = terrainPlanPreview();
    const pts = plan ? plan.points : [];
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
        ctx.setLineDash([]);
        // Its ponds (a volcano's lava), an ice lake's slab, snow or rubber strips and props
        ctx.globalAlpha = 0.35;
        plan.ponds.forEach(pond => {
            ctx.fillStyle = pond.fluid === 'lava' ? '#f97316' : '#38bdf8';
            tracePond(pts, pond);
            ctx.fill();
        });
        if (plan.slab) {
            ctx.globalAlpha = 0.6;
            ctx.lineWidth = 12;
            ctx.strokeStyle = surfaceColor('ice');
            ctx.beginPath();
            ctx.moveTo(plan.slab.x0, plan.slab.y);
            ctx.lineTo(plan.slab.x1, plan.slab.y);
            ctx.stroke();
        }
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 6;
        (plan.strips || []).forEach(strip => {
            ctx.strokeStyle = surfaceColor(strip.surface);
            ctx.beginPath();
            strip.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y - GROUND_HALF) : ctx.moveTo(p.x, p.y - GROUND_HALF)));
            ctx.stroke();
        });
        ghostProps(plan.props || []);
        if (plan.bridge) ghostBridge(plan.bridge);
        if (plan.tunnel) ghostTunnel(pts, plan.tunnel);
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

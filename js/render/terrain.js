// Drawing terrain: the earth under each ground stroke (down to the bottom of the world, or down to a
// tunnel's ceiling, with the tunnel's back wall under it), the surfaces that draw themselves (Earth's grass,
// Sand's ripples, Asphalt's road markings), and the Terrain tool's ghost while you drag. Drawn before the
// bodies, so everything sits in front. Ground a black hole has bitten into (terrain/dig.js) keeps its earth
// as an outline: that is filled instead, and the walls of the dig are drawn bare.
import { ctx } from '../core/canvas.js';
import { Composite, world } from '../core/engine.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { kindOf } from '../matter/registry.js';
import { GROUND_THICKNESS } from '../terrain/build.js';
import { INSIDE, pointInPoly } from '../terrain/clip.js';
import { EARTH_BOTTOM, earthOf, firstSurfaceOf, hollowsOf } from '../terrain/dig.js';
import { GROUND_HALF, surfaceAt, tunnelHollow } from '../terrain/generate.js';
import { surfaceColor, surfaceFill, surfaceSkin } from '../terrain/surfaces.js';
import { terrainPlanPreview } from '../tools/terrain.js';

const BOTTOM = EARTH_BOTTOM;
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

// A number from 0 to 1 that is always the same for the same place: grass tufts and pebbles are put where
// the world says, not where a body's points fall, so they stay put when a hole's bite remakes the ground
function placeRand(i, j, salt) {
    let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(salt, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const TUFT_STEP = 14; // px along the ground from one place a tuft may grow to the next
const PEBBLE_CELL = 28; // px: the earth is a grid of cells this size, some with a pebble in them
const PEBBLE_SHARE = 0.065; // of the cells

function pathOf(points, closed) {
    const path = new Path2D();
    points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
    if (closed) path.closePath();
    return path;
}

// Ground bodies don't move, so each one's shapes are worked out once (again if it is somehow moved)
const cache = new WeakMap();

function shapesOf(b) {
    const key = `${b.position.x},${b.position.y},${b.angle}`;
    const hit = cache.get(b);
    const meta = b.customMeta;
    const t = meta.terrain;
    if (hit && hit.key === key && hit.outline === t.outline) return hit;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const pts = meta.localPoints.map(p => ({
        x: b.position.x + p.x * cos - p.y * sin,
        y: b.position.y + p.x * sin + p.y * cos
    }));
    if (pts[0].x > pts[pts.length - 1].x) pts.reverse();
    const line = pathOf(pts, false);
    // The earth it carries: under whole ground from its line down to the bottom of the world (or to a
    // tunnel's ceiling), a pixel wider on each side, so neighbouring chunks overlap instead of leaving a
    // hairline seam; under bitten ground the outline that is left
    const earth = t.fill ? earthOf(b) : null;
    let fill = null;
    let seams = null;
    let layers = line;
    const pebbles = [];
    if (earth) {
        fill = pathOf(earth.poly, true);
        if (t.outline) {
            // Where the earth was cut in two the halves meet edge to edge: a line along the cut hides the seam
            seams = new Path2D();
            earth.poly.forEach((p, i) => {
                if (p.f !== INSIDE) return;
                const q = earth.poly[(i + 1) % earth.poly.length];
                seams.moveTo(p.x, p.y);
                seams.lineTo(q.x, q.y);
            });
            layers = pathOf(firstSurfaceOf(b) || pts, false);
        }
        for (let i = Math.floor(earth.minX / PEBBLE_CELL); i * PEBBLE_CELL < earth.maxX; i++) {
            for (let j = Math.floor(earth.minY / PEBBLE_CELL); j * PEBBLE_CELL < earth.maxY; j++) {
                if (placeRand(i, j, 1) >= PEBBLE_SHARE) continue;
                const x = (i + placeRand(i, j, 2)) * PEBBLE_CELL;
                const y = (j + placeRand(i, j, 3)) * PEBBLE_CELL;
                if (pointInPoly(earth.poly, x, y)) pebbles.push({ x, y, r: 1.5 + placeRand(i, j, 4) * 3 });
            }
        }
    }
    // A tunnel floor carries the space the tunnel opens up, drawn as rock in shadow
    let wall = null;
    hollowsOf(b).forEach(poly => {
        if (!wall) wall = new Path2D();
        wall.addPath(pathOf(poly, true));
    });
    // Tufts of grass along the top (Sand's ripples go where some of them are)
    const tufts = [];
    if (!t.dug && !t.ceiling) {
        for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i];
            const c = pts[i + 1];
            if (c.x - a.x < 0.5) continue;
            for (let k = Math.ceil(a.x / TUFT_STEP); k * TUFT_STEP < c.x; k++) {
                if (placeRand(k, 0, 5) >= 0.5) continue;
                const x = k * TUFT_STEP;
                tufts.push({
                    x, y: a.y + ((c.y - a.y) * (x - a.x)) / (c.x - a.x),
                    lean: placeRand(k, 0, 6) - 0.5, h: 4 + placeRand(k, 0, 7) * 5, ripple: placeRand(k, 0, 8) < 0.5
                });
            }
        }
    }
    const shapes = { key, outline: t.outline, pts, fill, seams, wall, clip: !!t.below || !!t.outline, line, layers, pebbles, tufts };
    cache.set(b, shapes);
    return shapes;
}

// Every stroke of terrain there is
function terrainStrokes() {
    return Composite.allBodies(world).filter(b => {
        const m = b.customMeta;
        return !!(m && m.terrain && m.isStroke && !m.consumed && m.localPoints && m.localPoints.length >= 2);
    });
}

// One gradient for the whole world, so neighbouring chunks match at their seams: `base` at the top, darker
// with depth. dark: how much darker than that all the way down (the bare wall of a dig)
function earthGradient(base, dark = 0) {
    const grad = ctx.createLinearGradient(0, WORLD.h * 0.3, 0, WORLD.h);
    grad.addColorStop(0, dark ? shade(base, -dark) : base);
    grad.addColorStop(1, shade(base, -0.55 - dark * 0.6));
    return grad;
}

function drawFill(b, s, low) {
    const base = surfaceFill(b.customMeta.terrain.surface);
    const grad = earthGradient(base);
    ctx.fillStyle = grad;
    ctx.fill(s.fill);
    if (s.seams) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = grad;
        ctx.stroke(s.seams);
    }
    if (low) return;
    // Layers in the ground: the surface line again, deeper down and fainter (kept out of a tunnel, and
    // out of what a hole dug)
    ctx.save();
    if (s.clip) ctx.clip(s.fill);
    ctx.lineCap = 'butt'; // semi-transparent: round caps would darken where two chunks meet
    ctx.translate(0, 46);
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.stroke(s.layers);
    ctx.translate(0, 64);
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(0,0,0,0.1)';
    ctx.stroke(s.layers);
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

const DUG_RIM = 3; // px of darker edge on the wall of a dig

// The wall of a dig in Earth, Sand or Asphalt: bare ground, darker than the earth behind it. Its rim is
// drawn for every stroke of wall first (rim: true) and the wall itself after, so that where two strokes
// meet neither one's end shows.
function drawDug(b, s, rim) {
    const base = surfaceFill(b.customMeta.terrain.surface);
    ctx.lineWidth = rim ? GROUND_THICKNESS : GROUND_THICKNESS - DUG_RIM * 2;
    ctx.strokeStyle = earthGradient(base, rim ? 0.55 : 0.3);
    ctx.stroke(s.line);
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
    s.tufts.forEach(t => {
        if (!t.ripple) return;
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
        if (!t.fill && !t.ceiling && !surfaceSkin(t.surface)) continue;
        mix(b.id);
        mix(b.position.x);
        mix(b.position.y);
        mix(b.angle * 1000);
        mix(t.fill ? 1 : t.ceiling ? 2 : t.dug ? 3 : 4);
        const surface = t.surface || '';
        for (let k = 0; k < surface.length; k++) mix(surface.charCodeAt(k));
        mixPoints(m.localPoints);
        if (t.below) mixPoints(t.below);
        // (a tunnel's back wall is one list of points, or a list of them once a hole has bitten into it)
        if (t.hollow) (Array.isArray(t.hollow[0]) ? t.hollow : [t.hollow]).forEach(mixPoints);
        // (ground a hole has bitten into: its body is new with every bite, so its id says the rest)
        if (t.outline) mix(t.outline.length);
    }
    return key;
}

export function drawTerrain() {
    const all = terrainStrokes();
    if (all.length === 0) return;
    const low = lowGraphics();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Ground that is filled under
    const shapes = all.filter(b => b.customMeta.terrain.fill).map(b => [b, shapesOf(b)]).filter(([, s]) => s.fill);
    // Tunnels' hollows first, so the rock over them and the land around draw on top
    shapes.forEach(([b, s]) => {
        if (!s.wall) return;
        ctx.fillStyle = shade(surfaceFill(b.customMeta.terrain.surface), -0.62);
        ctx.fill(s.wall);
    });
    shapes.forEach(([b, s]) => drawFill(b, s, low));
    // Tunnel ceilings, in the rock's shadow
    all.forEach(b => {
        if (!b.customMeta.terrain.ceiling) return;
        const s = shapesOf(b);
        strokeLine(s, 0, GROUND_THICKNESS, shade(surfaceFill(b.customMeta.terrain.surface), -0.35));
        strokeLine(s, GROUND_HALF - 2, 3, 'rgba(0,0,0,0.35)');
    });
    // The surfaces that draw themselves: the walls a hole dug first, so grass, sand and road lie over their ends
    const skinned = all.filter(b => !b.customMeta.terrain.ceiling && surfaceSkin(b.customMeta.terrain.surface));
    const dug = skinned.filter(b => b.customMeta.terrain.dug);
    dug.forEach(b => drawDug(b, shapesOf(b), true));
    dug.forEach(b => drawDug(b, shapesOf(b), false));
    skinned.forEach(b => {
        if (!b.customMeta.terrain.dug) SKINS[surfaceSkin(b.customMeta.terrain.surface)](shapesOf(b), low);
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
            ctx.fillStyle = kindOf(pond.fluid || 'water').color; // (lava's orange, water's blue)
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

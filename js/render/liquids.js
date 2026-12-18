// Liquids and sand drawn as one surface instead of loose droplets ("metaballs"). Each droplet adds a soft blob
// to a field drawn at screen resolution; the field is cut off at a level, coloured by how deep it is there,
// and lit as if its slopes were a real surface: a light from the top left gives the edges a glossy bevel
// and a shine. Water is clear and glossy, acid glows and bubbles, lava glows under a dark crust with embers,
// and sand is matte with grains in it.
// The graphics card draws the surface where it can (render/liquids-gl.js). This module puts that picture on
// the canvas with the grains, bubbles and embers over it, and where WebGL is missing it works the surface
// out itself, pixel by pixel.
import { ctx } from '../core/canvas.js';
import { perfNote } from '../core/perf.js';
import { lowGraphics } from '../core/settings.js';
import { view } from '../core/view.js';
import {
    BLOB, FEATHER, GLOW_ALPHA, GLOW_SHRINK, GL_LAYERS, HALF, HEIGHT, LEVEL, LIGHT, LOOKS, MAX_SCREEN_DENSITY, RIM, lookOf, murkAt,
    murkField
} from './liquid-looks.js';
import { renderLiquidsGl, warmUpLiquidsGl } from './liquids-gl.js';

// On the canvas:
const MAX_PIXELS = 450000; // per group of droplets and frame; a wider spread is drawn coarser
const CLUSTER = 48; // world units: droplets this close share one field; others get their own
const GLOW_REACH = 14; // world units of room around a glowing liquid
const FLAT_DIFFUSE = LIGHT[2];

// 'auto': the graphics card when it can; 'canvas': always the canvas (to compare the two). onCanvas: kinds drawn on
// the canvas even so (js/dev/firespeed.js times a kind drawn either way)
let renderer = 'auto';
let lastUsed = 'none';
let onCanvasKinds = new Set();
let murkNow = null; // the grid of how murky the acid is, for this frame (drawLiquids)
export function setLiquidRenderer(mode, onCanvas = []) {
    renderer = mode;
    onCanvasKinds = new Set(onCanvas);
}

// Which one drew the liquids last: 'webgl', 'canvas' or 'none' (nothing drawn yet)
export function lastLiquidRenderer() {
    return lastUsed;
}

// Gets the graphics card ready once the page has settled, so the first drop doesn't start with a hitch
// (low graphics draws plain droplets and needs none of it)
export function initLiquids() {
    const warmUp = () => {
        if (!lowGraphics()) warmUpLiquidsGl();
    };
    if (window.requestIdleCallback) window.requestIdleCallback(warmUp, { timeout: 3000 });
    else setTimeout(warmUp, 500);
}

export function isSurfaceLiquid(kind) {
    return !!LOOKS[kind];
}

// Per look: the colour of every field level (0..255), channel by channel
const tables = {};
function tableFor(kind) {
    if (tables[kind]) return tables[kind];
    return (tables[kind] = tableOf(LOOKS[kind]));
}

// (kind: acid's murky colours are tabled as 'acid murky')
function murkyTable() {
    if (!tables['acid murky']) tables['acid murky'] = tableOf({ ...LOOKS.acid, ...LOOKS.acid.murky });
    return tables['acid murky'];
}

function tableOf(look) {
    const t = { r: new Float32Array(256), g: new Float32Array(256), b: new Float32Array(256), a: new Float32Array(256) };
    for (let v = 0; v < 256; v++) {
        const f = v / 255;
        let c;
        if (f < LEVEL - FEATHER) c = [0, 0, 0, 0];
        else if (f < LEVEL) c = [...look.rim.slice(0, 3), look.rim[3] * ((f - LEVEL + FEATHER) / FEATHER) ** 1.5];
        else if (f < LEVEL + RIM) c = look.rim;
        else {
            const k = Math.min(1, (f - LEVEL - RIM) / (1 - LEVEL - RIM));
            c = look.body.map((x, i) => x + (look.core[i] - x) * k);
        }
        t.r[v] = c[0];
        t.g[v] = c[1];
        t.b[v] = c[2];
        t.a[v] = c[3] * 255;
    }
    return t;
}

// One soft white blob per size (in field pixels), drawn additively into the field
const blobs = new Map();
function blobSprite(radiusPx) {
    const key = Math.max(1, Math.round(radiusPx * 2) / 2);
    let sprite = blobs.get(key);
    if (sprite) return sprite;
    if (blobs.size > 96) blobs.clear(); // zooming leaves sizes behind
    const size = Math.ceil(key * 2) + 2;
    sprite = document.createElement('canvas');
    sprite.width = sprite.height = size;
    const g = sprite.getContext('2d');
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, key);
    BLOB.forEach((alpha, i) => grad.addColorStop(i / 2, `rgba(255,255,255,${alpha})`));
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    blobs.set(key, sprite);
    return sprite;
}

const field = document.createElement('canvas');
const fieldCtx = field.getContext('2d', { willReadFrequently: true });
const surface = document.createElement('canvas');
const surfaceCtx = surface.getContext('2d');
let outImg = null; // the coloured field, kept while its size stays the same
const glow = document.createElement('canvas');
const glowCtx = glow.getContext('2d');

function fit(c, w, h) {
    if (c.width < w) c.width = w;
    if (c.height < h) c.height = h;
}

// These canvases only grow, so past the part a group uses lies what an earlier group (or frame) left. Stretching or
// shrinking a part of one with smoothing reads a little past its edge, which drew that leftover as a thin line down
// the edge of a glow (another liquid's colour, even): so each is cleared whole before it is used.
function clearAll(c, g) {
    g.clearRect(0, 0, c.width, c.height);
}

// Colour and light the field (src: its pixels) into out: w x h pixels of cell world units each, from (x0, y0) in the
// world; murk (acid only): the grid of how murky it is (liquid-looks.js murkField) or null
function shade(kind, src, out, w, h, cell, x0, y0, murk) {
    const look = LOOKS[kind];
    const T = tableFor(kind);
    const M = murk ? murkyTable() : null;
    const cut = Math.ceil(LEVEL * 255);
    const slope = HEIGHT / (255 * 2 * cell); // a field difference across two pixels, as a slope
    const [lx, ly, lz] = LIGHT;
    const [hx, hy, hz] = HALF;
    const { diffuse, spec, shine } = look;
    const flatShine = hz ** shine;
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const i = row + x;
            const v = src[i * 4 + 3];
            if (v === 0) {
                out[i] = 0;
                continue;
            }
            let r = T.r[v], g = T.g[v], b = T.b[v], a = T.a[v];
            if (M) {
                // Acid moves toward its murky colours by the murk here
                const m = murkAt(murk, x0 + (x + 0.5) * cell, y0 + (y + 0.5) * cell);
                r += (M.r[v] - r) * m;
                g += (M.g[v] - g) * m;
                b += (M.b[v] - b) * m;
                a += (M.a[v] - a) * m;
            }
            if (v >= cut && x > 0 && x < w - 1 && y > 0 && y < h - 1) {
                // The field as a height map: its slope here tilts the surface
                const nx = -(src[(i + 1) * 4 + 3] - src[(i - 1) * 4 + 3]) * slope;
                const ny = -(src[(i + w) * 4 + 3] - src[(i - w) * 4 + 3]) * slope;
                const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
                const d = (nx * lx + ny * ly + lz) * inv;
                const lit = 1 + diffuse * (d - FLAT_DIFFUSE) * 2;
                const s = Math.max(0, ((nx * hx + ny * hy + hz) * inv) ** shine - flatShine) * spec * 255;
                r = r * lit + s;
                g = g * lit + s;
                b = b * lit + s;
                a = Math.max(a, s);
            }
            out[i] = ((Math.min(255, a) << 24) | (Math.min(255, Math.max(0, b)) << 16)
                | (Math.min(255, Math.max(0, g)) << 8) | Math.min(255, Math.max(0, r))) >>> 0;
        }
    }
}

// Draw one kind: list is its droplets. Returns false to leave them as plain droplets.
function drawLiquid(kind, list) {
    const look = LOOKS[kind];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxR = 0;
    for (const b of list) {
        if (b.circleRadius > maxR) maxR = b.circleRadius;
        if (b.position.x < minX) minX = b.position.x;
        if (b.position.y < minY) minY = b.position.y;
        if (b.position.x > maxX) maxX = b.position.x;
        if (b.position.y > maxY) maxY = b.position.y;
    }
    const pad = maxR * look.blob + 4 + (look.glow ? GLOW_REACH : 0);
    const x0 = minX - pad;
    const y0 = minY - pad;
    const spanX = maxX - minX + pad * 2;
    const spanY = maxY - minY + pad * 2;
    // As sharp as the screen, unless the liquid is spread so wide that would be too many pixels
    const screenCell = 1 / (view.scale * Math.min(view.dpr, MAX_SCREEN_DENSITY));
    const cell = Math.max(screenCell, Math.sqrt((spanX * spanY) / MAX_PIXELS));
    const w = Math.ceil(spanX / cell);
    const h = Math.ceil(spanY / cell);
    if (w <= 2 || h <= 2) return false;

    // 1. The field: every droplet's blob, added up
    fit(field, w, h);
    fieldCtx.globalCompositeOperation = 'source-over';
    fieldCtx.clearRect(0, 0, w, h);
    fieldCtx.globalCompositeOperation = 'lighter';
    for (const b of list) {
        const fade = look.fades ? b.customMeta.fade ?? 1 : 1;
        if (fade <= 0) continue;
        const sprite = blobSprite((b.circleRadius * look.blob * fade) / cell);
        fieldCtx.drawImage(sprite, (b.position.x - x0) / cell - sprite.width / 2, (b.position.y - y0) / cell - sprite.height / 2);
    }

    // 2. Coloured by depth and lit
    const src = fieldCtx.getImageData(0, 0, w, h).data;
    if (!outImg || outImg.width !== w || outImg.height !== h) outImg = surfaceCtx.createImageData(w, h);
    shade(kind, src, new Uint32Array(outImg.data.buffer), w, h, cell, x0, y0, kind === 'acid' ? murkNow : null);
    fit(surface, w, h);
    clearAll(surface, surfaceCtx);
    surfaceCtx.putImageData(outImg, 0, 0);

    // 3. Onto the world: a glow under acid and lava, then the surface, then grains, bubbles or embers
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (look.glow) {
        const gw = Math.max(1, Math.ceil(w / GLOW_SHRINK));
        const gh = Math.max(1, Math.ceil(h / GLOW_SHRINK));
        fit(glow, gw, gh);
        clearAll(glow, glowCtx);
        glowCtx.imageSmoothingEnabled = true;
        glowCtx.imageSmoothingQuality = 'medium';
        glowCtx.drawImage(surface, 0, 0, w, h, 0, 0, gw, gh);
        ctx.globalAlpha = GLOW_ALPHA;
        ctx.drawImage(glow, 0, 0, gw, gh, x0, y0, gw * GLOW_SHRINK * cell, gh * GLOW_SHRINK * cell);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(surface, 0, 0, w, h, x0, y0, w * cell, h * cell);
    drawExtras(list, look);
    ctx.restore();
    return true;
}

// What is drawn over a liquid's surface, droplet by droplet
function drawExtras(list, look) {
    if (look.grains) drawGrains(list, look);
    if (look.bubbles || look.embers) drawSparkles(list, look);
}

// Sand and ash: each grain shows as a fleck, lighter or darker, that moves with it (a wet grain of gunpowder in
// the look's wetGrain colour)
function drawGrains(list, look) {
    const shades = look.wetGrain ? [...look.grains, look.wetGrain] : look.grains;
    const wet = look.wetGrain ? b => b.customMeta.wet > 0.15 : () => false;
    const n = look.grains.length;
    shades.forEach((color, k) => {
        ctx.beginPath();
        for (const b of list) {
            if (wet(b) ? k !== n : b.id % n !== k) continue;
            const r = b.circleRadius * 0.42 * (look.fades ? b.customMeta.fade ?? 1 : 1);
            if (r <= 0.05) continue;
            ctx.moveTo(b.position.x + r, b.position.y);
            ctx.arc(b.position.x, b.position.y, r, 0, Math.PI * 2);
        }
        ctx.fillStyle = color;
        ctx.fill();
    });
}

// Acid bubbles and lava embers: a few droplets show one, rising and fading in turn
function drawSparkles(list, look) {
    const now = performance.now() / 1000;
    for (const b of list) {
        if (b.id % 5 !== 0 || b.customMeta.ghost) continue;
        let phase = (now * 0.8 + (b.id % 17) / 17) % 1;
        if (phase < 0) phase += 1; // (the labs stop the clock at a time before 0: % keeps the sign, and the radius would be < 0)
        const r = b.circleRadius * (look.bubbles ? 0.35 + phase * 0.4 : 0.3);
        ctx.globalAlpha = (1 - phase) * (look.bubbles ? 0.7 : 0.9);
        ctx.beginPath();
        ctx.arc(b.position.x, b.position.y - phase * b.circleRadius, r, 0, Math.PI * 2);
        if (look.bubbles) {
            ctx.strokeStyle = 'rgb(247, 254, 231)';
            ctx.lineWidth = 1;
            ctx.stroke();
        } else {
            ctx.fillStyle = 'rgb(254, 240, 138)';
            ctx.fill();
        }
    }
}

// Draws the liquids among these droplets (by kind); returns the droplets it didn't draw
export function drawLiquids(droplets) {
    const byKind = new Map();
    const rest = [];
    for (const b of droplets) {
        const kind = lookOf(b.customMeta);
        if (!isSurfaceLiquid(kind)) {
            rest.push(b);
            continue;
        }
        let list = byKind.get(kind);
        if (!list) byKind.set(kind, (list = []));
        list.push(b);
    }
    if (byKind.size === 0) return rest;
    murkNow = byKind.has('acid') ? murkField(byKind.get('acid')) : null;

    // The graphics card draws every kind it has a layer for, in one picture of the world
    let forGl = byKind;
    if (onCanvasKinds.size > 0) forGl = new Map([...byKind].filter(([kind]) => !onCanvasKinds.has(kind)));
    const picture = renderer === 'auto' ? renderLiquidsGl(forGl, murkNow) : null;
    if (picture) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const { x, y, w, h, cellX, cellY } = picture;
        if (w > 0 && h > 0) ctx.drawImage(picture.canvas, x, y, w, h, x * cellX, y * cellY, w * cellX, h * cellY);
        GL_LAYERS.forEach(kind => {
            if (forGl.has(kind)) drawExtras(forGl.get(kind), LOOKS[kind]);
        });
        ctx.restore();
    }
    lastUsed = picture ? 'webgl' : 'canvas';
    perfNote('liquids', lastUsed);
    byKind.forEach((list, kind) => {
        if (picture && forGl.has(kind) && GL_LAYERS.includes(kind)) return;
        clusters(list).forEach(group => {
            if (!drawLiquid(kind, group)) rest.push(...group);
        });
    });
    return rest;
}

// Puddles and stray drops apart: droplets in touching grid squares go together, so a field covers only
// where there is liquid instead of all the empty space between a pool and a falling drop
function clusters(list) {
    const cells = new Map();
    for (const b of list) {
        const key = `${Math.floor(b.position.x / CLUSTER)},${Math.floor(b.position.y / CLUSTER)}`;
        let cell = cells.get(key);
        if (!cell) cells.set(key, (cell = []));
        cell.push(b);
    }
    const groups = [];
    const seen = new Set();
    cells.forEach((_, start) => {
        if (seen.has(start)) return;
        seen.add(start);
        const group = [];
        const queue = [start];
        while (queue.length > 0) {
            const key = queue.pop();
            group.push(...cells.get(key));
            const [cx, cy] = key.split(',').map(Number);
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const next = `${cx + dx},${cy + dy}`;
                    if (!seen.has(next) && cells.has(next)) {
                        seen.add(next);
                        queue.push(next);
                    }
                }
            }
        }
        groups.push(group);
    });
    return groups;
}

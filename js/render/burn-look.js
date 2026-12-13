// How a thing burning in its cells looks (physics/grid.js, material grid stage 2): wood browns where it is hot before
// it lights; where it burns it blackens into char that checks into blocks ("alligator" char, the blocks longer along
// its grain), lit from inside by embers that glow all over and brightest in the cracks, flickering out of step; burnt
// out, the blocks go dull black and only the cracks glow, dimming and pulsing as the char cools; a cold burnt part
// stays black. Coal and charcoal don't brown or check (they have their own fissures, render/char.js): they glow in
// patches under a pale film of ash.
// Drawn in the body's own frame, clipped to it (render/materials.js cellHeat). Each frame only one value a cell is
// worked out (how brown, how charred, how bright its faces and its cracks glow, and their colour), into pictures one
// pixel a cell, which the graphics card stretches smoothly over the body and cuts by the crack pattern: a picture of
// the char's blocks and cracks (and fine hairline cracks inside the blocks), made once per grid and zoom, a texel about
// a pixel of the screen whatever the cell size, so the cracks are sharp and look the same with 4, 8 or 16 px cells
// (only the cells a piece takes up are worked out and drawn).
// Low graphics: the plain cell glow (render/cells.js) instead.
import { ctx } from '../core/canvas.js';
import { BURNING, GONE, SPENT, gridShape } from '../physics/grid.js';

const TEXEL_LEAST = 0.5; // px: a texel of the crack pictures is about a pixel of the screen, a power of 2 px, from
const TEXEL_MOST = 4; // this to this
const BLOCK_PX = 11; // px between the middles of the char's blocks, across the grain...
const GRAIN = 1.7; // ...and this many times that along it
const CRACK_PX = 2.2; // px: how wide a crack shows, with its glow
const FINE_CRACK = 0.8; // hairline cracks inside the blocks (blocks half the size): px wide...
const FINE_SHOW = 0.45; // ...and this strong
const TILE = [8, 10]; // the crack pictures repeat every this many blocks along and across the grain

// Char's colours
const SCORCH = [92, 46, 14]; // wood browning as it heats
const BLOCK = [24, 21, 20]; // the face of a block of char
const CRACK = [6, 4, 4]; // the cracks between them
const COAL_BLOCK = [62, 58, 56]; // coal's blocks, under a film of ash

function hash(n) {
    let s = (n * 2654435761) >>> 0;
    s ^= s >>> 15;
    s = Math.imul(s, 2246822519) >>> 0;
    s ^= s >>> 13;
    return s / 4294967296;
}

// The crack pattern of one tile, into crack: per texel, 1 on a crack between two blocks, falling to 0 `width` in (the
// gap between the nearest and the second-nearest block middle, on jittered points, nx by ny of them, repeating)
function crackTile(crack, tw, th, nx, ny, width, show, salt) {
    const bx = tw / nx; // (in texels)
    const by = th / ny;
    for (let ty = 0; ty < th; ty++) {
        const y = ty + 0.5;
        const gy = Math.floor(y / by);
        for (let tx = 0; tx < tw; tx++) {
            const x = tx + 0.5;
            const gx = Math.floor(x / bx);
            let d1 = Infinity, d2 = Infinity;
            for (let j = gy - 1; j <= gy + 1; j++) {
                const wj = ((j % ny) + ny) % ny;
                for (let i = gx - 1; i <= gx + 1; i++) {
                    const k = (((i % nx) + nx) % nx) * 7919 + wj * 104729 + salt;
                    const sx = (i + 0.15 + 0.7 * hash(k)) * bx;
                    const sy = (j + 0.15 + 0.7 * hash(k + 1)) * by;
                    const d = Math.hypot(x - sx, y - sy);
                    if (d < d1) {
                        d2 = d1;
                        d1 = d;
                    } else if (d < d2) d2 = d;
                }
            }
            const q = show * Math.max(0, 1 - (d2 - d1) / (2 * width));
            if (q > crack[ty * tw + tx]) crack[ty * tw + tx] = q;
        }
    }
}

function canvasOf(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

// The pictures of the char, made once per material, way of the grain and texel size, as tiles that repeat: the char
// (blocks and cracks, opaque) and the two masks the glow is cut by (the blocks' faces, the cracks). Coal and charcoal
// draw their own fissures (render/char.js): theirs is one crust, glowing in patches.
const tiles = new Map();
function tileOf(name, along, px) {
    const wood = name === 'wood';
    const key = `${wood ? 'wood' : 'coal'}|${along}|${px}`;
    let t = tiles.get(key);
    if (t) return t;
    const wx = (along ? BLOCK_PX * GRAIN : BLOCK_PX) * (along ? TILE[0] : TILE[1]); // (px)
    const wy = (along ? BLOCK_PX : BLOCK_PX * GRAIN) * (along ? TILE[1] : TILE[0]);
    const tw = wood ? Math.round(wx / px) : 1;
    const th = wood ? Math.round(wy / px) : 1;
    const crack = new Float32Array(tw * th);
    if (wood) {
        const nx = along ? TILE[0] : TILE[1];
        const ny = along ? TILE[1] : TILE[0];
        crackTile(crack, tw, th, nx, ny, CRACK_PX / px, 1, 0);
        crackTile(crack, tw, th, nx * 2, ny * 2, FINE_CRACK / px, FINE_SHOW, 5381);
    }
    const block = wood ? BLOCK : COAL_BLOCK;
    const pics = [canvasOf(tw, th), canvasOf(tw, th), canvasOf(tw, th)];
    const datas = pics.map(p => p.getContext('2d').createImageData(tw, th));
    const [ci, fi, ki] = datas.map(d => d.data);
    for (let i = 0; i < tw * th; i++) {
        const q = crack[i];
        const o = i * 4;
        for (let j = 0; j < 3; j++) ci[o + j] = block[j] + (CRACK[j] - block[j]) * q;
        ci[o + 3] = 255;
        fi[o + 3] = 255 * (1 - q);
        ki[o + 3] = 255 * Math.min(1, q * 1.3);
    }
    pics.forEach((p, i) => p.getContext('2d').putImageData(datas[i], 0, 0));
    // (as patterns for the work pictures, which are drawn a texel to a pixel)
    const ctxW = scratchPicture(7, 1, 1).getContext('2d');
    const [charPat, facePat, crackPat] = pics.map(p => ctxW.createPattern(p, 'repeat'));
    t = { px, tw, th, wx: tw * px, wy: th * px, charPat, facePat, crackPat };
    tiles.set(key, t);
    return t;
}

// Each cell's flicker phase, by where it is in its layout
const phases = new Map(); // cols*rows -> phases
function phasesOf(n) {
    let p = phases.get(n);
    if (!p) {
        p = new Float32Array(n);
        for (let c = 0; c < n; c++) p[c] = hash(c * 31 + 7) * Math.PI * 2;
        phases.set(n, p);
    }
    return p;
}

// Scratch pictures, shared by every body in turn: one pixel a cell (brown, char, the faces' glow, the cracks' glow), and
// one for each of the three layers to be cut in (each its own, so drawing one doesn't wait on the one before)
const scratch = [];
function scratchPicture(i, w, h) {
    let c = scratch[i];
    if (!c) c = scratch[i] = canvasOf(w, h);
    if (c.width < w || c.height < h) {
        c.width = Math.max(c.width, w);
        c.height = Math.max(c.height, h);
    }
    return c;
}

// The cells a grid's outline takes up, as [i0, j0, i1, j1] (a piece remade from a body keeps the body's whole layout of
// cells, most of it empty): worked out once per grid
const spans = new WeakMap(); // mask -> span
function spanOf(g) {
    let sp = spans.get(g.mask);
    if (sp) return sp;
    let i0 = g.cols, j0 = g.rows, i1 = -1, j1 = -1;
    for (let c = 0; c < g.cols * g.rows; c++) {
        if (!g.mask[c]) continue;
        const i = c % g.cols;
        const j = (c - i) / g.cols;
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
    }
    sp = i1 < 0 ? null : [Math.max(0, i0 - 1), Math.max(0, j0 - 1), Math.min(g.cols - 1, i1 + 1), Math.min(g.rows - 1, j1 + 1)];
    spans.set(g.mask, sp);
    return sp;
}

// Red, then orange, then yellow-white as heat rises from 0.3 to 1.2 (as render/materials.js heatRGB)
function glowRGB(heat, d, o) {
    const t = Math.max(0, Math.min(1, (heat - 0.3) / 0.9));
    d[o] = 255;
    d[o + 1] = 40 + 200 * t;
    d[o + 2] = 20 + 120 * Math.max(0, t - 0.6);
}

// Draws b's burning look in its own frame (the caller has moved to it and clipped to it). name: its material.
// time: seconds of game time, for the flicker. Returns false when it holds no cells.
export function drawBurnLook(b, name, time) {
    const g = gridShape(b);
    if (!g) return false;
    const sp = spanOf(g);
    if (!sp) return true;
    // (a texel about a pixel of the screen, as zoomed now: a power of 2 px, so zooming a little makes no new pictures)
    const m = ctx.getTransform();
    const screen = Math.hypot(m.a, m.b) || 1;
    const px = Math.min(TEXEL_MOST, Math.max(TEXEL_LEAST, 2 ** Math.round(Math.log2(1 / screen))));
    const k = tileOf(name, g.cols >= g.rows, px);
    const phase = phasesOf(g.cols * g.rows);
    const { cols, rows, mask, heat, state, fuel } = g;
    const wood = name === 'wood';
    const n = cols * rows;
    // (only the cells its outline takes up, and one round them)
    const [i0, j0, i1, j1] = sp;
    const rw = i1 - i0 + 1;
    const rh = j1 - j0 + 1;
    const pics = [0, 1, 2, 3].map(i => scratchPicture(i, rw, rh));
    const imgs = pics.map(p => p.getContext('2d').createImageData(rw, rh));
    const [brown, char, face, crack] = imgs.map(i => i.data);
    const any = [false, false, false, false];
    for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
            const c = j * cols + i;
            // (a cell outside the outline takes a neighbour's, so the edge doesn't fade out)
            let s = c;
            if (!mask[c]) {
                if (i > 0 && mask[c - 1]) s = c - 1;
                else if (i < cols - 1 && mask[c + 1]) s = c + 1;
                else if (c >= cols && mask[c - cols]) s = c - cols;
                else if (c + cols < n && mask[c + cols]) s = c + cols;
                else continue;
            }
            const o = ((j - j0) * rw + (i - i0)) * 4;
            const h = heat[s];
            const st = state[s];
            const ph = phase[s];
            if (st === BURNING) {
                // Burning: blackening as its fuel goes, its faces glowing red and its cracks orange to yellow, flickering
                const flick = 0.7 + 0.3 * Math.sin(time * (2.3 + ph * 0.3) + ph);
                char[o + 3] = 255 * (0.8 + 0.18 * Math.max(0, Math.min(1, 1 - fuel[s])));
                glowRGB(Math.max(h, 0.8) * 0.75, face, o);
                face[o + 3] = 255 * (wood ? 0.16 : 0.5) * flick;
                glowRGB(0.45 + 0.28 * Math.min(1.2, h) + 0.12 * flick, crack, o); // (orange, yellower where it burns hottest)
                crack[o + 3] = 255 * flick;
                any[1] = any[2] = any[3] = true;
            } else if (st === SPENT || st === GONE) {
                // Burnt out: black, its cracks glowing red while it is hot, pulsing slowly as embers do
                char[o + 3] = 250;
                any[1] = true;
                const warm = Math.max(0, Math.min(1, (h - 0.3) / 0.6));
                if (warm > 0) {
                    const pulse = 0.55 + 0.45 * Math.sin(time * 1.1 + ph);
                    glowRGB(0.4 + 0.5 * warm, crack, o);
                    crack[o + 3] = 255 * warm * pulse;
                    glowRGB(0.4, face, o);
                    face[o + 3] = 255 * 0.12 * warm * pulse;
                    any[2] = any[3] = true;
                }
            } else if (h > 0.2) {
                // Unlit and hot: wood browns
                if (wood) {
                    brown[o] = SCORCH[0];
                    brown[o + 1] = SCORCH[1];
                    brown[o + 2] = SCORCH[2];
                    brown[o + 3] = 255 * Math.min(0.8, ((h - 0.2) / 0.45) * 0.8);
                    any[0] = true;
                }
            }
        }
    }
    const x = g.x0 + i0 * g.cell;
    const y = g.y0 + j0 * g.cell;
    const w = rw * g.cell;
    const hgt = rh * g.cell;
    const ow = Math.ceil(w / px);
    const oh = Math.ceil(hgt / px);
    const smooth = ctx.imageSmoothingEnabled;
    const op = ctx.globalCompositeOperation;
    ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < 4; i++) if (any[i]) pics[i].getContext('2d').putImageData(imgs[i], 0, 0);
    // Wood browning: as it is
    if (any[0]) ctx.drawImage(pics[0], 0, 0, rw, rh, x, y, w, hgt);
    // The char, the glow of its faces and the glow of its cracks: each its cells' values stretched smoothly to texels,
    // cut by the tiles of the blocks, which start at the corner of its cells (a piece remade from them keeps their cracks)
    const shift = new DOMMatrix([1, 0, 0, 1, -((i0 * g.cell) % k.wx) / px, -((j0 * g.cell) % k.wy) / px]);
    const layer = (i, cut, how, add) => {
        const wp = scratchPicture(4 + i, ow, oh);
        const wc = wp.getContext('2d');
        wc.imageSmoothingEnabled = true;
        wc.globalCompositeOperation = 'copy';
        wc.drawImage(pics[i], 0, 0, rw, rh, 0, 0, w / px, hgt / px);
        wc.globalCompositeOperation = how;
        cut.setTransform(shift);
        wc.fillStyle = cut;
        wc.fillRect(0, 0, ow, oh);
        ctx.globalCompositeOperation = add ? 'lighter' : 'source-over';
        ctx.drawImage(wp, 0, 0, ow, oh, x, y, ow * px, oh * px);
    };
    if (any[1]) layer(1, k.charPat, 'source-in', false);
    if (any[2]) layer(2, k.facePat, 'destination-in', true);
    if (any[3]) layer(3, k.crackPat, 'destination-in', true);
    ctx.globalCompositeOperation = op;
    ctx.imageSmoothingEnabled = smooth;
    return true;
}

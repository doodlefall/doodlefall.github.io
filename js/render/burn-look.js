// How a thing burning in its cells looks (physics/grid.js, material grid stage 2): wood browns where it is hot before
// it lights; where it burns it blackens into char that checks into blocks ("alligator" char, the blocks longer along
// its grain), lit from inside by embers that glow all over and brightest in the cracks, flickering out of step; burnt
// out, the blocks go dull black and only the cracks glow, dimming and pulsing as the char cools; a cold burnt part
// stays black. A block of paper scorches tan and brown ahead of its fire and chars to a grey-black film in thin flakes
// along its sheets, its burning front glowing bright orange. Coal checks into angular lumps that grey under ash as they
// burn down, glowing orange-red in their cracks. Rubber darkens as it softens, then burns black and blistered, molten
// orange between its bubbles. Charcoal checks into small blocks under a pale film of ash,
// glowing hot all over and brightest in its cracks.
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
const TILE = [8, 10]; // the crack pictures repeat every this many blocks along and across the grain
const CRACK = [6, 4, 4]; // the colour of the cracks

// Each material's char:
//   block: px between the middles of its blocks, across the grain; grain: this many times that along it; or layers:
//   it chars in sheets (paper), lines `sheets` to a tile `across` px wide and `along` long, broken here and there,
//   with a few cracks across them (blocks `block` px, `crack` wide, `crackShow` strong)
//   crack: px how wide a crack shows, with its glow; fine: hairline cracks inside the blocks (blocks half the size), px
//   wide, and fineShow: how strong
//   face: its blocks' colour; scorch: how it browns as it heats (none: it doesn't), and scorchMost: how far
//   hot: the most its glow goes to on glowRGB's scale (coal: orange-red, never yellow); crackShow: how strongly its
//   cracks glow while it burns (1 if not given)
//   ash: the colour of the ash it greys under as it burns down (up to ashShow), its glow showing dimmed through it
//   faceGlow: how strongly its blocks' faces glow while it burns; front: it glows only where it has just caught, dimming
//   to black as its fuel goes, so its fire is a bright line ahead of black char (paper)
const LOOKS = {
    // (it chars ahead of its fire as the heat soaks in, charIn [from, to, most], and its whole face chars the longer it
    // burns, faceChar: the most black, as the flames on its face would in the round, so it reads as one burning log)
    wood: { block: 11, grain: 1.7, crack: 2.2, fine: 0.8, fineShow: 0.45, face: [24, 21, 20], scorch: [92, 46, 14], scorchMost: 0.8, faceGlow: 0.16, charIn: [0.35, 0.9, 0.78], faceChar: 0.82 },
    // (thin flakes along its sheets, grey-black: burnt paper keeps a sheen; it scorches tan to brown)
    paper: { layers: { along: 240, across: 60, sheets: 20, width: 0.7, show: 0.85, block: 30, crack: 1, crackShow: 0.7 }, face: [32, 31, 32], scorch: [104, 60, 24], scorchMost: 0.85, faceGlow: 0.25, front: true },
    // (angular lumps, black, greying under ash as they burn down, glowing red-orange in their cracks)
    coal: { block: 9, grain: 1, crack: 1.6, fine: 0.7, fineShow: 0.4, face: [26, 25, 26], faceGlow: 0.3, hot: 0.68, ash: [118, 112, 106], ashShow: 0.5 },
    // (it darkens as it softens, then burns black and blistered, molten orange between its bubbles)
    rubber: { block: 8, grain: 1, crack: 1.4, fine: 0.8, fineShow: 0.3, face: [22, 13, 16], scorch: [70, 14, 34], scorchMost: 0.7, faceGlow: 0.1, hot: 0.62, crackShow: 0.6 },
    // (cubes, as charcoal cracks, under a pale film of ash, glowing hot all over and brightest in the cracks)
    charcoal: { block: 7, grain: 1, crack: 1.3, fine: 0.6, fineShow: 0.35, face: [44, 42, 44], faceGlow: 0.45, hot: 0.8, ash: [138, 132, 126], ashShow: 0.4 }
};
const lookOf = name => LOOKS[name] || LOOKS.charcoal;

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

// Lines between sheets, into crack: `sheets` of them across the tile, wavy and broken here and there, repeating. alongX:
// the sheets run along x
function layerTile(crack, tw, th, alongX, sheets, width, show, salt) {
    const ta = alongX ? tw : th;
    const tc = alongX ? th : tw;
    const sp = tc / sheets;
    const pieces = 12; // (each line is broken into this many stretches along the tile, a few of them missing)
    for (let ty = 0; ty < th; ty++) {
        for (let tx = 0; tx < tw; tx++) {
            const a = (alongX ? tx : ty) + 0.5;
            const c = (alongX ? ty : tx) + 0.5;
            const k = Math.floor(c / sp);
            let q = 0;
            for (let kk = k - 1; kk <= k + 1; kk++) {
                const w = ((kk % sheets) + sheets) % sheets;
                const seg = Math.floor((a / ta) * pieces) % pieces;
                if (hash(w * 131 + seg * 7 + salt) < 0.22) continue;
                const waves = 1 + Math.floor(hash(w * 17 + salt) * 3);
                const at = (kk + 0.5) * sp + 0.35 * sp * Math.sin((a / ta) * waves * Math.PI * 2 + hash(w * 29 + salt) * 6.28);
                const v = show * Math.max(0, 1 - Math.abs(c - at) / width);
                if (v > q) q = v;
            }
            const i = ty * tw + tx;
            if (q > crack[i]) crack[i] = q;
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
    const look = lookOf(name);
    const L = look.layers;
    const blocks = !!look.block;
    const key = `${blocks || L ? name : 'charcoal'}|${along}|${px}`;
    let t = tiles.get(key);
    if (t) return t;
    const wx = L ? (along ? L.along : L.across) : blocks ? (along ? look.block * look.grain : look.block) * (along ? TILE[0] : TILE[1]) : px; // (px)
    const wy = L ? (along ? L.across : L.along) : blocks ? (along ? look.block : look.block * look.grain) * (along ? TILE[1] : TILE[0]) : px;
    const tw = Math.round(wx / px);
    const th = Math.round(wy / px);
    const crack = new Float32Array(tw * th);
    if (L) {
        layerTile(crack, tw, th, along, L.sheets, L.width / px, L.show, 0);
        crackTile(crack, tw, th, Math.round(wx / L.block), Math.round(wy / L.block), L.crack / px, L.crackShow, 977);
    } else if (blocks) {
        const nx = along ? TILE[0] : TILE[1];
        const ny = along ? TILE[1] : TILE[0];
        crackTile(crack, tw, th, nx, ny, look.crack / px, 1, 0);
        crackTile(crack, tw, th, nx * 2, ny * 2, look.fine / px, look.fineShow, 5381);
    }
    const block = look.face;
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

// The scratch pictures as in a page just opened. The game doesn't call this: it is for the picture lab
// (js/dev/piclab.js). The pictures only grow, and what a bigger body left in them shows along the bottom and right
// edges of a smaller body's burnt look, so a scene drawn after another one comes out a little different there
export function startBurnLookOver() {
    scratch.length = 0;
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

// A film of ash on a cell (into the brown picture), `share` of the way to the look's ashShow
function ashOn(d, o, look, share) {
    d[o] = look.ash[0];
    d[o + 1] = look.ash[1];
    d[o + 2] = look.ash[2];
    d[o + 3] = 255 * look.ashShow * share;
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
    const look = lookOf(name);
    const scorch = look.scorch;
    // (how far its face has charred: browning first, then black, its cracks glowing faintly while it burns)
    const fc = look.faceChar ? Math.min(1, b.customMeta.faceChar || 0) : 0;
    const faceBrown = fc > 0 ? Math.min(1, fc * 3) * (look.scorchMost || 0) : 0;
    const faceBlack = fc > 0.12 ? look.faceChar * Math.min(1, (fc - 0.12) / 0.88) ** 0.8 : 0;
    const faceGlowing = fc > 0.3 && b.customMeta.burning ? Math.min(1, (fc - 0.3) / 0.5) : 0;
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
                const spent = Math.max(0, Math.min(1, 1 - fuel[s]));
                const fresh = look.front ? Math.max(0, 1 - spent * 1.6) ** 1.5 : 1;
                char[o + 3] = 255 * (look.front ? 0.88 + 0.12 * Math.min(1, spent * 2) : 0.8 + 0.18 * spent);
                const most = look.hot || 9;
                glowRGB(Math.min(most, Math.max(h, 0.8) * (look.front ? 0.6 + 0.5 * fresh : 0.75)), face, o);
                face[o + 3] = 255 * look.faceGlow * flick * fresh;
                glowRGB(Math.min(most, 0.45 + 0.28 * Math.min(1.2, h) + 0.12 * flick), crack, o); // (orange, yellower where it burns hottest)
                crack[o + 3] = 255 * flick * (look.front ? 0.25 + 0.75 * fresh : 1) * (look.crackShow || 1);
                if (look.ash) {
                    ashOn(brown, o, look, spent * 0.6);
                    any[0] = true;
                }
                any[1] = any[2] = any[3] = true;
            } else if (st === SPENT || st === GONE) {
                // Burnt out: black, its cracks glowing red while it is hot, pulsing slowly as embers do
                char[o + 3] = 250;
                any[1] = true;
                if (look.ash) {
                    ashOn(brown, o, look, 1);
                    any[0] = true;
                }
                const warm = Math.max(0, Math.min(1, (h - 0.3) / 0.6));
                if (warm > 0) {
                    const pulse = 0.55 + 0.45 * Math.sin(time * 1.1 + ph);
                    glowRGB(0.4 + 0.5 * warm, crack, o);
                    crack[o + 3] = 255 * warm * pulse;
                    glowRGB(0.4, face, o);
                    face[o + 3] = 255 * 0.12 * warm * pulse;
                    any[2] = any[3] = true;
                }
            } else if (h > 0.2 || fc > 0) {
                // Unlit and hot: wood and paper brown (not what greys under ash: coal)
                if (scorch && !look.ash) {
                    const a = Math.max(faceBrown, h > 0.2 ? Math.min(look.scorchMost, ((h - 0.2) / 0.45) * look.scorchMost) : 0);
                    if (a > 0) {
                        brown[o] = scorch[0];
                        brown[o + 1] = scorch[1];
                        brown[o + 2] = scorch[2];
                        brown[o + 3] = 255 * a;
                        any[0] = true;
                    }
                }
                // Charring before it catches (blackening into blocks as it nears its lighting point, its cracks just
                // glowing), and its face charred as long as it has burnt
                let black = faceBlack;
                let warm = faceGlowing * 0.45;
                if (look.charIn && h > look.charIn[0]) {
                    const [from, to, most] = look.charIn;
                    const s = Math.min(1, (h - from) / (to - from));
                    black = Math.max(black, most * s * s);
                    warm = Math.max(warm, Math.min(1, (h - 0.6) / 0.3));
                }
                if (black > 0) {
                    char[o + 3] = 255 * black;
                    any[1] = true;
                }
                if (warm > 0) {
                    const pulse = 0.55 + 0.45 * Math.sin(time * 1.1 + ph);
                    glowRGB(0.4 + 0.3 * warm, crack, o);
                    crack[o + 3] = 255 * 0.4 * warm * pulse;
                    any[3] = true;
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
    // Wood browning: as it is, under the char (coal's ash: over it all, below)
    if (any[0] && !look.ash) ctx.drawImage(pics[0], 0, 0, rw, rh, x, y, w, hgt);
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
    // (coal's and charcoal's ash: a film over it all, the glow showing dimmed through it)
    if (any[0] && look.ash) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(pics[0], 0, 0, rw, rh, x, y, w, hgt);
    }
    ctx.globalCompositeOperation = op;
    ctx.imageSmoothingEnabled = smooth;
    return true;
}

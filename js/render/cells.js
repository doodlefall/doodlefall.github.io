// Drawing the material grid (physics/grid.js): a body that holds cells glows where its cells are hot, not all over.
// Its cells go into a tiny picture, one pixel a cell, that is drawn stretched over the body with smoothing on, so the
// squares blend into each other. F3 shows every grid's cells.

import { ctx } from '../core/canvas.js';
import { STRIPPED, activeGrids, gridShape, gridStats } from '../physics/grid.js';

let pic = null; // the one picture every body's cells are put into in turn
let picCtx = null;
let overlay = false;

function picture(cols, rows) {
    if (!pic) {
        pic = document.createElement('canvas');
        picCtx = pic.getContext('2d');
    }
    if (pic.width < cols || pic.height < rows) {
        pic.width = Math.max(pic.width, cols);
        pic.height = Math.max(pic.height, rows);
    }
    return picCtx;
}

// Draws b's cells in its own frame (the caller has moved to it and clipped to its outline): colorOf(heat) gives
// [r, g, b, a] (a 0..1) or null for a cell too cool to show. Returns false when b holds no cells (draw it as a whole).
// The picture runs PAD cells past the grid on every side, as its edge cells: the outline can reach past the grid (a
// drawn stroke's round ends), and the smoothing would fade the last cells into nothing.
const PAD = 2;
export function drawCellGlow(b, colorOf) {
    const g = gridShape(b);
    if (!g) return false;
    const { cols, rows, mask, heat } = g;
    const w = cols + PAD * 2;
    const h0 = rows + PAD * 2;
    const pc = picture(w, h0);
    const img = pc.createImageData(w, h0);
    const d = img.data;
    let any = false;
    for (let c = 0; c < cols * rows; c++) {
        // (a cell outside the outline takes the heat of a neighbour inside it, so the edge doesn't fade to nothing)
        let h = mask[c] ? heat[c] : -1;
        let near = c;
        if (h < 0) {
            const i = c % cols;
            if (i > 0 && mask[c - 1]) near = c - 1;
            else if (i < cols - 1 && mask[c + 1]) near = c + 1;
            else if (c >= cols && mask[c - cols]) near = c - cols;
            else if (c + cols < mask.length && mask[c + cols]) near = c + cols;
            else continue;
            h = heat[near];
        }
        const col = g.burnt ? colorOf(h, g.state[mask[c] ? c : near], g.fuel[mask[c] ? c : near]) : colorOf(h);
        if (!col) continue;
        const o = (((c / cols) | 0) + PAD) * w * 4 + ((c % cols) + PAD) * 4;
        d[o] = col[0];
        d[o + 1] = col[1];
        d[o + 2] = col[2];
        d[o + 3] = Math.round(col[3] * 255);
        any = true;
    }
    if (!any) return true;
    // The border: each row's ends as its edge cells, then the rows above and below as the edge rows
    for (let j = PAD; j < PAD + rows; j++) {
        const row = j * w * 4;
        for (let k = 0; k < PAD; k++) {
            d.copyWithin(row + k * 4, row + PAD * 4, row + PAD * 4 + 4);
            d.copyWithin(row + (PAD + cols + k) * 4, row + (PAD + cols - 1) * 4, row + (PAD + cols) * 4);
        }
    }
    for (let k = 0; k < PAD; k++) {
        d.copyWithin(k * w * 4, PAD * w * 4, (PAD + 1) * w * 4);
        d.copyWithin((PAD + rows + k) * w * 4, (PAD + rows - 1) * w * 4, (PAD + rows) * w * 4);
    }
    pc.putImageData(img, 0, 0);
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(pic, 0, 0, w, h0, g.x0 - PAD * g.cell, g.y0 - PAD * g.cell, w * g.cell, h0 * g.cell);
    ctx.imageSmoothingEnabled = smooth;
    return true;
}

// Darkens b round the cells acid has eaten out of it (g.eaten), in its own frame (clipped to its outline): rgb, most
// at the eaten edge, fading out over reach px. Returns false when acid hasn't eaten it by its cells (blacken it as a
// whole). The picture is made again only when cells go.
const darkMade = new WeakMap(); // body -> { mask, gone, cell, pic }
export function drawEatenDark(b, rgb, most, reach) {
    const g = b._grid;
    if (!g || !g.eaten) return false;
    let o = darkMade.get(b);
    if (!o || o.mask !== g.mask || o.gone !== g.gone || o.cell !== g.cell) {
        o = { mask: g.mask, gone: g.gone, cell: g.cell, pic: eatenPicture(g, rgb, most, reach) };
        darkMade.set(b, o);
    }
    if (!o.pic) return true;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(o.pic, g.x0 - PAD * g.cell, g.y0 - PAD * g.cell, o.pic.width * g.cell, o.pic.height * g.cell);
    ctx.imageSmoothingEnabled = smooth;
    return true;
}

// One pixel a cell (PAD more round it, as its edge): dark by how near an eaten cell it is (a chamfer distance)
function eatenPicture(g, rgb, most, reach) {
    const { cols, rows, eaten } = g;
    const n = cols * rows;
    const far = 1e9;
    const d = new Float32Array(n);
    let any = false;
    for (let c = 0; c < n; c++) {
        d[c] = eaten[c] ? 0 : far;
        if (eaten[c]) any = true;
    }
    if (!any) return null;
    const D = Math.SQRT2;
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const c = j * cols + i;
            let v = d[c];
            if (i > 0) v = Math.min(v, d[c - 1] + 1);
            if (j > 0) {
                v = Math.min(v, d[c - cols] + 1);
                if (i > 0) v = Math.min(v, d[c - cols - 1] + D);
                if (i < cols - 1) v = Math.min(v, d[c - cols + 1] + D);
            }
            d[c] = v;
        }
    }
    for (let j = rows - 1; j >= 0; j--) {
        for (let i = cols - 1; i >= 0; i--) {
            const c = j * cols + i;
            let v = d[c];
            if (i < cols - 1) v = Math.min(v, d[c + 1] + 1);
            if (j < rows - 1) {
                v = Math.min(v, d[c + cols] + 1);
                if (i < cols - 1) v = Math.min(v, d[c + cols + 1] + D);
                if (i > 0) v = Math.min(v, d[c + cols - 1] + D);
            }
            d[c] = v;
        }
    }
    const w = cols + PAD * 2;
    const h = rows + PAD * 2;
    const pic = document.createElement('canvas');
    pic.width = w;
    pic.height = h;
    const pc = pic.getContext('2d');
    const img = pc.createImageData(w, h);
    const px = img.data;
    const span = reach / g.cell;
    for (let j = 0; j < h; j++) {
        const jj = Math.min(rows - 1, Math.max(0, j - PAD));
        for (let i = 0; i < w; i++) {
            const ii = Math.min(cols - 1, Math.max(0, i - PAD));
            // (half a cell in, the eaten edge itself is drawn: at full strength there)
            const k = Math.max(0, 1 - Math.max(0, d[jj * cols + ii] - 0.5) / span);
            if (k <= 0) continue;
            const o = (j * w + i) * 4;
            px[o] = rgb[0];
            px[o + 1] = rgb[1];
            px[o + 2] = rgb[2];
            px[o + 3] = Math.round(most * k * k * 255);
        }
    }
    pc.putImageData(img, 0, 0);
    return pic;
}

// Paints the cells acid has stripped of their coating (TNT's wrapper: grid.js stripAt) rgb at alpha most, in b's own
// frame (clipped to its outline). Returns false when it has no cells (paint it as a whole). Made again only when more
// are stripped.
const stripMade = new WeakMap(); // body -> { count, cell, pic }
export function drawStripped(b, rgb, most) {
    const g = b._grid;
    if (!g || !g.eaten) return false;
    let o = stripMade.get(b);
    if (!o || o.count !== (g.stripped || 0) || o.cell !== g.cell || o.eaten !== g.eaten) {
        o = { count: g.stripped || 0, cell: g.cell, eaten: g.eaten, pic: strippedPicture(g, rgb, most) };
        stripMade.set(b, o);
    }
    if (!o.pic) return true;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(o.pic, g.x0 - PAD * g.cell, g.y0 - PAD * g.cell, o.pic.width * g.cell, o.pic.height * g.cell);
    ctx.imageSmoothingEnabled = smooth;
    return true;
}

function strippedPicture(g, rgb, most) {
    const { cols, rows, eaten } = g;
    let any = false;
    for (let c = 0; c < cols * rows && !any; c++) any = eaten[c] === STRIPPED;
    if (!any) return null;
    const w = cols + PAD * 2;
    const h = rows + PAD * 2;
    const pic = document.createElement('canvas');
    pic.width = w;
    pic.height = h;
    const pc = pic.getContext('2d');
    const img = pc.createImageData(w, h);
    const px = img.data;
    for (let j = 0; j < h; j++) {
        const jj = Math.min(rows - 1, Math.max(0, j - PAD));
        for (let i = 0; i < w; i++) {
            const ii = Math.min(cols - 1, Math.max(0, i - PAD));
            if (eaten[jj * cols + ii] !== STRIPPED) continue;
            const o = (j * w + i) * 4;
            px[o] = rgb[0];
            px[o + 1] = rgb[1];
            px[o + 2] = rgb[2];
            px[o + 3] = Math.round(most * 255);
        }
    }
    pc.putImageData(img, 0, 0);
    return pic;
}

// ---- F3: every grid's cells ---------------------------------------------------------------------------------------

export function cellOverlayOn() {
    return overlay;
}

export function setCellOverlay(on) {
    overlay = on;
}

export function initCellOverlay() {
    window.addEventListener('keydown', e => {
        if (e.key !== 'F3' || e.repeat) return;
        e.preventDefault();
        overlay = !overlay;
    });
}

// Each cell as a square coloured by its heat (blue cold, through red, to yellow), with the grid's lines
export function drawCellOverlay() {
    ctx.save();
    for (const b of activeGrids()) {
        const g = gridShape(b);
        if (!g) continue;
        ctx.save();
        ctx.translate(b.position.x, b.position.y);
        ctx.rotate(b.angle);
        for (let c = 0; c < g.cols * g.rows; c++) {
            if (!g.mask[c]) continue;
            const h = g.heat[c];
            const t = Math.max(0, Math.min(1, h / 1.2));
            const r = Math.round(40 + 215 * Math.min(1, t * 2));
            const gg = Math.round(60 + 195 * Math.max(0, t * 2 - 1));
            const bb = Math.round(200 * (1 - Math.min(1, t * 2)));
            ctx.fillStyle = `rgba(${r},${gg},${bb},0.55)`;
            ctx.fillRect(g.x0 + (c % g.cols) * g.cell, g.y0 + Math.floor(c / g.cols) * g.cell, g.cell, g.cell);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        for (let i = 0; i <= g.cols; i++) {
            ctx.moveTo(g.x0 + i * g.cell, g.y0);
            ctx.lineTo(g.x0 + i * g.cell, g.y0 + g.rows * g.cell);
        }
        for (let j = 0; j <= g.rows; j++) {
            ctx.moveTo(g.x0, g.y0 + j * g.cell);
            ctx.lineTo(g.x0 + g.cols * g.cell, g.y0 + j * g.cell);
        }
        ctx.stroke();
        ctx.restore();
    }
    ctx.restore();
    // What it costs: in screen space, top left
    const s = gridStats();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = '12px monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(8, 8, 230, 20);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(`cells ${s.cell}px: ${s.grids} grids, ${s.cells} cells`, 14, 22);
    ctx.restore();
}

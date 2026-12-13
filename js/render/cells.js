// Drawing the material grid (physics/grid.js): a body that holds cells glows where its cells are hot, not all over.
// Its cells go into a tiny picture, one pixel a cell, that is drawn stretched over the body with smoothing on, so the
// squares blend into each other. F3 shows every grid's cells.

import { ctx } from '../core/canvas.js';
import { activeGrids, gridShape, gridStats } from '../physics/grid.js';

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
export function drawCellGlow(b, colorOf) {
    const g = gridShape(b);
    if (!g) return false;
    const { cols, rows, mask, heat } = g;
    const pc = picture(cols, rows);
    const img = pc.createImageData(cols, rows);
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
        const o = c * 4;
        d[o] = col[0];
        d[o + 1] = col[1];
        d[o + 2] = col[2];
        d[o + 3] = Math.round(col[3] * 255);
        any = true;
    }
    if (!any) return true;
    pc.putImageData(img, 0, 0);
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(pic, 0, 0, cols, rows, g.x0, g.y0, cols * g.cell, rows * g.cell);
    ctx.imageSmoothingEnabled = smooth;
    return true;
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

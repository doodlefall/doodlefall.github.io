// Gas drawn soft and cheap (physics/gas.js holds it): one pixel a cell of the gas field, worked out in script for
// the box of cells that hold any, softened with a small blur and stretched over the world with smoothing.
// Steam is white, smoke grey or near black by what burnt, fumes pale green-yellow, hydrogen a faint shimmer.
// Burning hydrogen flashes. Low graphics: no blur and no shimmer. This only reads the field.
import { ctx } from '../core/canvas.js';
import { lowGraphics } from '../core/settings.js';
import { CELL, GAS_KINDS, GH, GW, gasView } from '../physics/gas.js';

// By kind (steam, smoke, soot, fumes, hydrogen): colour, the most it covers, and the amount in a cell that covers
// half of that
const LOOK = {
    steam: { rgb: [236, 241, 247], most: 0.8, half: 1.6 },
    smoke: { rgb: [150, 143, 137], most: 0.88, half: 0.45 },
    soot: { rgb: [58, 50, 46], most: 0.94, half: 0.35 },
    fumes: { rgb: [212, 236, 140], most: 0.55, half: 1.4 },
    hydrogen: { rgb: [214, 232, 255], most: 0.16, half: 0.5 }
};
const LOOKS = GAS_KINDS.map(k => LOOK[k]);
const K = GAS_KINDS.length;
const H = GAS_KINDS.indexOf('hydrogen');
const FLASH_MS = 260;

let pic = null;
let picCtx = null;
let img = null;
const N = GW * GH;
// Premultiplied colour and cover by cell, and a scratch row for the blur
const pr = new Float32Array(N);
const pg = new Float32Array(N);
const pb = new Float32Array(N);
const pa = new Float32Array(N);
const line = new Float32Array(Math.max(GW, GH) + 2);
const flashes = [];

function setUp() {
    pic = document.createElement('canvas');
    pic.width = GW;
    pic.height = GH;
    picCtx = pic.getContext('2d');
    img = picCtx.createImageData(GW, GH);
}

// [1 2 1] / 4 along rows, then along columns, over the box
function blur(arr, x0, y0, x1, y1) {
    for (let y = y0; y <= y1; y++) {
        const o = y * GW;
        for (let x = x0; x <= x1; x++) line[x] = arr[o + x];
        for (let x = x0; x <= x1; x++) {
            const l = x > x0 ? line[x - 1] : 0;
            const r = x < x1 ? line[x + 1] : 0;
            arr[o + x] = (l + 2 * line[x] + r) * 0.25;
        }
    }
    for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) line[y] = arr[y * GW + x];
        for (let y = y0; y <= y1; y++) {
            const t = y > y0 ? line[y - 1] : 0;
            const b = y < y1 ? line[y + 1] : 0;
            arr[y * GW + x] = (t + 2 * line[y] + b) * 0.25;
        }
    }
}

export function drawGas() {
    const view = gasView();
    const now = performance.now();
    while (view.flashes.length > 0) flashes.push({ ...view.flashes.shift(), at: now });
    if (view.box) drawField(view, now);
    if (flashes.length > 0) drawFlashes(now);
}

function drawField(view, now) {
    if (!pic) setUp();
    const low = lowGraphics();
    const { g } = view;
    // A cell of room round the gas for the blur and the smoothing to fade into
    const x0 = Math.max(0, view.box[0] - 1);
    const y0 = Math.max(0, view.box[1] - 1);
    const x1 = Math.min(GW - 1, view.box[2] + 1);
    const y1 = Math.min(GH - 1, view.box[3] + 1);
    const t = now / 1000;
    for (let y = y0; y <= y1; y++) {
        for (let x = x0, i = y * GW + x0; x <= x1; x++, i++) {
            // Each kind's cover; the colours mixed by it, and the cover of all of them together
            let r = 0, gg = 0, b = 0, sum = 0, clear = 1;
            for (let k = 0; k < K; k++) {
                const a = g[k * N + i];
                if (a <= 0) continue;
                const look = LOOKS[k];
                let c = (look.most * a) / (a + look.half);
                if (k === H && !low) c *= 0.45 + 0.55 * Math.sin(t * 6.5 + x * 1.3 + y * 0.9 + Math.sin(t * 2.3 + y * 0.6) * 2);
                if (c <= 0) continue;
                r += look.rgb[0] * c;
                gg += look.rgb[1] * c;
                b += look.rgb[2] * c;
                sum += c;
                clear *= 1 - c;
            }
            const cover = 1 - clear;
            const k = sum > 0 ? cover / sum : 0;
            pr[i] = r * k;
            pg[i] = gg * k;
            pb[i] = b * k;
            pa[i] = cover;
        }
    }
    if (!low) {
        blur(pr, x0, y0, x1, y1);
        blur(pg, x0, y0, x1, y1);
        blur(pb, x0, y0, x1, y1);
        blur(pa, x0, y0, x1, y1);
    }
    const data = img.data;
    // (a ring of clear pixels round the box: the smoothing reads a pixel past the edge)
    const ox0 = Math.max(0, x0 - 1), oy0 = Math.max(0, y0 - 1), ox1 = Math.min(GW - 1, x1 + 1), oy1 = Math.min(GH - 1, y1 + 1);
    for (let y = oy0; y <= oy1; y++) {
        for (let x = ox0; x <= ox1; x++) {
            if (y >= y0 && y <= y1 && x >= x0 && x <= x1) continue;
            data[(y * GW + x) * 4 + 3] = 0;
        }
    }
    for (let y = y0; y <= y1; y++) {
        for (let x = x0, i = y * GW + x0; x <= x1; x++, i++) {
            const a = pa[i];
            const o = i * 4;
            if (a < 0.004) {
                data[o + 3] = 0;
                continue;
            }
            data[o] = pr[i] / a;
            data[o + 1] = pg[i] / a;
            data[o + 2] = pb[i] / a;
            data[o + 3] = a * 255;
        }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    picCtx.putImageData(img, 0, 0, ox0, oy0, ox1 - ox0 + 1, oy1 - oy0 + 1);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = low ? 'low' : 'high';
    ctx.drawImage(pic, x0, y0, w, h, x0 * CELL, y0 * CELL, w * CELL, h * CELL);
    ctx.restore();
}

// Hydrogen burning: a quick bright flash, blue at its edge
function drawFlashes(now) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let n = flashes.length - 1; n >= 0; n--) {
        const f = flashes[n];
        const age = (now - f.at) / FLASH_MS;
        if (age >= 1) {
            flashes.splice(n, 1);
            continue;
        }
        const r = f.r * (0.7 + 0.6 * age);
        const fade = (1 - age) * (f.big ? 1 : 0.5);
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        grad.addColorStop(0, `rgba(255, 250, 225, ${(0.9 * fade).toFixed(3)})`);
        grad.addColorStop(0.35, `rgba(255, 214, 140, ${(0.55 * fade).toFixed(3)})`);
        grad.addColorStop(0.75, `rgba(140, 190, 255, ${(0.25 * fade).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(120, 170, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

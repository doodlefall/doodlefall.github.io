// How the liquid surface looks, shared by the two ways of drawing it: on the graphics card
// (render/liquids-gl.js) and on the canvas (render/liquids.js).
import { WORLD } from '../core/view.js';

export const LEVEL = 0.45; // field level where the surface is (0..1)
export const RIM = 0.1; // the band above it that is drawn in the rim colour
export const FEATHER = 0.12; // the band below it that fades out, so the edge is smooth
export const MAX_SCREEN_DENSITY = 1; // field pixels per CSS pixel, at most: smoothing covers high-DPI screens

// Colours are [r, g, b, a]: rim (the edge), body (just inside) and core (deep inside).
// blob: how far a droplet's blob reaches, in droplet radii (smaller: a lumpier edge).
// diffuse, spec, shine: how strongly the slopes are shaded, how bright the shine is and how tight.
// grains: the colours of the flecks drawn over it, one per grain; fades: each grain is drawn smaller by its
// customMeta.fade (0 to 1), so it fades away (ash); murky: the colours a used-up drop of acid goes to (acidMurk)
export const LOOKS = {
    water: {
        rim: [186, 230, 253, 0.8], body: [56, 189, 248, 0.5], core: [12, 105, 210, 0.74],
        blob: 2.6, diffuse: 0.45, spec: 0.95, shine: 28
    },
    acid: {
        rim: [217, 249, 157, 0.95], body: [163, 230, 53, 0.82], core: [77, 124, 15, 0.94],
        blob: 2.6, diffuse: 0.4, spec: 0.7, shine: 22, glow: true, bubbles: true,
        // Acid that has taken up metal salts (or been thinned): murky olive, going to a green-brown, a little duller
        murky: { rim: [190, 178, 104, 0.95], body: [118, 106, 40, 0.88], core: [58, 46, 14, 0.96] }
    },
    lava: {
        rim: [110, 22, 18, 0.97], body: [220, 66, 10, 0.98], core: [251, 146, 60, 1],
        blob: 2.5, diffuse: 0.3, spec: 0.35, shine: 14, glow: true, embers: true
    },
    sand: {
        rim: [180, 125, 40, 0.98], body: [234, 179, 8, 1], core: [214, 158, 46, 1],
        blob: 2.0, diffuse: 0.55, spec: 0.08, shine: 8,
        grains: ['rgba(120, 80, 20, 0.55)', 'rgba(254, 243, 199, 0.6)', 'rgba(161, 98, 7, 0.5)']
    },
    // Soft, dull and grey, a little lighter at the edge, with dark and pale flecks (bits of char)
    ash: {
        rim: [214, 211, 209, 0.85], body: [168, 162, 158, 0.95], core: [120, 113, 108, 1],
        blob: 2.2, diffuse: 0.5, spec: 0.03, shine: 6, fades: true,
        grains: ['rgba(41, 37, 36, 0.5)', 'rgba(245, 245, 244, 0.55)', 'rgba(87, 83, 78, 0.45)']
    },
    // Molten glass (physics/glassworks.js), drawn by how hot it is: hot, a glowing orange you can half see through,
    // glossy, with a bright yellow edge (lava's is dark)...
    moltenGlass: {
        rim: [255, 214, 130, 0.85], body: [251, 130, 35, 0.7], core: [255, 176, 60, 0.9],
        blob: 2.5, diffuse: 0.3, spec: 0.7, shine: 30, glow: true
    },
    // ...and cooling, clearer, a pale glassy edge round a deeper amber, glowing less, on its way to the clear glass
    // it sets into (a bead glows dull red until it cools: render/materials.js)
    moltenGlassCool: {
        rim: [224, 242, 254, 0.75], body: [253, 186, 116, 0.24], core: [254, 215, 170, 0.3],
        blob: 2.5, diffuse: 0.35, spec: 0.95, shine: 34, glow: true
    },
    // What acid leaves: dull grey-green, gritty, with dark and pale flecks
    slag: {
        rim: [150, 163, 128, 0.95], body: [112, 126, 94, 1], core: [82, 94, 70, 1],
        blob: 2.0, diffuse: 0.55, spec: 0.06, shine: 8,
        grains: ['rgba(40, 48, 32, 0.55)', 'rgba(214, 224, 190, 0.5)', 'rgba(96, 112, 64, 0.5)']
    },
    // Fuels (physics/fuels.js). Oil: golden, see-through and glossy
    oil: {
        rim: [253, 224, 71, 0.7], body: [234, 179, 8, 0.5], core: [161, 98, 7, 0.72],
        blob: 2.6, diffuse: 0.4, spec: 1, shine: 34
    },
    // Tar: black, thick and wet-looking
    tar: {
        rim: [63, 63, 70, 0.97], body: [28, 25, 23, 1], core: [10, 10, 12, 1],
        blob: 2.3, diffuse: 0.5, spec: 0.85, shine: 30
    },
    // Cinders (physics/burning.js): glowing grit of charcoal, orange to yellow inside a dark crust, with black flecks
    // of char and bright ones where it glows hottest
    cinder: {
        rim: [87, 22, 10, 0.95], body: [214, 72, 14, 1], core: [253, 160, 50, 1],
        blob: 2.0, diffuse: 0.5, spec: 0.1, shine: 8, glow: true,
        grains: ['rgba(28, 25, 23, 0.7)', 'rgba(254, 240, 138, 0.75)', 'rgba(41, 37, 36, 0.55)']
    },
    // Gunpowder: dark grey grains, matte, with flecks; wet grains darker (wetGrain)
    powder: {
        rim: [82, 82, 91, 0.97], body: [52, 52, 58, 1], core: [32, 32, 36, 1],
        blob: 2.0, diffuse: 0.55, spec: 0.06, shine: 8,
        grains: ['rgba(161, 161, 170, 0.5)', 'rgba(9, 9, 11, 0.6)', 'rgba(113, 113, 122, 0.45)'], wetGrain: 'rgba(30, 58, 138, 0.75)'
    }
};

// ---- Used-up acid ------------------------------------------------------------------------------------------
// A drop of acid goes from bright lime to murky olive as it is used up (physics/acid.js: customMeta.spent goes from 0
// to 1 as it eats, strength halves each time water thins it). Each drop has a murk, 0 (fresh) to 1; the surface is
// coloured by the murk of the drops near each point, from a coarse grid of the world that both renderers read: the
// graphics card as a texture (liquids-gl.js), the canvas in its pixel loop (liquids.js)
const MURK_OF_SPENT = 1.5; // murk of a drop per unit of its share eaten (fully murky once two thirds is: a drop is gone at 1)
const MURK_OF_WEAK = 0.4; // ...and what being thinned to nothing adds (its strength 1 to 0)
export const MURK_CELL = 10; // world units a cell of the grid is wide
export const MURK_W = Math.ceil(WORLD.w / MURK_CELL);
export const MURK_H = Math.ceil(WORLD.h / MURK_CELL);
const MURK_REACH = 20; // world units: a drop colours the surface this far from it (a droplet's blob reaches 2.6 radii, 8 to 12)
const MURK_PAD = Math.ceil(MURK_REACH / MURK_CELL) + 1; // cells: past a drop's reach, where the grid is still kept clean
const MURK_NONE = 0.01; // murk under this is none: a field of such drops needs no grid

export function acidMurk(meta) {
    const spent = Math.min(1, meta.spent || 0);
    const weak = 1 - Math.min(1, Math.max(0, meta.strength === undefined ? 1 : meta.strength));
    return Math.min(1, spent * MURK_OF_SPENT + weak * MURK_OF_WEAK);
}

const murkSum = new Float32Array(MURK_W * MURK_H); // by cell: the weights of the drops reaching it...
const murkWeighted = new Float32Array(MURK_W * MURK_H); // ...and the same times each one's murk
const murk = new Uint8Array(MURK_W * MURK_H); // the murk in each cell, 0 to 255 (0 where no drop reaches)
let dropMurk = new Float32Array(1024); // the murk of each drop given to murkField, in turn

// The grid of murk, by cell (row by row, from the world's top), for these drops of acid; null when none of them is
// murky (the surface is its plain acid colour). Each drop spreads its murk over the cells within MURK_REACH, most
// where it is, and each cell takes the average of what reaches it. Only the part of the grid near the drops is
// worked out: the rest is not read.
export function murkField(drops) {
    let any = false;
    let x0 = MURK_W, y0 = MURK_H, x1 = -1, y1 = -1;
    if (dropMurk.length < drops.length) dropMurk = new Float32Array(drops.length * 2);
    for (let n = 0; n < drops.length; n++) {
        const b = drops[n];
        const m = (dropMurk[n] = acidMurk(b.customMeta));
        if (m > MURK_NONE) any = true;
        const cx = Math.floor(b.position.x / MURK_CELL);
        const cy = Math.floor(b.position.y / MURK_CELL);
        if (cx < x0) x0 = cx;
        if (cy < y0) y0 = cy;
        if (cx > x1) x1 = cx;
        if (cy > y1) y1 = cy;
    }
    if (!any) return null;
    x0 = Math.max(0, x0 - MURK_PAD);
    y0 = Math.max(0, y0 - MURK_PAD);
    x1 = Math.min(MURK_W - 1, x1 + MURK_PAD);
    y1 = Math.min(MURK_H - 1, y1 + MURK_PAD);
    for (let y = y0; y <= y1; y++) {
        murkSum.fill(0, y * MURK_W + x0, y * MURK_W + x1 + 1);
        murkWeighted.fill(0, y * MURK_W + x0, y * MURK_W + x1 + 1);
    }
    const span = Math.ceil(MURK_REACH / MURK_CELL);
    const reach2 = MURK_REACH * MURK_REACH;
    for (let n = 0; n < drops.length; n++) {
        const { x, y } = drops[n].position;
        const m = dropMurk[n];
        const gx = Math.floor(x / MURK_CELL);
        const gy = Math.floor(y / MURK_CELL);
        const cy1 = Math.min(MURK_H - 1, gy + span);
        const cx0 = Math.max(0, gx - span);
        const cx1 = Math.min(MURK_W - 1, gx + span);
        for (let cy = Math.max(0, gy - span); cy <= cy1; cy++) {
            const dy = (cy + 0.5) * MURK_CELL - y;
            for (let cx = cx0; cx <= cx1; cx++) {
                const dx = (cx + 0.5) * MURK_CELL - x;
                const d2 = dx * dx + dy * dy;
                if (d2 >= reach2) continue;
                const k = 1 - d2 / reach2; // (a drop's weight falls off with the square of the distance: no root to take)
                murkSum[cy * MURK_W + cx] += k;
                murkWeighted[cy * MURK_W + cx] += k * m;
            }
        }
    }
    for (let y = y0; y <= y1; y++) {
        for (let i = y * MURK_W + x0; i <= y * MURK_W + x1; i++) murk[i] = murkSum[i] > 1e-3 ? Math.round((255 * murkWeighted[i]) / murkSum[i]) : 0;
    }
    return murk;
}

// The murk (0 to 1) at a point of the world, from the grid murkField gave (blended between its cells' middles)
export function murkAt(field, x, y) {
    const fx = Math.min(MURK_W - 1, Math.max(0, x / MURK_CELL - 0.5));
    const fy = Math.min(MURK_H - 1, Math.max(0, y / MURK_CELL - 0.5));
    const cx = Math.min(MURK_W - 2, Math.floor(fx));
    const cy = Math.min(MURK_H - 2, Math.floor(fy));
    const tx = fx - cx;
    const ty = fy - cy;
    const i = cy * MURK_W + cx;
    return ((field[i] * (1 - tx) + field[i + 1] * tx) * (1 - ty) + (field[i + MURK_W] * (1 - tx) + field[i + MURK_W + 1] * tx) * ty) / 255;
}

// Molten glass below this heat is drawn with its cooler look
const GLASS_COOLS = 0.85;

// The look a droplet is drawn with: its kind's, but molten glass's by how hot it still is
export function lookOf(meta) {
    const kind = meta.fluidKind;
    return kind === 'moltenGlass' && meta.heat < GLASS_COOLS ? 'moltenGlassCool' : kind;
}

// On the graphics card each kind has a colour channel of a field picture, four to a picture: the first four share
// one; ash, molten glass hot and cooling and slag a second; the fuels (oil, tar, gunpowder, cinders) a third. The
// second and third are made only when there is some. A kind that isn't listed is drawn on the canvas.
export const GL_LAYERS = ['sand', 'lava', 'acid', 'water', 'ash', 'moltenGlass', 'moltenGlassCool', 'slag', 'oil', 'tar', 'powder', 'cinder'];
// The order they are laid over each other, from the bottom (indices into GL_LAYERS): ash and slag under the rest,
// cinders on them (they lie in ash), molten glass over lava (it floats on it), the fuels over everything (as the
// canvas drew them: after the rest), oil on top (it floats)
export const GL_ORDER = [4, 7, 11, 0, 1, 6, 5, 2, 3, 10, 9, 8];

// A droplet's blob: how much it adds to the field at its centre, half-way out and at its edge
export const BLOB = [0.75, 0.36, 0];

// A light from the top left, and the half-way vector for the shine (the viewer looks straight in)
export const LIGHT = norm3(-0.45, -0.75, 0.55);
export const HALF = norm3(LIGHT[0], LIGHT[1], LIGHT[2] + 1);
export const HEIGHT = 9; // how steep the field's slopes look

// Acid and lava glow: the surface shrunk this many times and stretched back, which blurs it, drawn under
// the liquid itself
export const GLOW_SHRINK = 8;
export const GLOW_ALPHA = 0.85;

function norm3(x, y, z) {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
}

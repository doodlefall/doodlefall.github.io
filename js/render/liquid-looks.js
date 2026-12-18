// How the liquid surface looks, shared by the two ways of drawing it: on the graphics card
// (render/liquids-gl.js) and on the canvas (render/liquids.js).
import { WORLD } from '../core/view.js';
import { kindOf } from '../matter/registry.js';
import { GL_LAYERS, LIQUID_LOOKS } from '../matter/tables.js';

export const LEVEL = 0.45; // field level where the surface is (0..1)
export const RIM = 0.1; // the band above it that is drawn in the rim colour
export const FEATHER = 0.12; // the band below it that fades out, so the edge is smooth
export const MAX_SCREEN_DENSITY = 1; // field pixels per CSS pixel, at most: smoothing covers high-DPI screens

// Colours are [r, g, b, a]: rim (the edge), body (just inside) and core (deep inside).
// blob: how far a droplet's blob reaches, in droplet radii (smaller: a lumpier edge).
// diffuse, spec, shine: how strongly the slopes are shaded, how bright the shine is and how tight.
// grains: the colours of the flecks drawn over it, one per grain; fades: each grain is drawn smaller by its
// customMeta.fade (0 to 1), so it fades away (ash); murky: the colours a used-up drop of acid goes to (acidMurk)
export const LOOKS = LIQUID_LOOKS; // (each drop's liquidLook, and molten glass's coolLook as moltenGlassCool: js/matter/drops.js)

// ---- Used-up acid ------------------------------------------------------------------------------------------
// A drop of acid goes from bright lime to murky olive as it is used up (physics/acid.js: customMeta.acidSpent goes
// from 0 to 1 as it eats, strength halves each time water thins it). Each drop has a murk, 0 (fresh) to 1; the surface is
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
    const spent = Math.min(1, meta.acidSpent || 0);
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

// The look a droplet is drawn with: its kind's, but one with a coolLook (molten glass) by how hot it still is
export function lookOf(meta) {
    const kind = meta.fluidKind;
    return meta.heat < GLASS_COOLS && kindOf(kind).coolLook ? kind + 'Cool' : kind;
}

// On the graphics card each kind has a colour channel of a field picture, four to a picture: the first four share
// one; ash, molten glass hot and cooling and slag a second; the fuels (oil, tar, gunpowder, cinders) a third. The
// second and third are made only when there is some. A kind that isn't listed is drawn on the canvas.
export { GL_LAYERS }; // (by each look's glLayer: sand, lava, acid, water, ash, molten glass hot and cooling, slag, oil, tar, gunpowder, cinders)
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

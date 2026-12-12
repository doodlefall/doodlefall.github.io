// How the liquid surface looks, shared by the two ways of drawing it: on the graphics card
// (render/liquids-gl.js) and on the canvas (render/liquids.js).

export const LEVEL = 0.45; // field level where the surface is (0..1)
export const RIM = 0.1; // the band above it that is drawn in the rim colour
export const FEATHER = 0.12; // the band below it that fades out, so the edge is smooth
export const MAX_SCREEN_DENSITY = 1; // field pixels per CSS pixel, at most: smoothing covers high-DPI screens

// Colours are [r, g, b, a]: rim (the edge), body (just inside) and core (deep inside).
// blob: how far a droplet's blob reaches, in droplet radii (smaller: a lumpier edge).
// diffuse, spec, shine: how strongly the slopes are shaded, how bright the shine is and how tight.
// grains: the colours of the flecks drawn over it, one per grain; fades: each grain is drawn smaller by its
// customMeta.fade (0 to 1), so it fades away (ash)
export const LOOKS = {
    water: {
        rim: [186, 230, 253, 0.8], body: [56, 189, 248, 0.5], core: [12, 105, 210, 0.74],
        blob: 2.6, diffuse: 0.45, spec: 0.95, shine: 28
    },
    acid: {
        rim: [217, 249, 157, 0.95], body: [163, 230, 53, 0.82], core: [77, 124, 15, 0.94],
        blob: 2.6, diffuse: 0.4, spec: 0.7, shine: 22, glow: true, bubbles: true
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
    // Gunpowder: dark grey grains, matte, with flecks; wet grains darker (wetGrain)
    powder: {
        rim: [82, 82, 91, 0.97], body: [52, 52, 58, 1], core: [32, 32, 36, 1],
        blob: 2.0, diffuse: 0.55, spec: 0.06, shine: 8,
        grains: ['rgba(161, 161, 170, 0.5)', 'rgba(9, 9, 11, 0.6)', 'rgba(113, 113, 122, 0.45)'], wetGrain: 'rgba(30, 58, 138, 0.75)'
    }
};

// Molten glass below this heat is drawn with its cooler look
const GLASS_COOLS = 0.85;

// The look a droplet is drawn with: its kind's, but molten glass's by how hot it still is
export function lookOf(meta) {
    const kind = meta.fluidKind;
    return kind === 'moltenGlass' && meta.heat < GLASS_COOLS ? 'moltenGlassCool' : kind;
}

// On the graphics card each kind has a colour channel of a field picture, four to a picture: the first four share
// one; ash, molten glass hot and cooling and slag a second; the fuels (oil, tar, gunpowder) a third. The second and
// third are made only when there is some. A kind that isn't listed is drawn on the canvas.
export const GL_LAYERS = ['sand', 'lava', 'acid', 'water', 'ash', 'moltenGlass', 'moltenGlassCool', 'slag', 'oil', 'tar', 'powder'];
// The order they are laid over each other, from the bottom (indices into GL_LAYERS): ash and slag under the rest,
// molten glass over lava (it floats on it), the fuels over everything (as the canvas drew them: after the rest),
// oil on top (it floats)
export const GL_ORDER = [4, 7, 0, 1, 6, 5, 2, 3, 10, 9, 8];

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

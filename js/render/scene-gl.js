// One WebGL context for the whole scene (docs/material-framework.md, stage 3, part A): the liquids
// (liquids-gl.js) and the black holes' lens (holes-lens.js) draw through it, on one canvas that isn't shown, and copy
// what they drew onto the game's canvas. Phones allow few contexts, and textures can't be shared between two.
//
// The rules for a user, since none owns the context:
// - Draw into the top left w x h of the canvas (fitScene(w, h) first: it returns the canvas's height H, and the
//   viewport is (0, H - h, w, h), as WebGL's y runs up) and copy from (0, 0, w, h).
// - Set every piece of state a draw needs at every draw (program, buffers, attributes, textures and their units,
//   blending, scissor, viewport, framebuffer, pixel storage); disable the attribute arrays it enabled other than 0;
//   leave the clear colour at transparent black.
// - Build programs and textures again when the generation changes: the context was lost and has come back, and
//   everything made in the old one is gone.
// When WebGL is missing, lost or turned off with setSceneRenderer('canvas'), sceneGl() is null and the game draws
// everything on the canvas as it always could.

const GROW_BY = 256; // px: the canvas grows in steps of this, and never shrinks

let canvas = null;
let gl = null;
let status = 'new'; // 'new', 'ready', 'lost' or 'none' (no WebGL here)
let generation = 0;
let mode = 'auto';
let loser = null; // WEBGL_lose_context, for testing (asked for while the context is there)
const scene = { gl: null, canvas: null, generation: 0 };

// 'auto': WebGL where it can be used; 'canvas': everything drawn on the canvas, to compare or as if WebGL were missing
export function setSceneRenderer(to) {
    mode = to === 'canvas' ? 'canvas' : 'auto';
}

export function sceneRenderer() {
    return mode;
}

function setUp() {
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = GROW_BY;
    canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault(); // (so that it can come back)
        status = 'lost';
    });
    canvas.addEventListener('webglcontextrestored', () => {
        generation++;
        scene.generation = generation;
        startState();
        status = 'ready';
    });
    // No software WebGL: drawing on the canvas is the better fallback
    gl = canvas.getContext('webgl', {
        alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false,
        failIfMajorPerformanceCaveat: true
    });
    if (!gl) throw new Error('no WebGL');
    loser = gl.getExtension('WEBGL_lose_context');
    scene.gl = gl;
    scene.canvas = canvas;
    scene.generation = generation;
    startState();
}

function startState() {
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
}

// { gl, canvas, generation } to draw with now, or null: draw on the canvas
export function sceneGl() {
    if (mode === 'canvas') return null;
    if (status === 'new') {
        try {
            setUp();
            status = gl.isContextLost() ? 'lost' : 'ready';
        } catch (e) {
            console.warn('The scene is drawn on the canvas instead of with WebGL:', e.message);
            status = 'none';
        }
    }
    if (status !== 'ready' || gl.isContextLost()) return null;
    return scene;
}

// What drew the last frame's WebGL parts: 'webgl', or 'canvas' and why
export function sceneStatus() {
    if (mode === 'canvas') return 'canvas (forced)';
    return status === 'ready' && !gl.isContextLost() ? 'webgl' : `canvas (${status === 'new' ? 'not set up' : status})`;
}

// Makes the canvas at least w x h; returns its height
export function fitScene(w, h) {
    const side = (have, need) => (have >= need ? have : Math.ceil(need / GROW_BY) * GROW_BY);
    const width = side(canvas.width, w);
    const height = side(canvas.height, h);
    if (width !== canvas.width) canvas.width = width;
    if (height !== canvas.height) canvas.height = height;
    return canvas.height;
}

// For testing the way back (from the console): lose the context as a phone might, and get it back
export function loseScene() {
    if (loser) loser.loseContext();
    return !!loser;
}

export function restoreScene() {
    if (loser) loser.restoreContext();
    return !!loser;
}

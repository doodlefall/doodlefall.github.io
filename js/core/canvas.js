// The drawing canvas and its 2D context.

export const canvas = document.getElementById('worldCanvas');
// Opaque: every frame paints all of it, so the browser needn't blend the page in from behind
const screenCtx = canvas.getContext('2d', { alpha: false });
// What every module draws on: the canvas's context, or for a while another one (drawingOn)
export let ctx = screenCtx;

// Runs fn with every module's ctx pointing at another 2D context: render/body-pictures.js paints a body's kept
// picture with the same code that draws it on the canvas
export function drawingOn(other, fn) {
    const was = ctx;
    ctx = other;
    try {
        return fn();
    } finally {
        ctx = was;
    }
}

// Lensing: the backdrop and whatever is behind a black hole bend around it, with a bright ring at its edge.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// It works on the finished picture. Once the bodies and joints are drawn, the square of canvas around each
// black hole is copied to a small canvas, handed to the graphics card as a texture, drawn again bent (a
// WebGL shader) and put back. A pixel at distance r from the hole shows what was at r - E² / r on the same
// line through the hole, which is how a point mass bends light: E is the Einstein radius, where whatever
// lies right behind the hole is spread into a ring. Towards the edge of the lens the bend fades to nothing,
// so what goes back there is the canvas as it was, to the pixel.
// When every hole has bent its surroundings, each gets its shadow (black out to E: nothing shows from
// there) and its ring, drawn on the canvas as usual, so a neighbour's lens doesn't bend them out of shape.
// The game's canvas is only ever drawn from (as render/backdrop-cache.js does), never read back.
import { canvas, ctx } from '../core/canvas.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { view } from '../core/view.js';
import { TAU } from '../toys/common.js';
import { horizonOf, lookSizeOf, spinOf } from '../toys/holes/size.js';
import { fitScene, sceneGl } from './scene-gl.js';

// How strongly a black hole bends the picture: its Einstein radius, in horizons (size.js: horizonOf).
// What is r px from the hole is drawn about (LENS_STRENGTH * horizon)² / r px further out, and the
// hole's shadow is that many horizons wide. 0: no bend, only the ring.
export const LENS_STRENGTH = 1.3;

const LENS_REACH = 2.8; // look sizes (size.js: lookSizeOf): where the bend has faded to nothing
const MAX_LENSES = 8; // holes bent in one frame; the ones after that only get their ring
const RING_WIDTH = 1.3; // px: the bright ring where the hole's horizon shows through its lens
const RING_MIN_WIDTH = 1.2; // canvas pixels: it is never drawn thinner than this, however small the screen
const RING_GLOW = 3; // px: how far its faint glow reaches on each side
const RING_BRIGHT = 'rgb(255, 238, 206)'; // warm white, on the side turning towards us
const RING_DIM = 'rgb(176, 150, 138)'; // and on the far side
const RING_TURN = 0.8; // radians a second: the brighter side goes round with the hole's spin
// The helper canvases (px a side): big enough from the start for an ordinary hole on a sharp screen, and
// growing in steps for a bigger one, so a hole that grows doesn't make new canvases every frame
const MIN_SIDE = 512;
const GROW_BY = 128;

const VERTEX = `
attribute vec2 a_pos;
void main() {
    gl_Position = vec4(a_pos, 0., 1.);
}`;

const FRAGMENT = `
precision highp float;
uniform sampler2D u_picture;
uniform vec2 u_size; // the whole picture, px
uniform float u_top; // the height of the canvas drawn on, px (the picture is drawn at its top left)
uniform vec2 u_cut; // the part of it that holds this hole's surroundings (from the top left corner), px
uniform vec2 u_centre; // the hole in it, px from the top left corner
uniform float u_einstein; // px
uniform float u_reach; // px

void main() {
    vec2 p = vec2(gl_FragCoord.x, u_top - gl_FragCoord.y); // the canvas's y runs down
    vec2 v = p - u_centre;
    float r = length(v);
    if (r >= u_reach) {
        gl_FragColor = vec4(0.); // left as it is
        return;
    }
    // The bend, fading to nothing (and to no slope) at the edge of the lens
    float fade = 1. - (r * r) / (u_reach * u_reach);
    float from = max(0., r - u_einstein * u_einstein * fade * fade / max(r, 0.001));
    vec2 at = u_centre + v * (from / max(r, 0.001));
    // A hole at the edge of the canvas would show what is beyond the edge: there, the picture mirrored
    at = clamp(u_cut - abs(u_cut - abs(at)), vec2(0.5), u_cut - 0.5);
    gl_FragColor = vec4(texture2D(u_picture, at / u_size).rgb, 1.);
}`;

const UNIFORMS = ['u_picture', 'u_size', 'u_top', 'u_cut', 'u_centre', 'u_einstein', 'u_reach'];

let on = true; // dev: setLens(false) leaves the picture as it is, to compare
let cut = null; // the canvas around a hole, copied here on its way to the graphics card
let cutCtx = null;
let lens = null; // the WebGL canvas the bent picture is drawn on: the scene's (scene-gl.js)
let gl = null;
let built = -1; // the scene context's generation at was made in
let failed = -1; // ...and the one setting up failed in (it isn't tried again in that one)
let at = null; // the program, its buffer and texture, and where the shader's uniforms are, while ready
const bent = []; // the holes whose surroundings were bent this frame
const onePixel = new Uint8Array(4);

// For comparing pictures and timing (from the console): the lens and the rings on or off
export function setLens(to) {
    on = !!to;
}

function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
    return shader;
}

function setUp() {
    if (!cut) {
        cut = document.createElement('canvas');
        cut.width = cut.height = MIN_SIDE;
        cutCtx = cut.getContext('2d', { alpha: false });
    }
    // The shader works in canvas pixels: with less than full precision the picture would come out in blocks
    const precise = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!precise || precise.precision < 23) throw new Error('WebGL here is not precise enough');
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.bindAttribLocation(program, 0, 'a_pos');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'program');
    gl.useProgram(program);
    at = { program };
    UNIFORMS.forEach(name => { at[name] = gl.getUniformLocation(program, name); });
    gl.uniform1i(at.u_picture, 0);
    // One triangle that covers the whole picture
    at.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, at.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    at.texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, at.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl.isContextLost()) throw new Error('context lost');
}

function ready() {
    const scene = sceneGl();
    if (!scene) return false;
    if (built !== scene.generation) {
        if (failed === scene.generation) return false;
        gl = scene.gl;
        lens = scene.canvas;
        try {
            setUp();
            built = scene.generation;
        } catch (e) {
            console.warn('Black holes are drawn without their lens:', e.message);
            failed = scene.generation;
            at = null;
            return false;
        }
    }
    return true;
}

// The cut canvas at least w x h (the scene's canvas: fitScene)
function fit(w, h) {
    const side = (have, need) => (have >= need ? have : Math.ceil(need / GROW_BY) * GROW_BY);
    const width = side(cut.width, w);
    const height = side(cut.height, h);
    if (width === cut.width && height === cut.height) return;
    cut.width = width;
    cut.height = height;
}

// Everything the lens draws with, set again at each draw: the context is shared (scene-gl.js)
function useLens() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(at.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, at.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, at.texture);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
}

// Bends the canvas around a hole. Returns false when it didn't (the hole is off the canvas, there are
// too many, or WebGL can't be used).
function bend(well) {
    // Where the hole is on the canvas, whatever the camera and the screen shake are doing
    const m = ctx.getTransform();
    const k = m.a; // canvas pixels per world unit
    const cx = m.a * well.x + m.e;
    const cy = m.d * well.y + m.f;
    const reach = lookSizeOf(well) * LENS_REACH * k;
    // The square around it, as far as it is on the canvas
    const x0 = Math.max(0, Math.floor(cx - reach));
    const y0 = Math.max(0, Math.floor(cy - reach));
    const w = Math.min(canvas.width, Math.ceil(cx + reach)) - x0;
    const h = Math.min(canvas.height, Math.ceil(cy + reach)) - y0;
    if (w < 2 || h < 2 || bent.length >= MAX_LENSES || !ready()) return false;
    fit(w, h);
    const H = fitScene(w, h);
    useLens();

    cutCtx.drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cut);
    gl.viewport(0, H - h, w, h); // the picture's top left corner (its y runs up)
    gl.uniform2f(at.u_size, cut.width, cut.height);
    gl.uniform1f(at.u_top, H);
    gl.uniform2f(at.u_cut, w, h);
    gl.uniform2f(at.u_centre, cx - x0, cy - y0);
    gl.uniform1f(at.u_einstein, horizonOf(well) * LENS_STRENGTH * k);
    gl.uniform1f(at.u_reach, reach);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(lens, 0, 0, w, h, x0, y0, w, h);
    ctx.restore();
    return true;
}

// Does this hole get a ring (and a lens)? Black holes only: a white hole and a shot from the hole gun
// are left as they are.
function lensed(well) {
    return well.mode === 'pull' && !well.shot;
}

// Where a hole's horizon shows through its own lens, px from its middle: there goes the ring
function ringRadius(well) {
    const horizon = horizonOf(well);
    const einstein = horizon * LENS_STRENGTH;
    const reach = lookSizeOf(well) * LENS_REACH;
    let r = horizon;
    for (let i = 0; i < 4; i++) {
        const fade = Math.max(0, 1 - (r * r) / (reach * reach));
        r = (horizon + Math.sqrt(horizon * horizon + 4 * einstein * einstein * fade * fade)) / 2;
    }
    return r;
}

// A thin bright line with a faint glow around it, brighter on the side turning towards us
function drawRing(well, radius, width, t) {
    let color = RING_BRIGHT;
    if (ctx.createConicGradient) {
        color = ctx.createConicGradient(t * RING_TURN * Math.sign(spinOf(well)), well.x, well.y);
        color.addColorStop(0, RING_BRIGHT);
        color.addColorStop(0.5, RING_DIM);
        color.addColorStop(1, RING_BRIGHT);
    }
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(well.x, well.y, radius, 0, TAU);
    ctx.globalAlpha = 0.07;
    ctx.lineWidth = width + RING_GLOW * 2;
    ctx.stroke();
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = width + RING_GLOW;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = width;
    ctx.stroke();
}

// Over everything the holes bent: the rings, then the shadows (so one hole's shadow hides the part of
// another's ring that falls inside it)
function drawRingsAndShadows(t) {
    const wells = state.attractors;
    const width = Math.max(RING_WIDTH, RING_MIN_WIDTH / (view.dpr * view.scale));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < wells.length; i++) {
        const well = wells[i];
        if (!lensed(well)) continue;
        // Without its lens, the ring goes around the core as it is drawn
        drawRing(well, bent.includes(well) ? ringRadius(well) : horizonOf(well) + width / 2, width, t);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    for (let i = 0; i < bent.length; i++) {
        ctx.beginPath();
        ctx.arc(bent[i].x, bent[i].y, horizonOf(bent[i]) * LENS_STRENGTH, 0, TAU);
        ctx.fill();
    }
    ctx.restore();
}

export const lensFeature = {
    // Over the bodies and joints, so they bend with the rest
    drawOver(well) {
        if (!on || !lensed(well) || !(LENS_STRENGTH > 0) || lowGraphics()) return;
        if (bend(well)) bent.push(well);
    },
    drawOnce(t) {
        if (state.attractors.length === 0) return;
        if (on && !lowGraphics()) drawRingsAndShadows(t);
        bent.length = 0;
    }
};

// For timing (from the console): wait until the graphics card has finished what the lenses asked for
export function finishLens() {
    if (at && sceneGl()) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePixel);
}

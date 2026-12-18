// Liquids on the graphics card (WebGL): the surface render/liquids.js used to work out pixel by pixel in
// script, with no pixels read back. Three passes over a picture of the whole world frame:
//   1. the field: every droplet's soft blob, added up, each kind of liquid in its own colour channel (four to
//      a picture: the kinds past four, ash and molten glass, go in a second picture and the fuels in a third, each
//      drawn only when there is some)
//   2. the glow under acid, lava and molten glass: their surface, shrunk to an eighth (stretched back in pass 3)
//   3. the surface: each kind cut off at the level, coloured by how deep it is and lit, one over the other (acid
//      from lime to murky olive by a small picture of the world's murk: liquid-looks.js murkField)
// render/liquids.js draws the picture onto the canvas, and draws the liquids itself where WebGL is missing.
// The context is the scene's (scene-gl.js), shared with the rest of what WebGL draws.
import { WORLD, view } from '../core/view.js';
import { fitScene, sceneGl } from './scene-gl.js';
import {
    BLOB, FEATHER, GLOW_ALPHA, GLOW_SHRINK, GL_LAYERS, GL_ORDER, HALF, HEIGHT, LEVEL, LIGHT, LOOKS, MAX_SCREEN_DENSITY, MURK_CELL,
    MURK_H, MURK_W, RIM
} from './liquid-looks.js';

const MAX_SIDE = 4096; // pixels: a wider screen gets a coarser picture
const FLOATS_PER_DROP = 30; // 6 corners of: x, y, corner x, corner y, layer
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]; // a square as two triangles
const CHANNELS = 'rgba';
const PER_PICTURE = 4; // layers to a field picture: one in each colour channel
const LAYERS = GL_LAYERS.length;
const PICTURES = Math.ceil(LAYERS / PER_PICTURE); // at most 3: texture units 0, 2 and 3 (1 is the glow, 4 the murk)
const GLOW_LAYERS = GL_LAYERS.map((kind, i) => (LOOKS[kind].glow ? i : -1)).filter(i => i >= 0);
const GLOW_FIRST = GL_ORDER.find(i => GLOW_LAYERS.includes(i)); // the glow goes under the first glowing layer laid on
// Picture p's names in the shaders: its field u_field, u_field2, u_field3, whether it has anything (u_second,
// u_third: the first always has) and its values at a pixel (f, f2, f3 and their differences)
const SUFFIX = ['', '2', '3'];
const HAS = ['', 'u_second', 'u_third'];
const UNIT = [0, 2, 3];
const MURK_UNIT = 4; // texture unit of the murk grid
const ACID = GL_LAYERS.indexOf('acid'); // acid's layer: the one whose colour goes murky

const num = x => (Number.isInteger(x) ? `${x}.` : `${x}`);
const vec3 = v => `vec3(${v.map(num).join(', ')})`;
const vec2 = v => `vec2(${v.map(num).join(', ')})`;

const FIELD_VERTEX = `
attribute vec2 a_pos;
attribute vec2 a_corner;
attribute float a_layer;
uniform vec2 u_world;
uniform float u_base; // the first layer in the picture being drawn
varying vec2 v_corner;
varying vec4 v_channel;
void main() {
    v_corner = a_corner;
    v_channel = vec4(lessThan(abs(vec4(a_layer - u_base) - vec4(0., 1., 2., 3.)), vec4(0.5)));
    gl_Position = vec4(a_pos.x / u_world.x * 2. - 1., 1. - a_pos.y / u_world.y * 2., 0., 1.);
}`;

const FIELD_FRAGMENT = `
precision mediump float;
varying vec2 v_corner;
varying vec4 v_channel;
void main() {
    float t = length(v_corner);
    float a = t < 0.5 ? mix(${num(BLOB[0])}, ${num(BLOB[1])}, t * 2.) : mix(${num(BLOB[1])}, ${num(BLOB[2])}, t * 2. - 1.);
    gl_FragColor = v_channel * (t < 1. ? a : 0.);
}`;

const SCREEN_VERTEX = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0., 1.);
}`;

// One layer's surface laid over what is there so far (c), from the field (f, or f2, f3 for the second and third
// pictures) and its differences (dx, dy)
// (acid's colours move toward the murky ones by the murk where it is: u_murk, a picture of the world, y running down)
const layerLine = i => {
    const ch = CHANNELS[i % PER_PICTURE];
    const p = Math.floor(i / PER_PICTURE);
    const n = SUFFIX[p];
    let line = `c = over(c, surface(f${n}.${ch}, vec2(dx${n}.${ch}, dy${n}.${ch}), u_rim[${i}], u_body[${i}], u_core[${i}], u_shading[${i}]));`;
    if (i === ACID) {
        line = `{ float am = u_murkOn * texture2D(u_murk, vec2(uv.x, 1. - uv.y) * MURK_SCALE).r;
        c = over(c, surface(f${n}.${ch}, vec2(dx${n}.${ch}, dy${n}.${ch}), mix(u_rim[${i}], u_murkRim, am), mix(u_body[${i}], u_murkBody, am), mix(u_core[${i}], u_murkCore, am), u_shading[${i}])); }`;
    }
    return p > 0 ? `    if (${HAS[p]} > 0.5) ${line}` : `    ${line}`;
};

// The field of pictures past the first, where layers lists a layer of theirs (pictures: the indices to read)
const fetchPictures = pictures => pictures.filter(p => p > 0).map(p => `    vec4 f${SUFFIX[p]} = vec4(0.); vec4 dx${SUFFIX[p]} = vec4(0.); vec4 dy${SUFFIX[p]} = vec4(0.);
    if (${HAS[p]} > 0.5) fieldAt(u_field${SUFFIX[p]}, uv, f${SUFFIX[p]}, dx${SUFFIX[p]}, dy${SUFFIX[p]});`).join('\n');
const picturesOf = layers => [...new Set(layers.map(i => Math.floor(i / PER_PICTURE)))];

const SURFACE_COMMON = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_field;
uniform sampler2D u_field2; // the layers past the first four
uniform sampler2D u_field3; // the layers past the first eight
uniform float u_second; // 1 when there is anything in u_field2
uniform float u_third; // 1 when there is anything in u_field3
uniform vec2 u_texel; // one field pixel
uniform vec2 u_slope; // a field difference across two pixels, as a slope (across, down)
uniform vec4 u_rim[${LAYERS}];
uniform vec4 u_body[${LAYERS}];
uniform vec4 u_core[${LAYERS}];
uniform vec3 u_shading[${LAYERS}]; // diffuse, spec, shine
uniform sampler2D u_murk; // how murky the acid is over the world (liquid-looks.js murkField), in the red channel
uniform float u_murkOn; // 0: no acid is murky (u_murk is not read)
uniform vec4 u_murkRim; // what acid's rim, body and core colours go to as it gets murky
uniform vec4 u_murkBody;
uniform vec4 u_murkCore;
varying vec2 v_uv;
const vec2 MURK_SCALE = ${vec2([WORLD.w / (MURK_W * MURK_CELL), WORLD.h / (MURK_H * MURK_CELL)])}; // the world's width and height in the grid's
const float LEVEL = ${num(LEVEL)};
const float RIM = ${num(RIM)};
const float FEATHER = ${num(FEATHER)};
const vec3 LIGHT = ${vec3(LIGHT)};
const vec3 HALF = ${vec3(HALF)};

// One liquid's colour at a point (not premultiplied): f is its field there, d the field's difference across
// two pixels. Coloured by depth; inside the edge, lit with the field as a height map.
vec4 surface(float f, vec2 d, vec4 rim, vec4 body, vec4 core, vec3 shading) {
    if (f < LEVEL - FEATHER) return vec4(0.);
    if (f < LEVEL) return vec4(rim.rgb, rim.a * pow((f - LEVEL + FEATHER) / FEATHER, 1.5));
    vec4 c = f < LEVEL + RIM ? rim : mix(body, core, min(1., (f - LEVEL - RIM) / (1. - LEVEL - RIM)));
    vec3 n = normalize(vec3(-d * u_slope, 1.));
    float lit = 1. + shading.x * (dot(n, LIGHT) - LIGHT.z) * 2.;
    float s = max(0., pow(max(dot(n, HALF), 0.), shading.z) - pow(HALF.z, shading.z)) * shading.y;
    return clamp(vec4(c.rgb * lit + s, max(c.a, s)), 0., 1.);
}

// src (not premultiplied) over dst (premultiplied)
vec4 over(vec4 dst, vec4 src) {
    return vec4(src.rgb * src.a, src.a) + dst * (1. - src.a);
}

void fieldAt(sampler2D field, vec2 uv, out vec4 f, out vec4 dx, out vec4 dy) {
    f = texture2D(field, uv);
    dx = texture2D(field, uv + vec2(u_texel.x, 0.)) - texture2D(field, uv - vec2(u_texel.x, 0.));
    // The world's y runs down, the picture's up
    dy = texture2D(field, uv - vec2(0., u_texel.y)) - texture2D(field, uv + vec2(0., u_texel.y));
}`;

// Each glow pixel covers GLOW_SHRINK x GLOW_SHRINK field pixels: the average of 4 x 4 samples across them
const GLOW_FRAGMENT = `${SURFACE_COMMON}
uniform vec2 u_glowScale; // how much more of the field the glow picture covers than there is (it is rounded up)

vec4 glowing(vec2 uv) {
    vec4 f; vec4 dx; vec4 dy;
    fieldAt(u_field, uv, f, dx, dy);
${fetchPictures(picturesOf(GLOW_LAYERS))}
    vec4 c = vec4(0.);
${GLOW_LAYERS.map(layerLine).join('\n')}
    return c;
}

void main() {
    vec2 uv = v_uv * u_glowScale;
    vec4 sum = vec4(0.);
    for (int j = 0; j < 4; j++) {
        for (int i = 0; i < 4; i++) {
            sum += glowing(uv + (vec2(float(i), float(j)) - 1.5) * ${num(GLOW_SHRINK / 4)} * u_texel);
        }
    }
    gl_FragColor = sum / 16.;
}`;

const GLOW_UNDER = `    if (u_glowAlpha > 0.) {
        vec2 g = v_uv / u_glowScale;
        vec2 o = u_glowTexel * 0.25;
        vec4 glow = (texture2D(u_glow, g + o) + texture2D(u_glow, g - o)
            + texture2D(u_glow, g + vec2(o.x, -o.y)) + texture2D(u_glow, g + vec2(-o.x, o.y))) * 0.25 * u_glowAlpha;
        c = glow + c * (1. - glow.a);
    }`;

const SURFACE_FRAGMENT = `${SURFACE_COMMON}
uniform sampler2D u_glow;
uniform vec2 u_glowScale;
uniform vec2 u_glowTexel; // one glow pixel
uniform float u_glowAlpha; // 0: nothing glows

void main() {
    vec2 uv = v_uv;
    vec4 f; vec4 dx; vec4 dy;
    fieldAt(u_field, uv, f, dx, dy);
${fetchPictures(picturesOf(GL_ORDER))}
    vec4 c = vec4(0.);
${GL_ORDER.map(i => (i === GLOW_FIRST ? `${GLOW_UNDER}\n` : '') + layerLine(i)).join('\n')}
    gl_FragColor = c;
}`;

let canvas = null; // the scene's
let gl = null;
let built = -1; // the scene context's generation r was made in
let failed = -1; // ...and the one setting up failed in (it isn't tried again in that one)
let r = null; // programs, buffers and pictures, while ready
let verts = new Float32Array(FLOATS_PER_DROP * 512);
const onePixel = new Uint8Array(4);
const startOf = new Int32Array(PICTURES + 1); // (renderLiquidsGl: where each field picture's drops start)
const has = [true, false, false]; // (renderLiquidsGl: which field pictures have drops this frame)

function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
    return shader;
}

function program(vertex, fragment, uniforms) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(p, 0, 'a_pos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
    const at = { program: p };
    uniforms.forEach(name => { at[name] = gl.getUniformLocation(p, name); });
    return at;
}

// A picture to draw into and read from as a texture
function target() {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, frame, w: 0, h: 0 };
}

// The murk grid: one byte a cell, read as a texture (a cell's middle is its value, blended between)
function murkTarget() {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, MURK_W, MURK_H, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array(MURK_W * MURK_H));
    return { texture };
}

function sizeTarget(t, w, h) {
    if (t.w === w && t.h === h) return;
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    t.w = w;
    t.h = h;
}

// The looks as the shaders take them: colours 0..1, a row per layer
function looksTo(p) {
    const colours = key => new Float32Array(GL_LAYERS.flatMap(kind => {
        const c = LOOKS[kind][key];
        return [c[0] / 255, c[1] / 255, c[2] / 255, c[3]];
    }));
    gl.useProgram(p.program);
    gl.uniform4fv(p['u_rim[0]'], colours('rim'));
    gl.uniform4fv(p['u_body[0]'], colours('body'));
    gl.uniform4fv(p['u_core[0]'], colours('core'));
    gl.uniform3fv(p['u_shading[0]'], new Float32Array(GL_LAYERS.flatMap(kind => {
        const look = LOOKS[kind];
        return [look.diffuse, look.spec, look.shine];
    })));
    for (let k = 0; k < PICTURES; k++) gl.uniform1i(p[`u_field${SUFFIX[k]}`], UNIT[k]);
    const murky = LOOKS.acid.murky;
    const colour = c => new Float32Array([c[0] / 255, c[1] / 255, c[2] / 255, c[3]]);
    gl.uniform4fv(p.u_murkRim, colour(murky.rim));
    gl.uniform4fv(p.u_murkBody, colour(murky.body));
    gl.uniform4fv(p.u_murkCore, colour(murky.core));
    gl.uniform1i(p.u_murk, MURK_UNIT);
}

function setUp() {
    const shared = ['u_field', 'u_field2', 'u_field3', 'u_second', 'u_third', 'u_texel', 'u_slope', 'u_rim[0]', 'u_body[0]', 'u_core[0]',
        'u_shading[0]', 'u_glowScale', 'u_murk', 'u_murkOn', 'u_murkRim', 'u_murkBody', 'u_murkCore'];
    r = {
        field: program(FIELD_VERTEX, FIELD_FRAGMENT, ['u_world', 'u_base']),
        glow: GLOW_LAYERS.length > 0 ? program(SCREEN_VERTEX, GLOW_FRAGMENT, shared) : null,
        surface: program(SCREEN_VERTEX, SURFACE_FRAGMENT, [...shared, 'u_glow', 'u_glowTexel', 'u_glowAlpha']),
        drops: gl.createBuffer(),
        screen: gl.createBuffer(),
        fieldPictures: Array.from({ length: PICTURES }, target),
        glowPicture: target(),
        murkPicture: murkTarget(),
        maxSide: Math.min(MAX_SIDE, gl.getParameter(gl.MAX_TEXTURE_SIZE))
    };
    r.field.a_corner = gl.getAttribLocation(r.field.program, 'a_corner');
    r.field.a_layer = gl.getAttribLocation(r.field.program, 'a_layer');
    // One triangle that covers the whole picture
    gl.bindBuffer(gl.ARRAY_BUFFER, r.screen);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    if (r.glow) looksTo(r.glow);
    looksTo(r.surface);
    gl.uniform1i(r.surface.u_glow, 1);
    if (gl.isContextLost()) throw new Error('context lost');
}

function ready() {
    const scene = sceneGl();
    if (!scene) return false;
    if (built !== scene.generation) {
        if (failed === scene.generation) return false;
        gl = scene.gl;
        canvas = scene.canvas;
        try {
            setUp();
            built = scene.generation;
        } catch (e) {
            console.warn('Liquids are drawn on the canvas instead of with WebGL:', e.message);
            failed = scene.generation;
            r = null;
            return false;
        }
    }
    return true;
}

function drawScreen() {
    gl.bindBuffer(gl.ARRAY_BUFFER, r.screen);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// Draws these liquids (a map of kind to droplets; only the GL_LAYERS kinds) into a picture of the world; murk: the
// grid liquid-looks.js murkField made for the acid (null: none is murky).
// Returns where they are in it: { canvas, x, y, w, h } in the picture's pixels (w or h 0: nothing in view)
// and cellX, cellY, world units per pixel. Returns null where WebGL can't be used (now, or at all).
export function renderLiquidsGl(byKind, murk = null) {
    if (!ready()) return null;
    const density = Math.min(view.dpr, MAX_SCREEN_DENSITY) * view.scale;
    let w = Math.ceil(WORLD.w * density);
    let h = Math.ceil(WORLD.h * density);
    if (Math.max(w, h) > r.maxSide) {
        const k = r.maxSide / Math.max(w, h);
        w = Math.floor(w * k);
        h = Math.floor(h * k);
    }
    if (w < GLOW_SHRINK || h < GLOW_SHRINK) return null;
    const cellX = WORLD.w / w;
    const cellY = WORLD.h / h;

    // The droplets as squares, and the box they all fit in
    let count = 0;
    const firstOf = startOf; // where each field picture's drops start (and, at PICTURES, where the last ends)
    let glows = false;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    GL_LAYERS.forEach((kind, layer) => {
        if (layer % PER_PICTURE === 0) firstOf[layer / PER_PICTURE] = count;
        const list = byKind.get(kind);
        if (!list || list.length === 0) return;
        if (LOOKS[kind].glow) glows = true;
        const blob = LOOKS[kind].blob;
        const fades = LOOKS[kind].fades;
        if ((count + list.length) * FLOATS_PER_DROP > verts.length) {
            const grown = new Float32Array(Math.max(verts.length * 2, (count + list.length) * FLOATS_PER_DROP));
            grown.set(verts.subarray(0, count * FLOATS_PER_DROP));
            verts = grown;
        }
        for (const b of list) {
            const x = b.position.x;
            const y = b.position.y;
            const rad = b.circleRadius * blob * (fades ? b.customMeta.fade ?? 1 : 1);
            if (x - rad < minX) minX = x - rad;
            if (y - rad < minY) minY = y - rad;
            if (x + rad > maxX) maxX = x + rad;
            if (y + rad > maxY) maxY = y + rad;
            let o = count++ * FLOATS_PER_DROP;
            for (const [cx, cy] of CORNERS) {
                verts[o++] = x + cx * rad;
                verts[o++] = y + cy * rad;
                verts[o++] = cx;
                verts[o++] = cy;
                verts[o++] = layer;
            }
        }
    });
    firstOf[PICTURES] = count;
    // In pixels, with room for the glow to spread
    const room = glows ? GLOW_SHRINK * 2 : 1;
    const x0 = Math.max(0, Math.floor(minX / cellX) - room);
    const y0 = Math.max(0, Math.floor(minY / cellY) - room);
    const x1 = Math.min(w, Math.ceil(maxX / cellX) + room);
    const y1 = Math.min(h, Math.ceil(maxY / cellY) + room);
    const out = { canvas, x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0), cellX, cellY };
    if (count === 0 || out.w === 0 || out.h === 0) {
        out.w = out.h = 0;
        return out;
    }

    const H = fitScene(w, h); // (the picture is the canvas's top left w x h)
    const gw = Math.ceil(w / GLOW_SHRINK);
    const gh = Math.ceil(h / GLOW_SHRINK);
    gl.activeTexture(gl.TEXTURE0);
    sizeTarget(r.glowPicture, gw, gh);
    if (murk) {
        gl.activeTexture(gl.TEXTURE0 + MURK_UNIT);
        gl.bindTexture(gl.TEXTURE_2D, r.murkPicture.texture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MURK_W, MURK_H, gl.LUMINANCE, gl.UNSIGNED_BYTE, murk);
        gl.activeTexture(gl.TEXTURE0);
    }

    // 1. The field: four layers to a picture; the first picture always, the others only when they have drops
    for (let p = 0; p < PICTURES; p++) has[p] = p === 0 || firstOf[p + 1] > firstOf[p];
    for (let p = 0; p < PICTURES; p++) if (has[p]) sizeTarget(r.fieldPictures[p], w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(r.field.program);
    gl.uniform2f(r.field.u_world, WORLD.w, WORLD.h);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.drops);
    gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, count * FLOATS_PER_DROP), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(r.field.a_corner);
    gl.enableVertexAttribArray(r.field.a_layer);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(r.field.a_corner, 2, gl.FLOAT, false, 20, 8);
    gl.vertexAttribPointer(r.field.a_layer, 1, gl.FLOAT, false, 20, 16);
    gl.viewport(0, 0, w, h);
    for (let p = 0; p < PICTURES; p++) {
        if (!has[p]) continue;
        gl.bindFramebuffer(gl.FRAMEBUFFER, r.fieldPictures[p].frame);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(r.field.u_base, p * PER_PICTURE);
        if (firstOf[p + 1] > firstOf[p]) gl.drawArrays(gl.TRIANGLES, firstOf[p] * 6, (firstOf[p + 1] - firstOf[p]) * 6);
    }
    gl.disableVertexAttribArray(r.field.a_corner);
    gl.disableVertexAttribArray(r.field.a_layer);
    gl.disable(gl.BLEND);

    for (let p = PICTURES - 1; p >= 0; p--) {
        if (!has[p]) continue;
        gl.activeTexture(gl.TEXTURE0 + UNIT[p]);
        gl.bindTexture(gl.TEXTURE_2D, r.fieldPictures[p].texture);
    }
    gl.activeTexture(gl.TEXTURE0);
    const shared = p => {
        gl.useProgram(p.program);
        gl.uniform1f(p.u_second, has[1] ? 1 : 0);
        gl.uniform1f(p.u_third, has[2] ? 1 : 0);
        gl.uniform1f(p.u_murkOn, murk ? 1 : 0);
        gl.uniform2f(p.u_texel, 1 / w, 1 / h);
        gl.uniform2f(p.u_slope, HEIGHT / (2 * cellX), HEIGHT / (2 * cellY));
        gl.uniform2f(p.u_glowScale, (gw * GLOW_SHRINK) / w, (gh * GLOW_SHRINK) / h);
    };

    // 2. The glow, only around the liquid (the picture's y runs up)
    if (glows) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, r.glowPicture.frame);
        gl.viewport(0, 0, gw, gh);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.SCISSOR_TEST);
        const gx0 = Math.floor(x0 / GLOW_SHRINK);
        const gy0 = Math.floor((h - y1) / GLOW_SHRINK);
        gl.scissor(gx0, gy0, Math.ceil(x1 / GLOW_SHRINK) - gx0, Math.ceil((h - y0) / GLOW_SHRINK) - gy0);
        shared(r.glow);
        drawScreen();
        gl.disable(gl.SCISSOR_TEST);
    }

    // 3. The surface
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, H - h, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, H - y1, out.w, out.h);
    shared(r.surface);
    gl.uniform2f(r.surface.u_glowTexel, 1 / gw, 1 / gh);
    gl.uniform1f(r.surface.u_glowAlpha, glows ? GLOW_ALPHA : 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, r.glowPicture.texture);
    drawScreen();
    // Where the picture ends at its bottom or right edge and the canvas goes on, its edge again one pixel past it,
    // as if the canvas ended there: copying the picture onto the game's canvas blends in the pixels just past it
    // (the same picture drawn one pixel lower or further right, so each pixel there is its neighbour to the bit)
    const below = y1 === h && H > h;
    const right = x1 === w && canvas.width > w;
    if (below) {
        gl.viewport(0, H - h - 1, w, h);
        gl.scissor(x0, H - h - 1, out.w, 1);
        drawScreen();
    }
    if (right) {
        gl.viewport(1, H - h, w, h);
        gl.scissor(w, H - y1, 1, out.h);
        drawScreen();
    }
    if (below && right) {
        gl.viewport(1, H - h - 1, w, h);
        gl.scissor(w, H - h - 1, 1, 1);
        drawScreen();
    }
    gl.disable(gl.SCISSOR_TEST);
    return out;
}

// Sets WebGL up ahead of the first drop: building the shaders takes long enough to show as a hitch
export function warmUpLiquidsGl() {
    ready();
}

// For timing (dev/bench.js): wait until the graphics card has finished what renderLiquidsGl asked for
export function finishLiquidsGl() {
    if (r && sceneGl()) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePixel);
}

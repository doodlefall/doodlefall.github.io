// The drawing's test bench (docs/material-framework.md, stage 3). The game doesn't load this module: import it
// from the console in a started page,
//     const dl = await import('/js/dev/drawlab.js');
//     await dl.time('inferno');            // ms a frame in one of the four Benchmarks scenes (or a fire lab scene)
//     await dl.profile('inferno');         // ...and where the frame's time goes, by file and by function
//     await dl.times();                    // all four, in turns
// Frames are drawn by calling the game's own renderLoop (holelab's frame(): requestAnimationFrame doesn't fire in
// the app's Browser pane), with the world paused, so only drawing is timed. `flush` also makes the graphics card
// finish the frame: the game's canvas is copied into a 1x1 picture and that pixel read (never getImageData on the
// game's own canvas: Chrome would draw it without the card from then on).
import { canvas, ctx } from '../core/canvas.js';
import { Composite, world, worldAdd } from '../core/engine.js';
import { settings } from '../core/settings.js';
import { state } from '../core/state.js';
import { useWorldTransform } from '../core/view.js';
import { physicsStep } from '../loop.js';
import { seedPhysicsRandom } from '../physics/random.js';
import { drawPhysicsBodies } from '../render/bodies.js';
import { drawFires, startFlamesOver } from '../render/fire.js';
import { startCellsOver } from '../render/cells.js';
import { startBurnLookOver } from '../render/burn-look.js';
import { drawGas } from '../render/gas.js';
import { finishLiquidsGl } from '../render/liquids-gl.js';
import { drawLiquids } from '../render/liquids.js';
import { drawSparks } from '../render/sparks.js';
import { clearCanvas } from '../scene/editing.js';
import { setGravityState } from '../scene/simulation.js';
import { buildStressPreset } from '../scene/stress-presets.js';
import * as fire from './firelab.js';
import { frame, gameStarted, reset } from './holelab.js';

export const PRESETS = ['avalanche', 'flood', 'ropes', 'inferno'];
const SEED = 7;
const r3 = x => Math.round(x * 1000) / 1000;
const pause = () => new Promise(done => setTimeout(done, 0));

function seeded(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

let probe = null;
// Makes the graphics card finish what has been drawn on the game's canvas
export function flush() {
    if (!probe) {
        probe = document.createElement('canvas');
        probe.width = probe.height = 1;
        probe.ctx = probe.getContext('2d', { willReadFrequently: true });
    }
    probe.ctx.drawImage(canvas, 0, 0, 1, 1);
    probe.ctx.getImageData(0, 0, 1, 1);
}

// Builds a Benchmarks scene (or a fire lab scene) and steps it `steps` steps; returns a stepper
export async function build(name, steps = 600) {
    gameStarted();
    const was = Math.random;
    Math.random = seeded(SEED);
    try {
        if (PRESETS.includes(name)) {
            // The physics' own random numbers, as the fire lab's: else they are Math.random's, which sound takes from
            // as well (a Tone.js noise starts at a random place), as often as the wall clock lets a sound play
            // (finding N1, docs/material-framework.md, stage 4)
            seedPhysicsRandom(SEED);
            reset(); // (the step counter and body ids from 0, as the labs start a scene: rules staggered by the step count)
            clearCanvas(true);
            worldAdd(buildStressPreset(name).list);
            setGravityState(true, true);
            for (let i = 0; i < steps; i++) {
                physicsStep();
                if (i % 120 === 119) await pause();
            }
        } else {
            await fire.scenes();
            await fire.build(name);
            fire.step(steps);
        }
    } finally {
        Math.random = was;
        seedPhysicsRandom(null);
    }
    return Composite.allBodies(world).length;
}

// ms a frame over `frames` frames drawn of the world as it stands (after `warm` frames not counted)
export function timeFrames(frames = 60, { warm = 10, finish = true } = {}) {
    for (let i = 0; i < warm; i++) frame();
    if (finish) flush();
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
        frame();
        if (finish) flush();
    }
    return r3((performance.now() - t0) / frames);
}

// One scene: built, stepped, then frames timed with and without the card finishing each
export async function time(name, { steps = 600, frames = 60 } = {}) {
    const bodies = await build(name, steps);
    const script = timeFrames(frames, { finish: false });
    const finished = timeFrames(frames, { finish: true });
    return { scene: name, bodies, canvas: `${canvas.width}x${canvas.height}`, script, finished };
}

// The four Benchmarks scenes, each `rounds` times in turns
export async function times(names = PRESETS, { rounds = 2, ...opts } = {}) {
    const rows = [];
    for (let r = 0; r < rounds; r++) for (const n of names) rows.push(await time(n, opts));
    return rows;
}

// Where a frame's time goes, from the browser's sampling profiler (it needs dev/serve.py): ms a frame by file
// (the function running) and by function (anywhere on the stack)
export async function profile(name, { steps = 600, frames = 120, finish = true } = {}) {
    await build(name, steps);
    for (let i = 0; i < 10; i++) frame();
    if (typeof Profiler !== 'function') throw new Error('No Profiler here: serve the page with dev/serve.py');
    const profiler = new Profiler({ sampleInterval: 1, maxBufferSize: 1e6 });
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
        frame();
        if (finish) flush();
        if (i % 30 === 29) await pause();
    }
    const total = performance.now() - t0;
    const trace = await profiler.stop();
    return { scene: name, msFrame: r3(total / frames), ...attribute(trace, frames) };
}

const fileOf = url => (url || '(native)').replace(/^https?:\/\/[^/]+\//, '').replace(/\?.*$/, '');

function attribute(trace, frames) {
    const files = {};
    const fns = {};
    const self = {};
    const samples = trace.samples;
    if (samples.length < 2) return { files, fns, self };
    const ms = (samples[samples.length - 1].timestamp - samples[0].timestamp) / (samples.length - 1);
    const key = f => `${f.name || '(anon)'} ${fileOf(trace.resources[f.resourceId])}:${f.line ?? ''}`;
    for (const s of samples) {
        let id = s.stackId;
        if (id === undefined) {
            files['(idle or native)'] = (files['(idle or native)'] || 0) + ms;
            continue;
        }
        const top = trace.frames[trace.stacks[id].frameId];
        const file = fileOf(trace.resources[top.resourceId]);
        files[file] = (files[file] || 0) + ms;
        self[key(top)] = (self[key(top)] || 0) + ms;
        const seen = new Set();
        while (id !== undefined) {
            const k = key(trace.frames[trace.stacks[id].frameId]);
            if (!seen.has(k)) {
                seen.add(k);
                fns[k] = (fns[k] || 0) + ms;
            }
            id = trace.stacks[id].parentId;
        }
    }
    const top = (o, n) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, r3(v / frames)]));
    return { files: top(files, 25), fns: top(fns, 50), self: top(self, 30) };
}

// ms of a part of the frame, drawn alone in world units, the card finishing it, less what finishing an empty
// picture costs
function timePart(fn, reps) {
    ctx.save();
    useWorldTransform(ctx);
    flush();
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) {
        fn();
        flush();
    }
    const ms = (performance.now() - t0) / reps;
    ctx.restore();
    return ms;
}

// One scene's frame split into its parts (ms, the card finishing each): the whole frame, all the bodies
// (drawPhysicsBodies), and of them the liquids, gas, flames and sparks; the rest of the bodies' share is the solids,
// strokes and drops drawn one by one. At high and low graphics.
export async function parts(name, { steps = 600, reps = 30 } = {}) {
    await build(name, steps);
    const was = settings.graphics.quality;
    const out = { scene: name };
    try {
        for (const q of ['high', 'low']) {
            settings.graphics.quality = q;
            for (let i = 0; i < 5; i++) frame();
            const base = timePart(() => {}, reps);
            const t = fn => r3(Math.max(0, timePart(fn, reps) - base));
            const drops = Composite.allBodies(world).filter(b => b.customMeta && b.customMeta.isFluid && b.circleRadius);
            const row = {
                frame: r3(timeFrames(reps, { warm: 3 }) - base),
                bodies: t(drawPhysicsBodies),
                liquids: q === 'high' && drops.length ? t(() => { drawLiquids(drops); finishLiquidsGl(); }) : 0,
                gas: t(drawGas),
                flames: t(drawFires),
                sparks: t(drawSparks)
            };
            row.solids = r3(row.bodies - row.liquids - row.gas - row.flames - row.sparks);
            out[q] = row;
        }
    } finally {
        settings.graphics.quality = was;
    }
    return out;
}

// A hash of a picture's pixels (FNV-1a over the bytes, as 8 hex digits)
export function hashOf(data) {
    let h = 0x811c9dc5;
    const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >> 2);
    for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i], 16777619);
    return (h >>> 0).toString(16).padStart(8, '0');
}

// piclab pictures of fire lab scenes, each taken twice in a row and the second kept, hashed: { scene: hash }.
// For comparing the same drawing before and after a change (each set in a freshly loaded page)
export async function hashes(names, seconds = 8, options = {}) {
    const pic = await import('./piclab.js');
    const out = {};
    for (const n of names) {
        await pic.picture(n, seconds, options);
        const p = await pic.picture(n, seconds, options);
        out[n] = `${p.width}x${p.height}:${hashOf(p.data)}`;
    }
    return out;
}

// The scenes Part A's pictures are taken of: liquids of every look, a hole's lens, gas, fire
export const LIQUID_SCENES = ['oil-slick', 'oil-water', 'acid', 'sand-lava', 'glass-lava', 'molten-water', 'hole', 'gas-rain',
    'pile-lava', 'campfire', 'tar-wood', 'powder-heap', 'etch-tub'];

// A Benchmarks scene's picture, as piclab takes a fire lab scene's: the clock and random numbers pinned, 60 frames
// drawn after the last steps, the canvas copied (piclab.grab). The steps and the frames each take their random numbers
// from a stream of their own, so the world drawn is the same however many the drawing takes (etch marks, sparks, and
// on the canvas more than with WebGL)
export async function presetPicture(name, steps = 600, { setup = null, undo = null } = {}) {
    const pic = await import('./piclab.js');
    let clock = 0;
    const was = Math.random;
    performance.now = () => clock;
    try {
        if (setup) setup();
        startFlamesOver(); // (as piclab does: drawing state carried from frame to frame starts over)
        startCellsOver();
        startBurnLookOver();
        await build(name, steps - 60);
        const stepping = seeded(SEED + 1);
        const drawing = seeded(SEED + 2);
        for (let i = 1; i <= 60; i++) {
            Math.random = stepping;
            physicsStep();
            Math.random = drawing;
            clock = i * (1000 / 60);
            frame();
        }
        return { scene: name, ...pic.grab() };
    } finally {
        delete performance.now;
        Math.random = was;
        if (undo) undo();
    }
}

// The same scene with the bodies drawn on the canvas and with WebGL (the rest of the scene as it is; whole: the scene
// renderer forced to the canvas instead, liquids and all), one straight after the other (a throwaway first), compared
// at a few tolerances, with noise: how much two canvas takes differ by more than 32 (fire scenes carry drawing state
// from take to take); saveAs: write the picture of where they differ by more than 32 to dev/lab/<saveAs>.png. fewest:
// the fewest bodies WebGL draws a run with (1: a scene of a few bodies is drawn with it too, as the game wouldn't)
export async function pair(name, seconds = 10, { saveAs = null, whole = false, fewest = 8 } = {}) {
    const pic = await import('./piclab.js');
    const { setSceneRenderer } = await import('../render/scene-gl.js');
    const { setGlBodies } = await import('../render/bodies-gl.js');
    const set = mode => (whole ? setSceneRenderer(mode) : setGlBodies(mode === 'auto', { fewest }));
    const take = mode => {
        const opts = { setup: () => set(mode), undo: () => (whole ? setSceneRenderer('auto') : setGlBodies(true)) };
        return PRESETS.includes(name) ? presetPicture(name, Math.round(seconds * 60), opts) : pic.picture(name, seconds, opts);
    };
    await take('auto'); // (throwaways of both: some drawing is different the first time it is done in a page)
    await take('canvas');
    const a = await take('canvas');
    const b = await take('auto');
    // A second canvas take: what the scene's own drawing varies by from take to take (fire scenes carry drawing state
    // from one take to the next, so two canvas takes can differ too). The WebGL take is compared with the nearer one.
    const a2 = await take('canvas');
    const out = { scene: name, noise: `${(pic.compare(a, a2, { tolerance: 32 }).share * 100).toFixed(3)}%` };
    const near = pic.compare(a2, b, { tolerance: 32 }).share < pic.compare(a, b, { tolerance: 32 }).share ? a2 : a;
    for (const t of [0, 16, 32, 64]) {
        const c = pic.compare(near, b, { tolerance: t });
        out[`t${t}`] = `${(c.share * 100).toFixed(3)}%`;
        if (t === 0) {
            out.largest = c.largest;
            out.mean = Math.round(c.mean * 1000) / 1000;
        }
    }
    if (saveAs) await pic.saveDiff(near, b, saveAs, { tolerance: 32 });
    return out;
}

// One built world drawn on the canvas and with WebGL in turn, never stepped, at a pinned clock (frames drawn each time,
// as pictures are painted 48 a frame): what pair measures, for a Benchmarks scene, which doesn't build the same world
// twice. noise: two canvas takes of it (the flames move on from frame to frame). fewest: as for pair
export async function stillPair(name, steps = 600, { frames = 30, saveAs = null, fewest = 8 } = {}) {
    const pic = await import('./piclab.js');
    const { setGlBodies } = await import('../render/bodies-gl.js');
    await build(name, steps);
    const clock = 1234;
    performance.now = () => clock;
    const was = Math.random;
    Math.random = seeded(SEED + 2);
    const take = on => {
        setGlBodies(on, { fewest });
        for (let i = 0; i < frames; i++) frame();
        return pic.grab();
    };
    try {
        take(true);
        const a = take(false);
        const b = take(true);
        const a2 = take(false);
        const out = { scene: name, noise: `${(pic.compare(a, a2, { tolerance: 32 }).share * 100).toFixed(3)}%` };
        const near = pic.compare(a2, b, { tolerance: 32 }).share < pic.compare(a, b, { tolerance: 32 }).share ? a2 : a;
        for (const t of [0, 16, 32, 64]) {
            const c = pic.compare(near, b, { tolerance: t });
            out[`t${t}`] = `${(c.share * 100).toFixed(3)}%`;
            if (t === 0) out.largest = c.largest;
        }
        if (saveAs) await pic.saveDiff(near, b, saveAs, { tolerance: 32 });
        return out;
    } finally {
        delete performance.now;
        Math.random = was;
        setGlBodies(true);
    }
}

// Every changing look the graphics card lays over kept pictures (render/materials.js changingLook), against the
// canvas: pile-lava's still heap (no cells) with its bodies given, in turn, hot metal (dark, glow and halo), wet,
// a lit fuse (on and off), fire (char and glowing cracks), heat, char once out, and nothing. Only drawn, never
// stepped, at a pinned clock; the world is left changed (build a scene after). saveAs: the picture of where they
// differ by more than 32, in dev/lab/<saveAs>.png
export async function looks({ saveAs = null, low = false, keep = false } = {}) {
    const pic = await import('./piclab.js');
    const { setGlBodies } = await import('../render/bodies-gl.js');
    await build('pile-lava');
    let n = 0;
    for (const b of Composite.allBodies(world)) {
        const meta = b.customMeta;
        if (!meta || !meta.material || b._grid) continue;
        const i = n++;
        switch (i % 8) {
            case 0: meta.material = 'metal'; meta.heat = 0.4 + (i % 10) * 0.1; break;
            case 1: meta.wet = 0.2 + (i % 5) * 0.2; break;
            case 2: meta.material = 'tnt'; meta.fuse = i % 16 < 8 ? 12 : 6; break;
            case 3: if (meta.material !== 'coal') { meta.burning = true; meta.burnTotal = 100; meta.burnLeft = 20 + (i % 7) * 10; meta.heat = 1; } break;
            case 4: meta.heat = 0.35 + (i % 6) * 0.15; break;
            case 5: meta.burnTotal = 100; meta.burnLeft = 30 + (i % 5) * 10; break;
            case 6: meta.wet = 0.6; meta.heat = 0.5; break;
        }
    }
    const was = settings.graphics.quality;
    settings.graphics.quality = low ? 'low' : 'high';
    const clock = 1234;
    performance.now = () => clock;
    const take = on => {
        setGlBodies(on);
        for (let i = 0; i < 30; i++) frame(); // (pictures are painted 48 a frame)
        return pic.grab();
    };
    try {
        take(true);
        const a = take(false);
        const c = take(true);
        const out = { bodies: n, kept: (await import('../render/bodies-gl.js')).bodiesGlStats.kept };
        for (const t of [0, 16, 32, 64]) {
            const r = pic.compare(a, c, { tolerance: t });
            out[`t${t}`] = `${(r.share * 100).toFixed(3)}%`;
            if (t === 0) {
                out.largest = r.largest;
                out.mean = Math.round(r.mean * 1000) / 1000;
            }
        }
        if (saveAs) await pic.saveDiff(a, c, saveAs, { tolerance: 32 });
        if (keep) Object.assign(out, { canvasPicture: a, glPicture: c });
        return out;
    } finally {
        delete performance.now;
        setGlBodies(true);
        settings.graphics.quality = was;
    }
}

// The five checks every part of stage 3 ends with ([] each is right), and how long each took (s). Run in a freshly
// loaded, started page.
export async function checks() {
    const bad = performance.getEntriesByType('resource').filter(e => e.responseStatus && e.responseStatus !== 200).map(e => e.name);
    const out = { failedModules: bad };
    const run = async (name, fn) => {
        const t0 = performance.now();
        try {
            out[name] = await fn();
        } catch (e) {
            out[name] = `threw: ${e.message}`;
        }
        out[`${name}S`] = Math.round((performance.now() - t0) / 1000);
    };
    const hole = await import('./holelab.js');
    await run('holes', () => hole.check());
    await run('levels', () => hole.checkLevels());
    await run('fire', async () => (await import('./firelab.js')).check());
    await run('solutions', async () => (await import('./levelai/solution.js')).checkSolutions());
    await run('matter', async () => (await import('./mattercheck.js')).check());
    return out;
}

// The world paused and the menu demo left alone: what frame() expects
export function done() {
    state.menuPaused = false;
}

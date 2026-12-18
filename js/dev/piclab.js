// Pictures of a lab scene, compared pixel by pixel (docs/material-framework.md, stage 0): the guard for the WebGL
// drawing of bodies, which has to look as the canvas drawing does. The game doesn't load this module: import it
// from the console of a started page served by dev/serve.py,
//     const pic = await import('/js/dev/piclab.js');
//     const a = await pic.picture('campfire', 8);              // the scene at 8 s, as the canvas shows it
//     const b = await pic.picture('campfire', 8, { setup: () => useTheOtherRenderer() });
//     pic.compare(a, b, { tolerance: 8 });                     // { share, largest, mean, differing, pixels, box, worldBox }
//     await pic.saveDiff(a, b, 'campfire-diff', { tolerance: 8 });   // dev/lab/campfire-diff.png: where they differ, in red
//     await pic.save(a, 'campfire-a');                         // dev/lab/campfire-a.png
//     await pic.selfTest();                                    // the proof: a scene against itself, and against a changed one
//     await pic.repeats();                                     // every scene twice in a row (again: [] is right) and after another
// What a frame depends on is pinned: the scene is the fire lab's (seeded, body ids started over), Math.random is
// seeded, the clock the drawing reads (performance.now) stands at 0 and moves a sixtieth of a second a frame, and
// the frames before the one kept are drawn too, one after each of the last `frames` steps, as in play. Drawing
// code keeps things from frame to frame and from scene to scene; three of them are started over for each picture
// by functions that are in the game's files for this lab alone (startFlamesOver in render/fire.js: heat, sparks,
// flicker, its own random numbers; startCellsOver in render/cells.js and startBurnLookOver in
// render/burn-look.js: scratch pictures that only grow). So a scene drawn twice in a row is the same picture to
// the last bit. Drawn after a different scene it often is not (repeats() lists which): TAKE THE TWO PICTURES OF
// A COMPARISON ONE STRAIGHT AFTER THE OTHER, the same scene. The canvas's size is not pinned either: the game
// makes it less sharp on a slow machine (render/resolution.js), and compare() refuses pictures of two sizes.
// The game's canvas is copied to another canvas with drawImage and only the copy is read: getImageData on the
// game's own canvas makes Chrome draw it without the graphics card from then on (CLAUDE.md, "Testing").
// compare() counts a pixel as different when any of its four channels differs by more than `tolerance` (0 to 255;
// 0: any difference at all). share: differing / pixels; largest: the biggest difference of a channel anywhere;
// mean: the mean over all pixels of each pixel's biggest channel difference; box: the canvas pixels the differing
// ones lie in, worldBox: the same in world units.
import { canvas } from '../core/canvas.js';
import { worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { view } from '../core/view.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { startBurnLookOver } from '../render/burn-look.js';
import { startCellsOver } from '../render/cells.js';
import { startFlamesOver } from '../render/fire.js';
import { menuDemoRunning, startMenuDemo, stopMenuDemo } from '../scene/demo.js';
import * as fire from './firelab.js';
import { gameStarted } from './holelab.js';

const SEED = 20240229;
const FRAME_MS = 1000 / 60;

function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// The game's canvas as it is now, copied: { width, height, data (RGBA bytes), canvas (the copy) }
export function grab() {
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const c = copy.getContext('2d', { willReadFrequently: true });
    c.drawImage(canvas, 0, 0);
    return { width: copy.width, height: copy.height, data: c.getImageData(0, 0, copy.width, copy.height).data, canvas: copy };
}

// The fire lab scene `scene` at `seconds`, drawn. Options:
// - frames: how many frames are drawn, one after each of the last steps (60; at least 1)
// - setup(): runs before the scene is built (choose a renderer, a graphics setting); undo(): runs afterwards
// - change(): runs after the last step, before the last frame (to make a picture that should differ)
// Returns { scene, seconds, width, height, data, canvas, view: { dpr, scale, ox, oy }, fingerprint }; the
// fingerprint is the fire lab's, of the world the picture shows: two pictures of one world have the same.
export async function picture(scene, seconds = 8, { frames = 60, setup = null, undo = null, change = null } = {}) {
    gameStarted();
    await fire.scenes();
    const was = { random: Math.random, paused: state.menuPaused, demo: menuDemoRunning() };
    if (was.demo) stopMenuDemo();
    let clock = 0;
    performance.now = () => clock;
    try {
        if (setup) setup();
        const steps = Math.round(seconds * 60);
        const drawn = Math.max(1, Math.min(frames, steps));
        Math.random = seeded(SEED);
        startFlamesOver();
        startCellsOver();
        startBurnLookOver();
        await fire.build(scene);
        fire.step(steps - drawn);
        for (let i = 1; i <= drawn; i++) {
            fire.step(1);
            if (i === drawn && change) change();
            clock = i * FRAME_MS;
            fire.frame();
        }
        const fingerprint = fire.fingerprint();
        return { scene, seconds, ...grab(), view: { ...view }, fingerprint };
    } finally {
        delete performance.now; // back to the real clock
        Math.random = was.random;
        fire.done();
        if (undo) undo();
        state.menuPaused = was.paused;
        if (was.demo) startMenuDemo();
    }
}

// Two pictures compared (see the top of the file)
export function compare(a, b, { tolerance = 0 } = {}) {
    if (a.width !== b.width || a.height !== b.height) {
        throw new Error(`The pictures are not the same size: ${a.width} x ${a.height} and ${b.width} x ${b.height} (the canvas changed sharpness or the pane its size)`);
    }
    const da = a.data, db = b.data;
    const pixels = a.width * a.height;
    let differing = 0, largest = 0, sum = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let p = 0, o = 0; p < pixels; p++, o += 4) {
        let d = Math.abs(da[o] - db[o]);
        const g = Math.abs(da[o + 1] - db[o + 1]);
        const bl = Math.abs(da[o + 2] - db[o + 2]);
        const al = Math.abs(da[o + 3] - db[o + 3]);
        if (g > d) d = g;
        if (bl > d) d = bl;
        if (al > d) d = al;
        if (d === 0) continue;
        sum += d;
        if (d > largest) largest = d;
        if (d <= tolerance) continue;
        differing++;
        const x = p % a.width, y = (p - x) / a.width;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
    }
    const box = differing > 0 ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null;
    const v = a.view;
    const k = v ? v.dpr * v.scale : 1;
    const r1 = n => Math.round(n * 10) / 10;
    const worldBox = box && v ? { x: r1(box.x / k - v.ox / v.scale), y: r1(box.y / k - v.oy / v.scale), w: r1(box.w / k), h: r1(box.h / k) } : null;
    return { pixels, differing, share: differing / pixels, largest, mean: sum / pixels, tolerance, box, worldBox };
}

async function post(name, from) {
    const blob = await new Promise(done => from.toBlob(done, 'image/png'));
    await fetch(`/__out/${name}.png`, { method: 'POST', body: blob });
    return `dev/lab/${name}.png (${from.width} x ${from.height})`;
}

// A picture, written to dev/lab/<name>.png
export async function save(pic, name) {
    return post(name, pic.canvas);
}

// Where two pictures differ: a dimmed, written to dev/lab/<name>.png with every differing pixel in red
export async function saveDiff(a, b, name, { tolerance = 0 } = {}) {
    const r = compare(a, b, { tolerance });
    const out = document.createElement('canvas');
    out.width = a.width;
    out.height = a.height;
    const c = out.getContext('2d', { willReadFrequently: true });
    const img = c.createImageData(a.width, a.height);
    const da = a.data, db = b.data, d = img.data;
    for (let o = 0; o < da.length; o += 4) {
        const diff = Math.max(Math.abs(da[o] - db[o]), Math.abs(da[o + 1] - db[o + 1]), Math.abs(da[o + 2] - db[o + 2]), Math.abs(da[o + 3] - db[o + 3]));
        if (diff > tolerance) {
            d[o] = 255;
            d[o + 1] = 0;
            d[o + 2] = 0;
        } else {
            d[o] = da[o] * 0.35;
            d[o + 1] = da[o + 1] * 0.35;
            d[o + 2] = da[o + 2] * 0.35;
        }
        d[o + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    return { ...r, file: await post(name, out) };
}

function hashOf(data) {
    let h = 2166136261;
    for (let i = 0; i < data.length; i++) {
        h ^= data[i];
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
}

// Does every scene's picture come out the same every time? Each scene (all the fire lab's, or `names`) is drawn at
// `seconds` twice in a row, and then, going back through the list, once more with another scene drawn before it.
// Returns { scenes, again, afterAnother }: the scenes whose picture was not the same to the last bit the second
// time (again: [] is right, it is what compare() stands on) and after another scene (afterAnother), each as
// { scene, sameWorld }. sameWorld true: the world was the same (the fire lab's fingerprint) and only its drawing
// differed, so some drawing code keeps something from scene to scene that picture() doesn't start over; false: the
// simulation itself came out different.
export async function repeats(names = null, seconds = 8, options = {}) {
    const all = names || (await fire.scenes());
    const first = {};
    const again = [];
    const afterAnother = [];
    const differs = (p, name) => hashOf(p.data) !== first[name].hash;
    const entry = (p, name) => ({ scene: name, sameWorld: p.fingerprint === first[name].fingerprint });
    for (const name of all) {
        const p = await picture(name, seconds, options);
        first[name] = { hash: hashOf(p.data), fingerprint: p.fingerprint };
        const q = await picture(name, seconds, options);
        if (differs(q, name)) again.push(entry(q, name));
    }
    for (const name of [...all].reverse()) {
        const p = await picture(name, seconds, options);
        if (differs(p, name)) afterAnother.push(entry(p, name));
    }
    return { scenes: all.length, again, afterAnother };
}

// The proof that the harness works. The scene twice over: no pixel may differ. Then the same scene with a green
// 40 px block put into the empty air at (300, 300) before the last frame: pixels must differ, in the block's box
// (280 to 320 both ways, a little more for its outline) and nowhere else. And the same pair within a tolerance
// too big for it (255): nothing differs.
export async function selfTest(scene = 'campfire', seconds = 8) {
    const block = () => worldAdd(createPrimitiveShape('rectangle', 300, 300, 40, 40, '#22c55e', true));
    const a = await picture(scene, seconds);
    const b = await picture(scene, seconds);
    const c = await picture(scene, seconds, { change: block });
    const itself = compare(a, b);
    const changed = compare(a, c);
    const wb = changed.worldBox;
    const inBlock = !!wb && wb.x >= 270 && wb.y >= 270 && wb.x + wb.w <= 330 && wb.y + wb.h <= 330;
    return {
        scene, seconds, size: `${a.width} x ${a.height}`,
        sameWorld: a.fingerprint === b.fingerprint,
        itself,
        changed,
        changedLoose: compare(a, c, { tolerance: 255 }),
        ok: itself.differing === 0 && itself.largest === 0 && changed.differing > 0 && inBlock
    };
}

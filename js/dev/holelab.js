// A test bench for black hole work. The game doesn't load this module: import it from the console on the
// Sandbox screen,
//     const lab = await import('/js/dev/holelab.js');
//     lab.reset();                              // an empty sandbox, stepped by hand from here on
//     const h = lab.hole(800, 450, { strength: 1.5, grows: true });
//     lab.box(700, 300, 60, 60, 'wood');
//     lab.go(); lab.step(120);                  // gravity on, 120 physics steps
//     lab.frame();                              // draw what is there now (frames may not run by themselves)
//     await lab.shot('after-120');              // ...and send the picture to the test server (see below)
//     await lab.shot('close-up', { x: 600, y: 300, w: 400, h: 300 });   // or just a part of the world, enlarged
//     await lab.check(0, 3);                    // has anything that used to simulate one way changed?
// Everything here is the same on every run: body ids and random numbers start over in reset().
//
// check() compares fingerprints (a hash of every body's position, angle and speed, to the last bit, every
// 100 steps) of the benchmark scenes, every preset, the hole scenes below and every level that places a
// hole or hands the player one, against the ones in the baseline (dev/lab/simbaseline.json); checkLevels()
// does the same for the other levels. A hole without any of the newer traits must behave exactly as it did
// when the baseline was taken; so must everything that has no hole in it. "Baselines" below says how to take
// them.
// shot() and check() keep their files through dev/serve.py, in dev/lab/ (POST /__out/<name>,
// GET /__lab/<name>).
import { loadChallenge } from '../challenges/challenge.js';
import { CHALLENGES, kit, makeCrate } from '../challenges/levels.js';
import { canvas } from '../core/canvas.js';
import { Bodies, Body, Composite, Constraint, Engine, engine, setNextId, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { view } from '../core/view.js';
import { physicsStep, renderLoop } from '../loop.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';
import { makeFluidDrop } from '../physics/fluids.js';
import { createSoftBodyJelly } from '../physics/jelly.js';
import { MATERIALS, applyMaterial } from '../physics/materials.js';
import { clearCanvas } from '../scene/editing.js';
import { loadPresetContraption } from '../scene/presets.js';
import { addWell, makeWell } from '../toys/holes/core.js';
import { fireShot } from '../toys/holes/gun.js';
import { placeAttractor } from '../toys/wells.js';
import { applyGravityDirection, setGravityState } from '../scene/simulation.js';
import { BENCH_SCENES } from './bench.js';
import { SIM_SCENES } from './simcheck.js';

const FIRST_ID = 1000000;
const STEP_MS = 1000 / 60;
const PLAIN = '#38bdf8';

// ---- Building by hand ------------------------------------------------------------------------------

// The labs only mean something in a page where the game has started: js/main.js hooks the fuels, the gas and the
// impacts into the physics as it runs (initFuels, initGas, initCollisions). When one of its modules fails to load
// (a request to the dev server that timed out), the page stays on its "Loading…" cover, yet the labs can still
// be imported from the console, and every scene then runs without tar, cinders, burning drops and impacts:
// pile-lava peaks at 906 bodies instead of 944 (docs/material-framework.md, "The 906 against 944 oddity").
// The first screen sets state.mode, after main.js's start-up calls. A copy of the code under dev/lab/<name>/
// (firespeed.js compare) is let through: its modules are only ever imported, so it always runs this way, and
// two copies compared with each other are at least on the same terms.
const COPY = import.meta.url.includes('/dev/lab/');
export function gameStarted() {
    if (!COPY && state.mode === null) {
        throw new Error('The game has not started in this page (js/main.js did not run: state.mode is null). Reload it and run again');
    }
}

// An empty sandbox with gravity off. The page's own loop stops stepping: only step() moves time.
export function reset() {
    gameStarted();
    state.menuPaused = true;
    setNextId(FIRST_ID);
    clearCanvas(true);
    Engine.update(engine, STEP_MS); // the last scene's contacts are forgotten
    state.stepCounter = 0;
    state.gravityDir = 'down';
    setGravityState(false, true);
}

// A hole as the game's own code would make it: fields are the hole's (mode, strength, swallow, traits...)
export function hole(x, y, fields = {}) {
    return addWell(makeWell({ x, y, ...fields }));
}

function add(body, material) {
    if (material) applyMaterial(body, material);
    worldAdd(body);
    return body;
}

const colorOf = material => (material && MATERIALS[material] ? MATERIALS[material].color : PLAIN);

export function box(x, y, w, h, material = null, fixed = false) {
    return add(createPrimitiveShape('rectangle', x, y, w, h, colorOf(material), fixed), material);
}

export function ball(x, y, r, material = null) {
    return add(createPrimitiveShape('circle', x, y, r * 2, r * 2, colorOf(material)), material);
}

// A drawn line through the points ([[x, y], ...]); fixed: a wall
export function stroke(points, thickness = 12, material = null, fixed = false) {
    return add(createStrokeRigidBody(points.map(([x, y]) => ({ x, y })), thickness, colorOf(material), fixed), material);
}

// count drops of a liquid (or 'sand') in rows, starting at (x, y) and going up
export function drops(x, y, count, kind = 'water', perRow = 16, r = 4.2) {
    const list = [];
    const gap = r * 2 + 0.6;
    for (let i = 0; i < count; i++) list.push(makeFluidDrop(x + (i % perRow) * gap, y - Math.floor(i / perRow) * gap, kind, r));
    worldAdd(list);
    return list;
}

export function jelly(x, y, size = 16) {
    const made = createSoftBodyJelly(x, y, size, '#ec4899');
    worldAdd([...made.bodies, ...made.constraints]);
    return made;
}

export function rod(a, b) {
    const c = Constraint.create({ bodyA: a, bodyB: b, stiffness: 0.9, length: Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) });
    worldAdd(c);
    return c;
}

// Gravity on ('down', 'up' or 'zero'), without the toast
export function go(dir = 'down') {
    state.gravityDir = dir;
    setGravityState(true, true);
}

export function step(n = 1) {
    for (let i = 0; i < n; i++) physicsStep();
}

// Draws one frame now, without waiting for the browser (which may not be running frames at all)
export function frame() {
    const raf = window.requestAnimationFrame;
    const paused = state.menuPaused;
    window.requestAnimationFrame = () => 0;
    state.menuPaused = true;
    try {
        renderLoop(performance.now());
    } finally {
        window.requestAnimationFrame = raf;
        state.menuPaused = paused;
    }
}

// Draws a frame and sends it to the test server as <name>.png (it lands in the server's output folder).
// region: { x, y, w, h } in world units to cut out and blow up (to 900 px wide); left out, the whole canvas
export async function shot(name, region = null) {
    frame();
    let from = canvas;
    if (region) {
        const k = view.dpr * view.scale;
        from = document.createElement('canvas');
        from.width = 900;
        from.height = Math.round((900 * region.h) / region.w);
        const c = from.getContext('2d');
        c.imageSmoothingQuality = 'high';
        c.drawImage(canvas, view.dpr * view.ox + region.x * k, view.dpr * view.oy + region.y * k, region.w * k, region.h * k,
            0, 0, from.width, from.height);
    }
    const blob = await new Promise(done => from.toBlob(done, 'image/png'));
    await fetch(`/__out/${name}.png`, { method: 'POST', body: blob });
    return `${name}.png (${from.width} x ${from.height})`;
}

// What is in the world now, in short: for a quick look from the console
export function bodies() {
    return Composite.allBodies(world)
        .filter(b => !(b.customMeta && b.customMeta.isArenaBound))
        .map(b => ({
            id: b.id - FIRST_ID,
            what: (b.customMeta && (b.customMeta.material || b.customMeta.fluidKind)) || (b.isStatic ? 'fixed' : 'plain'),
            x: Math.round(b.position.x),
            y: Math.round(b.position.y),
            area: Math.round(b.area),
            speed: Math.round(Math.hypot(b.velocity.x, b.velocity.y) * 10) / 10
        }));
}

// ---- Scenes with holes as they were before the newer traits ---------------------------------------

function oldHole(x, y, strength = 1, mode = 'pull') {
    state.attractors.push({ x, y, mode, strength, swallow: true });
}

const K = kit((x, y) => ({ x, y }));

export const HOLE_SCENES = {
    // A pile of crates wedged around a hole: bites, and the starving reach
    crates() {
        oldHole(800, 640, 1.4);
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 5; col++) worldAdd(makeCrate(660 + col * 70, 420 - row * 62, 60, 60));
        }
    },
    // Drawn strokes, a jointed pair and a ring of metal around the core
    strokes() {
        oldHole(800, 450, 1);
        stroke([[560, 300], [700, 330], [860, 300], [1040, 340]], 12);
        stroke([[640, 180], [760, 240], [900, 200]], 16, 'wood');
        stroke([[820, 120], [820, 260]], 10, 'glass');
        const a = box(700, 560, 50, 50, 'stone');
        const b = box(900, 560, 50, 50, 'metal');
        rod(a, b);
        worldAdd(K.cage(800, 450, 170, 24));
    },
    jelly() {
        oldHole(800, 700, 1.2);
        jelly(790, 520, 18);
        jelly(900, 420, 14);
        ball(700, 400, 16, 'rubber');
    },
    pour() {
        oldHole(800, 660, 1);
        drops(730, 500, 160, 'water');
        drops(760, 300, 48, 'sand', 12);
        drops(770, 200, 36, 'lava', 12);
        box(800, 820, 300, 20, 'stone', true);
    },
    // One of each material straight above a strong hole, then TNT and a balloon
    materials() {
        oldHole(800, 700, 2);
        ['glass', 'ice', 'coal', 'stone', 'wood', 'rubber', 'metal'].forEach((m, i) => box(560 + i * 80, 380 - (i % 2) * 70, 56, 56, m));
        box(800, 180, 40, 40, 'tnt');
        ball(900, 200, 18, 'balloon');
    },
    // A weak hole (its reach is shorter) next to a white hole
    weak() {
        oldHole(640, 640, 0.5);
        oldHole(1000, 640, 1, 'push');
        for (let i = 0; i < 14; i++) ball(560 + i * 40, 300 + (i % 3) * 46, 14);
        box(640, 480, 90, 40, 'wood');
    },
    // No gravity: things circle a strong hole and spiral in
    zeroG() {
        oldHole(800, 450, 2);
        for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            const r = 180 + (i % 4) * 45;
            const b = ball(800 + Math.cos(a) * r, 450 + Math.sin(a) * r, 10 + (i % 3) * 3);
            Body.setVelocity(b, { x: -Math.sin(a) * 4, y: Math.cos(a) * 4 });
        }
        box(480, 450, 70, 70, 'ice');
    },
    // The one scene here with a hole of the newer traits: a whirlpool tears up a spiral drawn round it and
    // a long line on the floor, stretch by stretch (toys/wells.js: tearStroke, pullPartByPart)
    whirlStrokes() {
        hole(800, 450, { whirls: true, grows: true });
        const spiral = [];
        for (let i = 0; i <= 28; i++) {
            const a = i * 0.75;
            const r = 110 + i * 12;
            spiral.push([800 + Math.cos(a) * r, 450 + Math.sin(a) * r * 0.75]);
        }
        stroke(spiral, 14);
        stroke([[200, 880], [520, 885], [840, 878], [1150, 884]], 14, 'metal');
    },
    // Hole gun shots through crates, a stroke and a slab: what is left of each bitten thing goes on
    // moving the way it was
    gun() {
        for (let col = 0; col < 3; col++) worldAdd(makeCrate(900 + col * 70, 560, 60, 60));
        stroke([[860, 300], [1000, 330], [1120, 290]], 14, 'wood');
        box(1000, 420, 220, 30, 'stone');
        fireShot({ x: 620, y: 560 }, 1, 0, 0.8);
        fireShot({ x: 620, y: 312 }, 1, 0, 1);
        fireShot({ x: 620, y: 425 }, 1, 0, 1.6);
    }
};
const ZERO_G = ['zeroG'];

// mulberry32
function seededRandom(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function fingerprint() {
    const all = Composite.allBodies(world);
    const values = new Float64Array(all.length * 6);
    for (let i = 0, o = 0; i < all.length; i++, o += 6) {
        const b = all[i];
        values[o] = b.position.x;
        values[o + 1] = b.position.y;
        values[o + 2] = b.angle;
        values[o + 3] = b.velocity.x;
        values[o + 4] = b.velocity.y;
        values[o + 5] = b.angularVelocity;
    }
    const bytes = new Uint8Array(values.buffer);
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < bytes.length; i++) {
        h1 = Math.imul(h1 ^ bytes[i], 0x01000193);
        h2 = Math.imul(h2 + bytes[i], 0x85ebca6b) ^ (h2 >>> 13);
    }
    const hex = h => (h >>> 0).toString(16).padStart(8, '0');
    return `${all.length}:${hex(h1)}${hex(h2)}`;
}

// The levels that place a hole of their own
function levelsWithHoles() {
    const found = [];
    for (let i = 0; i < CHALLENGES.length; i++) {
        loadChallenge(i);
        if (state.attractors.length > 0) found.push(`level:${i}`);
    }
    clearCanvas(true);
    // ...and the ones that hand the player the black hole tool: played with one hole in the middle
    CHALLENGES.forEach((level, i) => { if ((level.tools || []).includes('blackhole')) found.push(`play:${i}`); });
    return found;
}

// (exported for the Rewind check: rewindlab.js)
export function buildScene(name) {
    const [kind, scene] = name.split(':');
    setNextId(FIRST_ID);
    clearCanvas(true);
    Engine.update(engine, STEP_MS);
    state.stepCounter = 0;
    state.gravityDir = 'down';
    if (kind === 'bench') BENCH_SCENES[scene].build();
    else if (kind === 'preset') loadPresetContraption(scene);
    else if (kind === 'hole') HOLE_SCENES[scene]();
    else if (kind === 'level') loadChallenge(Number(scene));
    else if (kind === 'play') {
        loadChallenge(Number(scene));
        placeAttractor({ x: 800, y: 450 }, false);
    }
    if (kind === 'hole' && ZERO_G.includes(scene)) state.gravityDir = 'zero';
    setGravityState(true, true);
    if (state.gravityDir === 'zero') applyGravityDirection('zero', false, true);
}

const STEPS = { bench: 300, preset: 300, hole: 600, level: 400, play: 400 };
const LONG = { 'preset:buffet': 1200 };

// wells.js rations the sparks of a gulp by the wall clock, and sparks draw random numbers, so with the real
// clock a scene's numbers depend on how long ago something was last swallowed. A clock that stands still far
// in the past keeps those sparks off for the whole run.
const STOPPED_CLOCK = -1e12;

function fingerprintOf(name) {
    const random = Math.random;
    Math.random = seededRandom(20240229);
    performance.now = () => STOPPED_CLOCK;
    try {
        buildScene(name);
        const steps = LONG[name] || STEPS[name.split(':')[0]];
        const marks = [];
        for (let i = 1; i <= steps; i++) {
            physicsStep();
            if (i % 100 === 0) marks.push(fingerprint());
        }
        return marks.join(' ');
    } finally {
        Math.random = random;
        delete performance.now; // back to the real clock
    }
}

// Runs scenes without leaving a trace: the saved game, progress and settings are put back afterwards
function untouched(fn) {
    gameStarted();
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    const paused = state.menuPaused;
    state.menuPaused = true;
    try {
        return fn();
    } finally {
        clearCanvas(true);
        state.gravityDir = 'down';
        setGravityState(false, true);
        localStorage.clear();
        Object.keys(kept).forEach(k => localStorage.setItem(k, kept[k]));
        state.menuPaused = paused;
    }
}

export function sceneNames() {
    return untouched(() => [...SIM_SCENES, ...Object.keys(HOLE_SCENES).map(n => `hole:${n}`), ...levelsWithHoles()]);
}

// { scene: fingerprints } for the scenes named (all of them takes about a minute: do it in parts)
export function fingerprints(names) {
    return untouched(() => Object.fromEntries(names.map(name => [name, fingerprintOf(name)])));
}

// ---- Baselines -------------------------------------------------------------------------------------
// In dev/lab/simbaseline.json and levelbaseline.json. Two of them:
// - the scenes: the benchmark scenes, every preset, the hole scenes and the levels with holes (sceneNames)
//     takeBaseline(0, 2); takeBaseline(1, 2); await saveBaseline();      then, after a change:
//     await check(0, 2); await check(1, 2);                             // [] for each: nothing changed
// - the other levels of the campaign, 400 steps each (levelNames)
//     takeLevelBaseline(); await saveLevelBaseline();   ...   await checkLevels();
// A scene is built in a world just emptied (Box2D's is made new when it is cleared), so the same scene gives
// the same fingerprints whatever ran before it in the page.
const SCENES_FILE = 'simbaseline.json';
const LEVELS_FILE = 'levelbaseline.json';

// The levels of the campaign, as scene names, but for those the scenes' baseline holds (with a hole of their own)
export function levelNames() {
    const inScenes = new Set(sceneNames());
    return CHALLENGES.map((_, i) => `level:${i}`).filter(name => !inScenes.has(name));
}

// Takes the scenes' baseline, a part at a time: call with part = 0 .. parts - 1, then saveBaseline()
const taken = {};
export function takeBaseline(part = 0, parts = 1) {
    return takeInto(taken, sceneNames(), part, parts);
}

export async function saveBaseline() {
    return save(SCENES_FILE, taken);
}

// The scenes that no longer simulate as in the baseline ([] is what a change should give). In parts, as
// the whole run is long: check(0, 3), check(1, 3), check(2, 3).
export async function check(part = 0, parts = 1) {
    return differences(SCENES_FILE, part, parts);
}

// The same for the other levels
const takenLevels = {};
export function takeLevelBaseline(part = 0, parts = 1) {
    return takeInto(takenLevels, levelNames(), part, parts);
}

export async function saveLevelBaseline() {
    return save(LEVELS_FILE, takenLevels);
}

export async function checkLevels(part = 0, parts = 1) {
    return differences(LEVELS_FILE, part, parts);
}

function takeInto(into, names, part, parts) {
    Object.assign(into, fingerprints(names.filter((_, i) => i % parts === part)));
    return Object.keys(into).length;
}

async function save(file, fingerprints) {
    await fetch(`/__out/${file}`, { method: 'POST', body: JSON.stringify(fingerprints, null, 1) });
    return Object.keys(fingerprints).length;
}

async function differences(file, part, parts) {
    const res = await fetch(`/__lab/${file}`, { cache: 'reload' });
    if (!res.ok) throw new Error(`No ${file} yet: take this engine's baseline first`);
    const baseline = await res.json();
    const names = Object.keys(baseline).filter((_, i) => i % parts === part);
    const now = fingerprints(names);
    return names.filter(name => now[name] !== baseline[name]);
}

// The pulley lab (docs/pulleys.md, stages 0 and 1). The game doesn't load this module: import it from the console of
// a started page served by dev/serve.py,
//     const pl = await import('/js/dev/pulleylab.js');
//     pl.names();                                   // its scenes (built with the fire lab's harness: firelab.addScenes)
//     await pl.run('pulley-hang', 5);               // one scene: the ropes' overshoot and the watched bodies' moves
//     await pl.gate();                              // stage 0's gate, scene by scene
//     await pl.repeats();                           // every scene run twice: [] if both runs are equal to the bit
//     await pl.inWorld();                           // stage 1: what a save, the eraser, Rewind and a copy do to a rope
//     await pl.takeBaseline(); await pl.saveBaseline();   ... after a change:   await pl.check();   // []
// Its scenes are built, seeded and stepped by js/dev/firelab.js (build, step, fingerprints), so they repeat to the bit
// as the fire lab's do, and the Rewind check takes them by name: rw.check(pl.names()). Since stage 1 they are built
// through the world: real wheel bodies (physics/pulley-joints.js makeWheel) and ropes that are joints (makePulley), which
// physicsStep hands to the solver itself. Its baseline is its own, dev/lab/pulleybaseline.json.
//
// Masses are the game's (a 40 px box of plain matter weighs 3.5); gravity pulls G px a step², and a rope's pull is
// read as its impulse a step (rope.lambda, mass·px a step), so a rope holding mass m still pulls m·G.
import { Body, Composite, REALISTIC_GRAVITY_SCALE, REALISTIC_GRAVITY_Y, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { makePulley, makeWheel, pulleyPath, pulleySettings } from '../physics/pulley-joints.js';
import { consumeBodies } from '../toys/common.js';
import { eraseAtPoint, redoLastAction, removeBodies, undoLastAction } from '../scene/editing.js';
import { addParts, deserializeScene, serializeParts, serializeScene } from '../scene/serialize.js';
import { setGravityState } from '../scene/simulation.js';
import { resumeFromRewind } from '../toys/rewind.js';
import * as fire from './firelab.js';

const BASELINE_FILE = 'pulleybaseline.json';
const SECONDS = 15;
const STEP_MS2 = (1000 / 60) ** 2;
const { box, shape, FLOOR } = fire.kit;

export const options = pulleySettings; // (passes: the solver's passes a step)

// ---- Building --------------------------------------------------------------------------------------------
let ropes = []; // the ropes (pulley joints) of the scene built last

// A weight: a box of mass m (plain matter, its mass set)
function weight(x, y, w, h, m) {
    const b = box(x, y, w, h);
    Body.setMass(b, m);
    return b;
}

// A wheel of radius r at (x, y): fixed, or pinned by its centre to the loose body on, and then not colliding with it
// (the game's own wheel: physics/pulley-joints.js makeWheel)
function wheel(x, y, r = 16, on = null) {
    const made = makeWheel(x, y, r, on);
    worldAdd(made.wheel);
    if (made.pin) worldAdd(made.pin);
    return made.wheel;
}

const tie = (body, x, y) => ({ body, x, y });
const fixed = (x, y) => ({ body: null, x, y });
// side +1: clockwise on the screen. (on, the body a wheel rides on, is the game's to find now: from the wheel's pin.)
const over = (body, side) => ({ body, side });

// A rope (a pulley joint, in the world), its length the path's now plus slack
function rope(a, wheels, b, slack = 0) {
    const c = makePulley(a, wheels, b);
    c.length += slack;
    worldAdd(c);
    ropes.push(c);
    return c;
}

// What the solver last made of rope c: C (px its path is longer than its length), lambda (its pull), active (wheels
// touched); before its first step, nothing
const NOT_YET = { C: 0, lambda: 0, active: 0 };
const solved = c => c._rope || NOT_YET;

// The ropes in the world now (a scene may have saved and loaded, copied or erased them)
const ropesNow = () => Composite.allConstraints(world).filter(c => c.customMeta && c.customMeta.jointType === 'pulley');

// What the scene built last watches, and the rest of what its build returned (the harness keeps them to itself)
let lastWatch = {};
let lastMade = {};

// A scene: build() makes the bodies and ropes and returns { watch, events, ... }
function scene(about, build) {
    return {
        about,
        build(rand) {
            ropes = [];
            const made = build(rand) || {};
            lastWatch = made.watch || {};
            lastMade = made;
            return made;
        }
    };
}

// n to 1: a load of mass m hangs from n strands, under n/2 wheels pinned to it; the rope runs from a fixed tie down
// under each of them and up over a fixed wheel, and down from the last to a counterweight of ratio × what balances
// the load and its wheels
function tackle(n, ratio) {
    return () => {
        const pairs = n / 2;
        const r = 16;
        const x0 = 720;
        const load = weight(x0 + (pairs - 1) * 2 * r, 630, 60 + (pairs - 1) * 4 * r, 30, 10);
        const wheels = [];
        let loadMass = load.mass;
        for (let i = 0; i < pairs; i++) {
            const lw = wheel(x0 + i * 4 * r, 600, r, load);
            loadMass += lw.mass;
            const fw = wheel(x0 + 2 * r + i * 4 * r, 300, r);
            wheels.push(over(lw, -1, load), over(fw, 1));
        }
        const cwX = x0 + (pairs - 1) * 4 * r + 3 * r;
        const cw = weight(cwX, 450, 24, 24, (ratio * loadMass) / n);
        rope(fixed(x0 - r, 150), wheels, tie(cw, cwX, 450 - 9));
        const free = box(1300, 300, 30, 30); // (falling free beside it: what the air leaves of gravity's speed-up)
        return { watch: { load, cw, free }, loadMass, cwMass: cw.mass, n };
    };
}

// A heavy weight of 42 falls slack into a rope: to a load of 5 on the floor over a wheel, or to a fixed point
function snatch(toFixed) {
    return () => {
        const w = wheel(740, 300, 40);
        const heavy = weight(780, 400, 60, 60, 42);
        if (toFixed) {
            rope(fixed(600, 260), [over(w, 1)], tie(heavy, 780, 400 - 27), 80);
            return { watch: { heavy } };
        }
        const load = weight(700, FLOOR - 20, 40, 40, 5);
        rope(tie(load, 700, FLOOR - 37), [over(w, 1)], tie(heavy, 780, 400 - 27), 80);
        return { watch: { heavy, load } };
    };
}

const SCENES = {
    'pulley-hang': scene('two weights of 10 over one fixed wheel (r 40), hanging still: how low they sit', () => {
        const w = wheel(800, 300, 40);
        const left = weight(760, 600, 40, 40, 10);
        const right = weight(840, 600, 40, 40, 10);
        rope(tie(left, 760, 583), [over(w, 1)], tie(right, 840, 583));
        return { watch: { left, right } };
    }),
    'pulley-atwood': scene('10 against 8.2 over one fixed wheel (r 40): the heavy side falls at g × 1.8 / 18.2', () => {
        const w = wheel(800, 300, 40);
        const heavy = weight(760, 500, 40, 40, 10);
        const light = weight(840, 500, 40, 40, 8.2);
        rope(tie(heavy, 760, 483), [over(w, 1)], tie(light, 840, 483));
        const free = box(1300, 300, 30, 30); // (falling free beside it: what the air leaves of gravity's speed-up)
        return { watch: { heavy, light, free } };
    }),
    'pulley-2to1': scene('a load of 10 on a wheel (2 to 1) balanced by a counterweight of half it and its wheel', tackle(2, 1)),
    'pulley-4to1': scene('a load of 10 on two wheels (4 to 1, block and tackle) balanced by a quarter', tackle(4, 1)),
    'pulley-rest': scene('a load of 10 on the floor, the rope taut over a wheel to a counterweight of 5: nothing moves', () => {
        const w = wheel(740, 300, 40);
        const load = weight(700, FLOOR - 25, 50, 50, 10);
        const cw = weight(780, 500, 24, 24, 5);
        rope(tie(load, 700, FLOOR - 47), [over(w, 1)], tie(cw, 780, 491));
        return { watch: { load, cw } };
    }),
    'pulley-table': scene('a crate of 5 dragged across a fixed table by a weight of 3 falling past its edge, over a wheel at the corner', () => {
        box(650, 620, 500, 40, null, true);
        const crate = weight(500, 580, 40, 40, 5);
        const w = wheel(916, 596, 16);
        const hang = weight(932, 700, 24, 24, 3);
        rope(tie(crate, 517, 580), [over(w, 1)], tie(hang, 932, 691));
        return { watch: { crate, hang } };
    }),
    'pulley-tray': scene('a tray with three crates hung by its two ends, each rope over two wheels to one counterweight of 1.3 times it all', () => {
        const tray = box(720, 700, 160, 10);
        const crates = [670, 720, 770].map(x => box(x, 679, 30, 30));
        const total = tray.mass + crates.reduce((s, c) => s + c.mass, 0);
        const cw = weight(1036, 622, 40, 40, 1.3 * total);
        const f1 = wheel(660, 300), f2 = wheel(1000, 300), f3 = wheel(812, 360), f4 = wheel(1040, 360);
        rope(tie(tray, 644, 698), [over(f1, 1), over(f2, 1)], tie(cw, 1018, 604));
        rope(tie(tray, 796, 698), [over(f3, 1), over(f4, 1)], tie(cw, 1054, 604));
        return { watch: { tray, left: crates[0], middle: crates[1], right: crates[2], cw } };
    }),
    'pulley-snatch': scene('a weight of 42 falls 80 px of slack and snatches a load of 5 off the floor over a wheel', snatch(false)),
    'pulley-snatch-fixed': scene('a weight of 42 falls 80 px of slack into a rope tied to a fixed point over a wheel', snatch(true)),
    'pulley-swing': scene('a load of 4 let go far out to the right, swinging under a wheel against a counterweight of 4: its strand starts bent round a peg (a small fixed wheel) on the right, lifts off it, and catches on a second peg on the left', () => {
        const w = wheel(800, 300, 40);
        const right = wheel(860, 440, 10);
        const left = wheel(820, 500, 10);
        const cw = weight(760, 400, 30, 30, 4);
        const load = weight(1000, 560, 30, 30, 4);
        rope(tie(cw, 760, 388), [over(w, 1), over(right, -1), over(left, 1)], tie(load, 1000, 548));
        return { watch: { load, cw } };
    }),
    'pulley-two-ropes': scene('a load of 10 hung by two ropes, one from each end, each over its own wheel to a counterweight of 5', () => {
        const load = weight(800, 600, 80, 30, 10);
        const w1 = wheel(748, 300), w2 = wheel(852, 300);
        const cw1 = weight(732, 450, 24, 24, 5);
        const cw2 = weight(868, 450, 24, 24, 5);
        rope(tie(load, 764, 588), [over(w1, -1)], tie(cw1, 732, 441));
        rope(tie(load, 836, 588), [over(w2, 1)], tie(cw2, 868, 441));
        return { watch: { load, cw1, cw2 } };
    }),
    'pulley-plank': scene('a plank tied by one end, lying flat, against a counterweight of its own mass: it swings down to hang from that end', () => {
        const plank = box(700, 500, 200, 12);
        const w = wheel(812, 300);
        const cw = weight(828, 450, 24, 24, plank.mass);
        rope(tie(plank, 796, 500), [over(w, 1)], tie(cw, 828, 441));
        return { watch: { plank, cw } };
    }),
    // ---- Stage 1: the rope in the world --------------------------------------------------------------------------
    'pulley-save': scene('a load of 10 on a wheel (2 to 1) against 6 over a fixed wheel; at 1 s the scene is saved and loaded again (scene/serialize.js), and goes on from the save', () => {
        const { load, cw } = twoToOne(6);
        return { watch: { load, cw }, events: [{ at: 1, what: 'saved and loaded', run: saveAndLoad }] };
    }),
    'pulley-erase': scene('a load of 10 on a wheel (2 to 1) against 6; at 1 s the eraser takes the load\'s wheel, and its rope with it', () => {
        const { load, cw, lw } = twoToOne(6);
        return { watch: { load, cw }, events: [{ at: 1, what: 'the load\'s wheel erased', run: () => eraseAtPoint({ x: lw.position.x, y: lw.position.y }) }] };
    }),
    'pulley-rewind': scene('10 against 8.2 over a fixed wheel; at 1 s the light weight is eaten (taken out as consumed, its rope with it), at 2 s Rewind goes back 1.5 s and it comes back on its rope', () => {
        const w = wheel(800, 300, 40);
        const heavy = weight(760, 500, 40, 40, 10);
        const light = weight(840, 500, 40, 40, 8.2);
        rope(tie(heavy, 760, 483), [over(w, 1)], tie(light, 840, 483));
        return {
            watch: { heavy, light },
            events: [
                { at: 1, what: 'the light weight eaten', run: () => consumeBodies([light], false) },
                { at: 2, what: 'Rewind 1.5 s back, and on from there', run: () => rewindBack(1.5) }
            ]
        };
    }),
    'pulley-paste': scene('a load of 10 on a wheel (2 to 1) against 6; at 0.5 s all of it is copied and pasted 320 px to the right (serializeParts, addParts), the copy\'s rope over the copy\'s wheels', () => {
        const made = twoToOne(6);
        return { watch: { load: made.load, cw: made.cw }, events: [{ at: 0.5, what: 'copied and pasted', run: () => pasteCopy(made.all, 320, 0) }] };
    })
};

// A load of 10 hanging from a wheel on it, the rope from a fixed tie down under that wheel, up over a fixed wheel and
// down to a counterweight of mass cw (2 to 1)
function twoToOne(cwMass) {
    const load = weight(720, 630, 60, 30, 10);
    const lw = wheel(720, 600, 16, load);
    const fw = wheel(752, 300, 16);
    const cw = weight(790, 450, 24, 24, cwMass);
    rope(fixed(704, 150), [over(lw, -1), over(fw, 1)], tie(cw, 790, 441));
    return { load, lw, fw, cw, all: [load, lw, fw, cw] };
}

// The scene saved and loaded again, as a player's save is (the load clears the world and turns gravity off)
function saveAndLoad() {
    const data = JSON.parse(JSON.stringify(serializeScene()));
    deserializeScene(data);
    setGravityState(true, true);
    ropes = ropesNow();
    lastWatch = {};
}

// Rewind seconds back from now, and on from there (as letting go of the Rewind button does)
function rewindBack(seconds) {
    const back = Math.round((seconds * 60) / 2); // (a snapshot every 2 steps: toys/rewind.js)
    state.timePaused = true;
    state.rewindCursor = Math.max(0, state.history.length - 1 - back);
    resumeFromRewind();
}

// A copy of these bodies, with what the clipboard would copy with them, put dx, dy away (as tools/clipboard.js places
// a paste: fixed points moved with it, collision groups of its own)
function pasteCopy(bodies, dx, dy) {
    const data = JSON.parse(JSON.stringify(serializeParts(bodies)));
    const groups = new Map();
    for (const sb of data.bodies) {
        sb.x += dx;
        sb.y += dy;
        if (sb.group && sb.group < 0) {
            if (!groups.has(sb.group)) groups.set(sb.group, Body.nextGroup(true));
            sb.group = groups.get(sb.group);
        }
    }
    for (const sc of data.constraints) {
        if ((sc.idxA === null || sc.idxA === undefined) && sc.pointA) sc.pointA = { x: sc.pointA.x + dx, y: sc.pointA.y + dy };
        if ((sc.idxB === null || sc.idxB === undefined) && sc.pointB) sc.pointB = { x: sc.pointB.x + dx, y: sc.pointB.y + dy };
    }
    const made = addParts(data);
    ropes = ropesNow();
    return made;
}

// Variants for measuring balance: '<scene>@<ratio>' (not in names(), so not in the baseline)
const VARIANTS = {};
function variant(n, ratio) {
    const name = `pulley-${n}to1@${ratio}`;
    if (!VARIANTS[name]) {
        VARIANTS[name] = scene(`${n} to 1 with ${ratio} of the balancing counterweight`, tackle(n, ratio));
        fire.addScenes({ [name]: VARIANTS[name] });
    }
    return name;
}

let added = false;
function register() {
    if (!added) fire.addScenes(SCENES);
    added = true;
}

export function names() {
    register();
    return Object.keys(SCENES);
}

// The ropes of the scene built last, and their paths now
export function currentRopes() {
    return ropes;
}
export const paths = () => ropes.map(pulleyPath);

// ---- Measuring -------------------------------------------------------------------------------------------
const r3 = x => Math.round(x * 1000) / 1000;
const r4 = x => Math.round(x * 10000) / 10000;
const G = () => REALISTIC_GRAVITY_Y * REALISTIC_GRAVITY_SCALE * STEP_MS2; // gravity down, px a step² (the harness's own)

// Builds name and steps it, calling each(step) after every step (and once before, with 0); the world is emptied after
async function stepping(name, steps, each) {
    register();
    await fire.build(name);
    try {
        each(0);
        for (let i = 1; i <= steps; i++) {
            fire.step(1);
            each(i);
        }
    } finally {
        fire.done();
    }
}

// One scene, seconds long: each rope's overshoot C (px) at most, at least and at the end, its pull at the end (as a
// mass held still: −lambda / G), how many wheels it touched at fewest and most; and each watched body's move
// (end − start, px) and turn (rad)
export async function run(name, seconds = 5) {
    const steps = Math.round(seconds * 60);
    const out = { ropes: [], bodies: {} };
    const start = {};
    await stepping(name, steps, i => {
        if (i === 0) {
            out.ropes = ropes.map(() => ({ maxC: -Infinity, minC: Infinity, endC: 0, pull: 0, touched: [Infinity, -Infinity] }));
            for (const [label, b] of Object.entries(lastWatch)) start[label] = [b.position.x, b.position.y, b.angle];
            return;
        }
        if (i === steps) {
            for (const [label, b] of Object.entries(lastWatch)) {
                const s0 = start[label];
                out.bodies[label] = { moved: [r3(b.position.x - s0[0]), r3(b.position.y - s0[1])], turned: r4(b.angle - s0[2]) };
            }
        }
        ropes.forEach((c, k) => {
            const r = solved(c);
            const o = out.ropes[k];
            if (!o) return; // (a rope a scene made since its start)
            if (r.C > o.maxC) o.maxC = r.C;
            if (r.C < o.minC) o.minC = r.C;
            o.endC = r.C;
            o.pull = -r.lambda / G();
            o.touched = [Math.min(o.touched[0], r.active), Math.max(o.touched[1], r.active)];
        });
    });
    out.ropes = out.ropes.map(o => ({ maxC: r4(o.maxC), minC: r4(o.minC), endC: r4(o.endC), pull: r3(o.pull), touched: o.touched }));
    return out;
}

// Each watched body's place at the steps asked: { label: [[x, y, angle] at each] }, and the ropes' C at every step
async function track(name, at) {
    register();
    const last = Math.max(...at);
    const out = { at, bodies: {}, C: [], lambda: [], active: [] };
    await stepping(name, last, i => {
        out.C.push(ropes.map(r => solved(r).C));
        out.lambda.push(ropes.map(r => solved(r).lambda));
        out.active.push(ropes.map(r => solved(r).active));
        if (at.includes(i)) {
            for (const [label, b] of Object.entries(lastWatch)) {
                (out.bodies[label] = out.bodies[label] || []).push([b.position.x, b.position.y, b.angle]);
            }
        }
    });
    return out;
}

const dist = (p, q) => Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2);

// How far a load at rest moves: from the start to step 600, and from step 60 to 660 (after the first second)
export async function rest(name = 'pulley-rest') {
    const t = await track(name, [0, 60, 600, 660]);
    const load = t.bodies.load;
    const cw = t.bodies.cw;
    return {
        'load moved, steps 0 to 600 (px)': load ? dist(load[0], load[2]) : null,
        'load moved, steps 60 to 660 (px)': load ? dist(load[1], load[3]) : null,
        'counterweight moved, steps 60 to 660 (px)': cw ? dist(cw[1], cw[3]) : null,
        'rope C at 660 (px)': r4(t.C[660][0])
    };
}

// How low a still hanging load sits: the rope's overshoot C averaged over steps 240 to 300, and how far the loads
// have dropped since the start; the pull against the weight it holds
export async function hang(name = 'pulley-hang') {
    const t = await track(name, [0, 300]);
    const avg = k => t.C.slice(240, 301).reduce((s, c) => s + c[k], 0) / 61;
    const pullAvg = k => -t.lambda.slice(240, 301).reduce((s, c) => s + c[k], 0) / 61 / G();
    const out = {};
    t.C[0].forEach((_, k) => {
        out[`rope ${k + 1}: C (px)`] = r4(avg(k));
        out[`rope ${k + 1}: pull as a mass held`] = r3(pullAvg(k));
    });
    for (const [label, p] of Object.entries(t.bodies)) out[`${label} dropped (px)`] = r4(p[1][1] - p[0][1]);
    return out;
}

// A snatch: the rope's overshoot at most (px), and when
export async function snatchStretch(name = 'pulley-snatch', steps = 300) {
    const t = await track(name, [0, steps]);
    let most = -Infinity, at = 0;
    t.C.forEach((c, i) => {
        if (c[0] > most) {
            most = c[0];
            at = i;
        }
    });
    return { 'stretch at most (px)': r4(most), 'at step': at, 'C at the end (px)': r4(t.C[steps][0]) };
}

// The load's speed-up over the first steps (px a step², upward positive), from its rise after steps, and the free
// box's fall over them as a speed-up (gravity's, less what the air takes)
async function loadRise(name, steps) {
    const t = await track(name, [0, steps]);
    const rise = t.bodies.load[0][1] - t.bodies.load[1][1];
    const fall = t.bodies.free[1][1] - t.bodies.free[0][1];
    return { accel: (2 * rise) / (steps * steps), free: (2 * fall) / (steps * steps), made: lastMade };
}

// Balance of an n to 1: the load's speed-up with the counterweight at 0.9 and 1.1 of the balancing mass, each times
// what it drives (loadMass + n²·cw), which is n·cw·G − loadMass·G in an ideal pulley (a straight line in cw); the cw
// where that line crosses 0 against loadMass / n. And the balanced scene's drift over 600 steps.
export async function balance(n = 2, steps = 90) {
    const f = [];
    let free = 0;
    for (const ratio of [0.9, 1.1]) {
        const got = await loadRise(variant(n, ratio), steps);
        const made = got.made;
        free = got.free;
        f.push({ cw: made.cwMass, driven: got.accel * (made.loadMass + n * n * made.cwMass), loadMass: made.loadMass });
    }
    const [a, b] = f;
    const cwStar = a.cw - (a.driven * (b.cw - a.cw)) / (b.driven - a.driven);
    const ideal = a.loadMass / n;
    const slope = (b.driven - a.driven) / (b.cw - a.cw); // n·G in an ideal pulley
    const still = await track(`pulley-${n}to1`, [0, 60, 600]);
    const L = still.bodies.load;
    return {
        'counterweight that balances': r4(cwStar),
        'it should be': r4(ideal),
        'off by (%)': r3((100 * (cwStar - ideal)) / ideal),
        'slope against n × a free fall (%)': r3((100 * slope) / (n * free)),
        'balanced load moved, steps 60 to 600 (px)': r4(dist(L[1], L[2])),
        'balanced rope C at 600 (px)': r4(still.C[600][0])
    };
}

// The heavy side's speed-up against an ideal Atwood machine's g(m1 − m2)/(m1 + m2), over the first steps, g being
// what a free box beside it falls at (gravity's, less what the air takes)
export async function atwood(steps = 60) {
    const t = await track('pulley-atwood', [0, steps]);
    const fall = t.bodies.heavy[1][1] - t.bodies.heavy[0][1];
    const accel = (2 * fall) / (steps * steps);
    const free = (2 * (t.bodies.free[1][1] - t.bodies.free[0][1])) / (steps * steps);
    const ideal = (free * 1.8) / 18.2;
    return { 'speed-up (px/step²)': r4(accel), 'free fall (px/step²)': r4(free), 'gravity (px/step²)': r4(G()), 'against ideal (%)': r3((100 * accel) / ideal) };
}

// The two ropes' pulls on one load, and the load's sag and turn
export async function twoRopes(name = 'pulley-two-ropes') {
    const h = await hang(name);
    const t = await track(name, [0, 600]);
    const L = t.bodies.load;
    return { ...h, 'load moved, steps 0 to 600 (px)': r4(dist(L[0], L[1])), 'load turned (rad)': L[1][2] - L[0][2] };
}

// A swinging load: the rope's overshoot over the swing, and the steps at which the number of wheels it touches changed:
// [step, wheels, C the step before, C at it] (a jump in C there would be the change of wheels moving the path's length)
export async function swing(name = 'pulley-swing', steps = 900) {
    const t = await track(name, [0, steps]);
    const changes = [];
    let lifts = 0, catches = 0, most = -Infinity, least = Infinity;
    for (let i = 2; i < t.active.length; i++) {
        if (t.active[i][0] !== t.active[i - 1][0]) changes.push([i - 1, t.active[i][0], r4(t.C[i - 1][0]), r4(t.C[i][0])]);
        const a = t.active[i][0], b = t.active[i - 1][0];
        if (a < b) lifts++;
        if (a > b) catches++;
        const c = t.C[i][0];
        if (c > most) most = c;
        if (c < least) least = c;
    }
    return { 'C at most (px)': r4(most), 'C at least (px)': r4(least), 'wheels touched (step, how many)': changes, 'lifted off': lifts, 'caught': catches };
}

// The plank tied by one end: where it hangs, and the rope's overshoot
export async function plank(name = 'pulley-plank', steps = 900) {
    const t = await track(name, [0, steps]);
    let most = -Infinity;
    t.C.forEach(c => (most = Math.max(most, c[0])));
    const p = t.bodies.plank;
    return { 'plank angle at the end (rad)': r4(p[1][2]), 'C at most (px)': r4(most), 'C at the end (px)': r4(t.C[steps][0]) };
}

// The tray: how far the crates moved on it (each against the tray), its tilt, the ropes' overshoot
export async function tray(name = 'pulley-tray', steps = 600) {
    const t = await track(name, [0, steps]);
    const T = t.bodies.tray;
    const out = { 'tray rose (px)': r3(T[0][1] - T[1][1]), 'tray tilt at the end (rad)': r4(T[1][2]) };
    for (const k of ['left', 'middle', 'right']) {
        const c = t.bodies[k];
        out[`${k} crate slid on it (px)`] = r3(Math.abs((c[1][0] - T[1][0]) - (c[0][0] - T[0][0])));
    }
    [0, 1].forEach(k => {
        let most = -Infinity;
        t.C.forEach(c => (most = Math.max(most, c[k])));
        out[`rope ${k + 1}: C at most (px)`] = r4(most);
    });
    return out;
}

// The table drag: how far the crate went and whether the rope stayed taut
export async function table(name = 'pulley-table', steps = 120) {
    const t = await track(name, [0, steps]);
    const c = t.bodies.crate;
    let most = -Infinity, least = Infinity;
    t.C.forEach(x => {
        most = Math.max(most, x[0]);
        least = Math.min(least, x[0]);
    });
    return { 'crate moved (px)': r3(c[1][0] - c[0][0]), 'C at most (px)': r4(most), 'C at least (px)': r4(least) };
}

// Stage 0's gate, scene by scene
export async function gate() {
    const out = {};
    out.rest = await rest();
    out.hang = await hang();
    out.snatch = await snatchStretch('pulley-snatch');
    out['snatch to a fixed point'] = await snatchStretch('pulley-snatch-fixed');
    out['2 to 1'] = await balance(2);
    out['4 to 1'] = await balance(4);
    out.atwood = await atwood();
    out['two ropes'] = await twoRopes();
    out.swing = await swing();
    out.plank = await plank();
    out.tray = await tray();
    out.table = await table();
    out['two runs equal'] = (await repeats()).length === 0;
    return out;
}

// Every scene run twice: the scenes whose two runs differ ([] is right)
export async function repeats(list = names(), seconds = SECONDS) {
    const a = await fire.fingerprints(list, seconds);
    const b = await fire.fingerprints(list, seconds);
    return list.filter(n => a[n] !== b[n]);
}

// ---- Stage 1: the rope in the world ---------------------------------------------------------------------------
const pulleyJoints = () => ropesNow().length;
const describe = c => {
    const path = pulleyPath(c);
    return { length: r4(c.length), path: path ? r4(path.length) : null, wheels: c.via.length, wheelsInWorld: c.via.every(w => !!w._b2) };
};

// What a save and load, the eraser, Rewind, a copy, and Undo and Redo do to a rope: each line says what it found
export async function inWorld() {
    const out = {};
    // A save, loaded again: the rope over the loaded wheels, as long as it was, the riding wheel pinned to the load
    let before = null;
    await stepping('pulley-save', 62, i => {
        if (i === 60) before = ropesNow().map(describe);
        if (i === 61) {
            const now = ropesNow();
            out['save: ropes before, after'] = [before, now.map(describe)];
            out['save: over wheel bodies of the loaded scene'] = now.every(c => c.via.every(w => w.customMeta.pulleyWheel && !!w._b2));
            out['save: the load\'s wheel finds the load'] = now.map(c => c._rope && c._rope.wheels.map(w => (w.on ? w.on.mass : null)));
        }
    });
    // The eraser at the load's wheel: the wheel, its pin and the rope go
    let counts = {};
    await stepping('pulley-erase', 61, i => {
        if (i === 60 || i === 61) {
            counts[i] = {
                ropes: pulleyJoints(),
                wheels: Composite.allBodies(world).filter(b => b.customMeta && b.customMeta.pulleyWheel).length,
                pins: Composite.allConstraints(world).filter(c => c.customMeta && c.customMeta.wheelPin).length
            };
        }
    });
    out['erase: ropes, wheels, pins before and after'] = counts;
    // A weight eaten and brought back by Rewind
    counts = {};
    await stepping('pulley-rewind', 200, i => {
        if ([60, 61, 120, 121, 200].includes(i)) {
            const light = Composite.allBodies(world).filter(b => !b.isStatic && Math.abs(b.mass - 8.2) < 1e-9).length;
            const r = ropesNow()[0];
            counts[i] = { ropes: pulleyJoints(), light, C: r && r._rope ? r4(r._rope.C) : null };
        }
    });
    out['rewind: ropes, light weight, C at steps'] = counts;
    // A copy: two ropes, the copy over wheels of its own, as long as the first
    await stepping('pulley-paste', 31, i => {
        if (i === 31) {
            const [a, b] = ropesNow();
            out['paste: ropes'] = ropesNow().map(describe);
            out['paste: the copy over wheels of its own'] = !!b && b.via.every(w => !a.via.includes(w));
        }
    });
    // A copy of part of it (the fixed wheel left out): no rope
    await fire.build('pulley-save');
    try {
        const all = Composite.allBodies(world).filter(b => !b.customMeta.isArenaBound);
        const parts = serializeParts(all.filter(b => !(b.customMeta.pulleyWheel && b.isStatic)));
        out['copy without a wheel: ropes copied'] = parts.constraints.filter(c => c.via).length;
        out['copy of all: ropes copied, wheels as indexes'] = serializeParts(all).constraints.filter(c => c.via).map(c => c.via);
    } finally {
        fire.done();
    }
    // Undo and Redo of Select's delete of a wheel, then of a tied body
    await fire.build('pulley-hang');
    try {
        const c = ropesNow()[0];
        const w = c.via[0];
        const tied = c.bodyB;
        const steps = [];
        const note = what => steps.push([what, pulleyJoints(), !!w._b2, !!tied._b2]);
        note('start');
        removeBodies([w]);
        note('wheel deleted');
        undoLastAction();
        note('undone');
        redoLastAction();
        note('redone');
        undoLastAction();
        removeBodies([tied]);
        note('tied body deleted');
        undoLastAction();
        note('undone');
        fire.step(30);
        note('30 steps on');
        out['undo: [what, ropes, wheel in, tied body in]'] = steps;
        out['undo: the rope after it all'] = describe(ropesNow()[0]);
    } finally {
        fire.done();
    }
    return out;
}

// ---- The lab's own baseline --------------------------------------------------------------------------------
const taken = {};

export async function takeBaseline(list = names(), seconds = SECONDS) {
    register();
    Object.assign(taken, await fire.fingerprints(list, seconds));
    return Object.keys(taken).length;
}

export async function saveBaseline() {
    await fetch(`/__out/${BASELINE_FILE}`, { method: 'POST', body: JSON.stringify({ seconds: SECONDS, scenes: taken }, null, 1) });
    return Object.keys(taken).length;
}

// The scenes that no longer run as in the baseline ([] is right)
export async function check(list = null) {
    register();
    const res = await fetch(`/__lab/${BASELINE_FILE}`, { cache: 'reload' });
    if (!res.ok) throw new Error(`No ${BASELINE_FILE} yet: takeBaseline() and saveBaseline() first`);
    const baseline = await res.json();
    const all = list || Object.keys(baseline.scenes);
    const now = await fire.fingerprints(all, baseline.seconds);
    return all.filter(n => now[n] !== baseline.scenes[n]);
}

// The fingerprints now, to compare by hand (on another device, say)
export async function fingerprints(list = names(), seconds = SECONDS) {
    return fire.fingerprints(list, seconds);
}

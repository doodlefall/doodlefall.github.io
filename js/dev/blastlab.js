// A test bench for blasts (docs/tnt-blast.md, stage 0). The game doesn't load this module: import it from the
// console on the Sandbox screen of http://localhost:8137/ (dev/serve.py),
//     const lab = await import('/js/dev/blastlab.js');
//     lab.scenes();                              // the scene names
//     lab.build('mat-glass'); lab.step(60); lab.frame();    // build one and step it by hand
//     const r = lab.run('mat-glass');            // what each watched body did
//     lab.report();                              // a compact line a scene
//     await lab.saveReport('before');            // every scene, into dev/lab/blast-before.json
//     lab.done();                                // an empty sandbox again
// Every scene is built in an emptied world with body ids, and the physics' own random numbers started over, as in
// firelab.js, so it repeats. The charge goes off (or the bomb comes down) in the first step.
//
// mat-*: one 36 px block of TNT in the middle of an empty world with no gravity, and pieces of one material at 40 to
//   400 px from its edge (to their near face), each turned to face it, on a golden-angle spiral so none lies behind
//   another. For each: the step it broke, popped or went off (null: it didn't), how far it moved in a second and its
//   top speed (px a step), whole.
// shelter: on the floor, a fixed stone wall 60 px to the right of the charge with glass panes behind it, and the same panes
//   on the left with nothing in front: what the wall saves.
// pipe: TNT closed in a fixed stone pipe, open at one end, a stone ball in front of it: how fast the ball leaves.
//   pipe-none: the same with no pipe. shelter-rubber: shelter with a rubber wall.
// chain: ten blocks of TNT in a row on the floor, 30 px apart, the first lit: when each goes off.
// pile: three blocks of TNT in a heap of 300 blocks: ms a physics step after, and the most bodies at once.
// bomb: the bomb tool on a wooden tower, at the bomb's settings as they are.
import { Body, Composite, Constraint, Engine, engine, setNextId, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { physicsStep } from '../loop.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { MATERIALS, applyMaterial, lightFuseOf } from '../physics/materials.js';
import { seedPhysicsRandom } from '../physics/random.js';
import { stopMenuDemo } from '../scene/demo.js';
import { clearCanvas } from '../scene/editing.js';
import { applyGravityDirection, setGravityState } from '../scene/simulation.js';
import { detonateBomb } from '../toys/bomb.js';
import { frame } from './holelab.js';

export { frame };

const FIRST_ID = 1000000;
const STEP_MS = 1000 / 60;
const SEED = 20261214;
const FLOOR = 894; // the top of the arena floor
const MID = { x: 800, y: 450 };
const TNT = 36;
const DISTANCES = [40, 60, 80, 100, 110, 120, 150, 180, 200, 250, 300, 350, 400];
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const STEPS = 60; // a second after the blast
const PLAIN = '#38bdf8';

// ---- Building ------------------------------------------------------------------------------------------
const colorOf = m => (m && MATERIALS[m] ? MATERIALS[m].color : PLAIN);

function box(x, y, w, h, material = null, fixed = false, angle = 0) {
    const body = createPrimitiveShape('rectangle', x, y, w, h, colorOf(material), fixed);
    if (angle) Body.setAngle(body, angle);
    if (material) applyMaterial(body, material);
    worldAdd(body);
    return body;
}

function ball(x, y, r, material) {
    const body = createPrimitiveShape('circle', x, y, r * 2, r * 2, colorOf(material));
    applyMaterial(body, material);
    worldAdd(body);
    return body;
}

// The pieces for a mat-* scene: thick x long, each facing the charge at MID
function fan(material, thick = 12, long = 48) {
    const watch = {};
    DISTANCES.forEach((d, i) => {
        const a = i * GOLDEN;
        const r = TNT / 2 + d + thick / 2;
        const b = box(MID.x + Math.cos(a) * r, MID.y + Math.sin(a) * r, thick, long, material, false, a);
        watch[`${d}`] = b;
    });
    return watch;
}

function charge(x, y, size = TNT) {
    const b = box(x, y, size, size, 'tnt');
    return b;
}

// What each scene builds: { gravity, watch: { name: body }, go(): sets it off, tnt: [bodies] (chain) }
const MAT_SCENES = {
    glass: ['glass'], ice: ['ice'], charcoal: ['charcoal'], paper: ['paper'], wood: ['wood'], 'wood-log': ['wood', 30],
    coal: ['coal'], stone: ['stone'], 'stone-block': ['stone', 40, 40], metal: ['metal'], 'metal-thin': ['metal', 8], 'metal-thick': ['metal', 24],
    rubber: ['rubber'], balloon: ['balloon', 30, 30], tnt: ['tnt', TNT, TNT], plain: [null]
};

export const SCENES = {};
for (const [name, [material, thick, long]] of Object.entries(MAT_SCENES)) {
    SCENES[`mat-${name}`] = () => {
        const t = charge(MID.x, MID.y);
        return { gravity: false, watch: fan(material, thick, long), go: () => lightFuseOf(t, 1) };
    };
}

SCENES.shelter = () => {
    const x = 800;
    const t = charge(x, FLOOR - TNT / 2);
    const watch = { wall: box(x + TNT / 2 + 60 + 20, FLOOR - 80, 40, 160, 'stone', true) };
    [120, 200, 280].forEach(d => {
        watch[`behind-${d}`] = box(x + TNT / 2 + d + 6, FLOOR - 40, 12, 80, 'glass');
        watch[`open-${d}`] = box(x - TNT / 2 - d - 6, FLOOR - 40, 12, 80, 'glass');
    });
    return { gravity: true, watch, go: () => lightFuseOf(t, 1) };
};

SCENES.pipe = () => {
    const y = MID.y;
    const x0 = 500;
    box(x0 + 150, y - 40, 300, 30, 'stone', true);
    box(x0 + 150, y + 40, 300, 30, 'stone', true);
    box(x0 - 15, y, 30, 110, 'stone', true);
    const t = charge(x0 + 20, y);
    return { gravity: false, watch: { ball: ball(x0 + 70, y, 20, 'stone') }, go: () => lightFuseOf(t, 1) };
};

// The pipe's ball and charge with no pipe: what the pipe adds
SCENES['pipe-none'] = () => {
    const y = MID.y;
    const x0 = 500;
    const t = charge(x0 + 20, y);
    return { gravity: false, watch: { ball: ball(x0 + 70, y, 20, 'stone') }, go: () => lightFuseOf(t, 1) };
};

// shelter with a rubber wall (the blast mat) as thick as the stone one
SCENES['shelter-rubber'] = () => {
    const x = 800;
    const t = charge(x, FLOOR - TNT / 2);
    const watch = { wall: box(x + TNT / 2 + 60 + 20, FLOOR - 80, 40, 160, 'rubber', true) };
    [120, 200, 280].forEach(d => {
        watch[`behind-${d}`] = box(x + TNT / 2 + d + 6, FLOOR - 40, 12, 80, 'glass');
        watch[`open-${d}`] = box(x - TNT / 2 - d - 6, FLOOR - 40, 12, 80, 'glass');
    });
    return { gravity: true, watch, go: () => lightFuseOf(t, 1) };
};

// joints: in no gravity, a rubber block at 60, 100 and 140 px from the charge (on golden-angle rays) held by each kind
// of joint to a fixed stone block 50 px further out: when each lets go (jointsGone, by kind and distance)
SCENES.joints = () => {
    const t = charge(MID.x, MID.y);
    const joints = {};
    let i = 0;
    for (const d of [60, 100, 140]) {
        for (const kind of ['chain', 'spring', 'pin', 'rod', 'weld']) {
            const a = (i++) * GOLDEN;
            const ux = Math.cos(a);
            const uy = Math.sin(a);
            const r = TNT / 2 + d + 10;
            const bodyA = box(MID.x + ux * r, MID.y + uy * r, 20, 20, 'rubber', false, a); // (rubber: it doesn't break)
            const bodyB = box(MID.x + ux * (r + 50), MID.y + uy * (r + 50), 20, 20, 'stone', true, a);
            const c = Constraint.create({
                bodyA, bodyB, pointA: { x: 0, y: 0 }, pointB: { x: 0, y: 0 }, length: 50, stiffness: kind === 'spring' ? 0.05 : 0.9,
                customMeta: { jointType: kind }
            });
            worldAdd(c);
            joints[`${kind}-${d}`] = c;
        }
    }
    return { gravity: false, watch: {}, joints, go: () => lightFuseOf(t, 1) };
};

// contact: in no gravity, things touching the charge (1 px off): a 40 px stone block, an 8 px metal plate, a 30 px log
SCENES.contact = () => {
    const t = charge(MID.x, MID.y);
    const h = TNT / 2 + 1;
    const watch = {
        stone: box(MID.x - h - 20, MID.y, 40, 40, 'stone'),
        metal: box(MID.x + h + 4, MID.y, 8, 60, 'metal'),
        log: box(MID.x, MID.y - h - 15, 80, 30, 'wood')
    };
    return { gravity: false, watch, go: () => lightFuseOf(t, 1) };
};

SCENES.chain = () => {
    const watch = {};
    const list = [];
    for (let i = 0; i < 10; i++) {
        const b = charge(300 + i * (TNT + 30), FLOOR - TNT / 2);
        watch[`tnt-${i}`] = b;
        list.push(b);
    }
    return { gravity: true, watch, go: () => lightFuseOf(list[0], 1) };
};

SCENES.pile = () => {
    const size = 20;
    const kinds = ['wood', 'stone', null, 'glass', 'wood'];
    const tnts = [];
    let n = 0;
    for (let r = 0; r < 12; r++) {
        for (let c = 0; c < 25; c++, n++) {
            const x = 560 + c * size;
            const y = FLOOR - size / 2 - r * size;
            if ((r === 2 && c === 6) || (r === 5 && c === 12) || (r === 8 && c === 18)) tnts.push(box(x, y, size, size, 'tnt'));
            else box(x, y, size, size, kinds[n % kinds.length]);
        }
    }
    return { gravity: true, watch: {}, go: () => tnts.forEach(t => lightFuseOf(t, 1)), timed: true };
};

SCENES.bomb = () => {
    const x = 800;
    const watch = {};
    for (let r = 0; r < 6; r++) {
        watch[`left-${r}`] = box(x - 40, FLOOR - 40 - r * 92, 12, 80, 'wood');
        watch[`right-${r}`] = box(x + 40, FLOOR - 40 - r * 92, 12, 80, 'wood');
        watch[`floor-${r}`] = box(x, FLOOR - 86 - r * 92, 100, 12, 'wood');
    }
    return { gravity: true, watch, go: () => detonateBomb({ x: x - 120, y: FLOOR - 60 }), bomb: { power: state.bombPower, brush: state.brushSize } };
};

export function scenes() {
    return Object.keys(SCENES);
}

// ---- Running -------------------------------------------------------------------------------------------
let current = null;

function emptyWorld() {
    state.menuPaused = true;
    setNextId(FIRST_ID);
    state.nextCollisionGroup = -1;
    state.floorEnabled = true;
    clearCanvas(true);
    Engine.update(engine, STEP_MS); // the last scene's contacts are forgotten
    state.stepCounter = 0;
    state.gravityDir = 'down';
    state.shake = 0;
}

export function build(name) {
    const make = SCENES[name];
    if (!make) throw new Error(`No such scene: ${name}. There are: ${scenes().join(', ')}`);
    stopMenuDemo();
    seedPhysicsRandom(SEED);
    emptyWorld();
    const made = make();
    setGravityState(true, true);
    applyGravityDirection(made.gravity ? 'down' : 'zero', false, true); // (gravity off would pause the world)
    const watch = Object.entries(made.watch).map(([key, b]) => ({ key, b, from: { x: b.position.x, y: b.position.y }, broke: null, top: 0 }));
    current = { name, made, watch, steps: 0, went: false, ms: [], most: 0, jointsGone: {} };
    return { scene: name, watch: watch.map(w => w.key) };
}

export function step(n = 1) {
    for (let i = 0; i < n; i++) stepOnce();
}

function stepOnce() {
    const c = current;
    if (!c) return physicsStep();
    if (!c.went) {
        c.made.go();
        c.went = true;
    }
    const t0 = performance.now();
    physicsStep();
    c.ms.push(performance.now() - t0);
    c.steps++;
    c.most = Math.max(c.most, Composite.allBodies(world).length);
    if (c.made.joints) {
        const live = new Set(Composite.allConstraints(world));
        for (const [k, j] of Object.entries(c.made.joints)) if (!live.has(j) && !(k in c.jointsGone)) c.jointsGone[k] = c.steps;
    }
    for (const w of c.watch) {
        if (w.broke !== null) continue;
        if (w.b.customMeta.consumed) {
            w.broke = c.steps;
            continue;
        }
        w.top = Math.max(w.top, Math.hypot(w.b.velocity.x, w.b.velocity.y));
    }
}

const r1 = x => Math.round(x * 10) / 10;

function results() {
    const c = current;
    const out = { watch: {}, steps: c.steps, mostBodies: c.most };
    for (const w of c.watch) {
        out.watch[w.key] = w.broke !== null
            ? { broke: w.broke }
            : { broke: null, moved: r1(Math.hypot(w.b.position.x - w.from.x, w.b.position.y - w.from.y)), top: r1(w.top) };
    }
    const after = c.ms.slice(1);
    out.msStep = r1(after.reduce((s, x) => s + x, 0) / Math.max(1, after.length) * 10) / 10;
    out.msWorst = r1(Math.max(0, ...after));
    if (c.made.bomb) out.bomb = c.made.bomb;
    if (c.made.joints) out.jointsGone = c.jointsGone;
    return out;
}

// One scene, stepped STEPS (the pile 120) steps; what each watched body did
export function run(name, steps = name === 'pile' ? 120 : STEPS) {
    build(name);
    step(steps);
    return results();
}

// A line a scene: who broke (key@step) and how far the rest moved
function line(name, r) {
    const parts = Object.entries(r.watch).map(([k, w]) => (w.broke !== null ? `${k}✕${w.broke}` : `${k}→${w.moved}`));
    const joints = r.jointsGone ? ` joints gone ${JSON.stringify(r.jointsGone)}` : '';
    return `${name}: ${parts.join(' ')}${joints}  | bodies ${r.mostBodies}, ${r.msStep} ms/step (worst ${r.msWorst})`;
}

export function report(names = scenes()) {
    const out = names.map(n => line(n, run(n)));
    done();
    return out;
}

export async function saveReport(label, names = scenes()) {
    const out = { taken: new Date().toISOString(), scenes: {} };
    for (const n of names) out.scenes[n] = run(n);
    done();
    await fetch(`/__out/blast-${label}.json`, { method: 'POST', body: JSON.stringify(out, null, 1) });
    return Object.entries(out.scenes).map(([n, r]) => line(n, r));
}

// An empty sandbox again, and the physics' random numbers back on Math.random
export function done() {
    current = null;
    seedPhysicsRandom(null);
    clearCanvas(true);
    applyGravityDirection('down', false, true);
    setGravityState(false, true);
}


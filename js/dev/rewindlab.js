// Does Rewind put everything back? (docs/material-framework.md, stage 0.) The game doesn't load this module:
// import it from the console of a started page served by dev/serve.py,
//     const rw = await import('/js/dev/rewindlab.js');
//     await rw.scene('campfire');            // one scene, with an example body for every field that differs
//     const r = await rw.check();            // every fire lab and hole lab scene: { scenes, notRestored, ... }
//     await rw.check(['tyre-tar', 'hole:crates']);   // or those named (a hole lab scene has a colon in its name)
//     await rw.saveReport('stage0');         // the last check(), into dev/lab/rewind-stage0.json
// At each checkpoint of a scene (seconds after its last timed event):
//     1. note everything the bodies, joints, holes and gas hold                    -> before
//     2. restore the newest Rewind snapshot (as Resume does), note everything     -> first
//     3. step M steps, fingerprint
//     4. restore the same snapshot, note everything                               -> second
//     5. step the same M steps, fingerprint
// "Not restored" (notRestored): a field that differs between first and second. Both are the world just after
// restoring the same snapshot, so they should be equal to the last bit; what differs was changed in the M steps and
// not put back. "Changed by the restore" (changedByRestore): a field that differs between before and first, though
// the snapshot is of that very moment. A snapshot keeps positions, angles and speeds as float32, so those six
// are only asked to come back as the float32 of what they were. The continuation (same: do the two fingerprints
// match; apart: how far the bodies ended from where they ended the first time, px) is reported, not asked for:
// Box2D keeps state of its own that a snapshot doesn't hold, so two runs from one snapshot can part. A scene
// that parts although every field came back is listed in unexplained.
// Both runs get the same inputs: the random numbers start again from one seed at each restore, the clock stands
// still, and the fire lab's held torches and step count are put back. M is a multiple of 120, so whatever the
// game does every so many ticks falls on the same steps both times (state.stepCounter itself is not rewound,
// which the check reports like any other field).
import { Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { burningBodies, burningDrops } from '../physics/materials.js';
import { gasTotals } from '../physics/gas.js';
import { seedPhysicsRandom } from '../physics/random.js';
import { menuDemoRunning, startMenuDemo, stopMenuDemo } from '../scene/demo.js';
import { clearCanvas } from '../scene/editing.js';
import { setGravityState } from '../scene/simulation.js';
import { restoreRewindSnapshot } from '../toys/rewind.js';
import * as fire from './firelab.js';
import * as holes from './holelab.js';
import { physicsStep } from '../loop.js';

const SEED = 20240229;
const STOPPED_CLOCK = -1e12; // (as holelab.js: nothing is rationed by the wall clock)
const STEPS_ON = 120; // M
const FIRE_AT = [4, 12, 30]; // checkpoints of a fire scene, seconds after its last event
const HOLE_AT = [2, 5]; // ...of a hole lab scene, seconds from its start
const SCRATCH = new Set(['slot']); // customMeta keys that are a tick's scratch, written afresh each tick

export const status = { scene: null, done: 0, of: 0 };

function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const pause = () => new Promise(done => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => done();
    channel.port2.postMessage(0);
});

// ---- Noting everything ---------------------------------------------------------------------------------
const MOVES = ['x', 'y', 'angle', 'vx', 'vy', 'spin']; // what a snapshot keeps as float32

function hashNumbers(list) {
    const values = Float64Array.from(list);
    const bytes = new Uint8Array(values.buffer);
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
    return `#${list.length}:${(h >>> 0).toString(16)}`;
}

// A value as something that can be compared: numbers, flags and text as they are, lists of numbers as a hash,
// a body or a joint as its id; anything else is left out (undefined)
function plain(v) {
    if (v === null || v === undefined) return undefined;
    const t = typeof v;
    if (t === 'number' || t === 'boolean' || t === 'string') return v;
    if (ArrayBuffer.isView(v)) return hashNumbers(v);
    if (Array.isArray(v)) return v.every(x => typeof x === 'number' || typeof x === 'boolean') ? hashNumbers(v.map(Number)) : undefined;
    if (t === 'object' && typeof v.id === 'number' && (v.parts || v.bodyA !== undefined)) return `id ${v.id}`;
    if (t === 'object' && typeof v.x === 'number' && typeof v.y === 'number') return `${v.x},${v.y}`;
    return undefined;
}

function noteObject(into, prefix, o) {
    for (const k in o) {
        if (SCRATCH.has(k)) continue;
        const v = plain(o[k]);
        if (v !== undefined) into[prefix + k] = v;
    }
}

function noteBody(b) {
    const out = {
        x: b.position.x, y: b.position.y, angle: b.angle, vx: b.velocity.x, vy: b.velocity.y, spin: b.angularVelocity,
        'body.isStatic': b.isStatic, 'body.isSensor': !!b.isSensor, 'body.area': b.area, 'body.mass': b.mass,
        'body.friction': b.friction, 'body.frictionStatic': b.frictionStatic, 'body.restitution': b.restitution,
        'body.frictionAir': b.frictionAir, 'body.timeScale': b.timeScale, 'body.parts': b.parts.length,
        'body.corners': b.parts.reduce((n, p) => n + p.vertices.length, 0),
        'body.cornersAt': Float64Array.from(b.parts.flatMap(p => p.vertices.flatMap(v => [v.x, v.y]))),
        'body.group': b.collisionFilter ? b.collisionFilter.group : 0
    };
    if (b.customMeta) noteObject(out, 'meta.', b.customMeta);
    if (b._grid) {
        out['cells'] = true;
        noteObject(out, 'cells.', b._grid);
    }
    return out;
}

function noteJoint(c) {
    const out = {
        'joint.length': c.length, 'joint.stiffness': c.stiffness, 'joint.damping': c.damping,
        'joint.bodyA': c.bodyA ? c.bodyA.id : 0, 'joint.bodyB': c.bodyB ? c.bodyB.id : 0
    };
    if (c.customMeta) noteObject(out, 'jointMeta.', c.customMeta);
    return out;
}

// Everything, as { bodies: Map id -> fields, joints: Map id -> fields, world: fields, kinds: Map id -> what it is }
function note() {
    const bodies = new Map();
    const kinds = new Map();
    for (const b of Composite.allBodies(world)) {
        bodies.set(b.id, noteBody(b));
        const m = b.customMeta || {};
        kinds.set(b.id, m.material || m.fluidKind || (m.remains ? `remains ${m.remains}` : b.isStatic ? 'fixed' : 'plain'));
    }
    const joints = new Map();
    for (const c of Composite.allConstraints(world)) joints.set(c.id, noteJoint(c));
    const w = {
        'state.stepCounter': state.stepCounter, 'world.burning': burningBodies().size, 'world.burningDrops': burningDrops().size,
        'world.thrusters': state.thrusters.length, 'world.holes': state.attractors.length, 'world.portals': state.portals.length,
        'world.jellies': state.jellyGroups.length,
        // (a wooden rope's fire is kept on its joint, noted with the joint's meta above; a rope it parted leaves the
        // world, which the joints' map notes as gone or new: pulleys' stage 4)
        'world.ropesLit': Composite.allConstraints(world).filter(c => c.customMeta && c.customMeta.ropeLit).length
    };
    const gas = gasTotals();
    for (const k in gas) w[`gas.${k}`] = gas[k];
    state.attractors.forEach((well, i) => noteObject(w, `hole${i}.`, well));
    return { bodies, joints, world: w, kinds };
}

const FLOAT32 = 4e-7; // two float32 steps, as a share of the number
const LAST_BITS = 1e-9; // px, or a share of the number: rounding, not state
const LAST = ' (last bits)';

// How far apart two lists of corners are at most (Infinity when they are not the same corners)
function farthest(a, b) {
    if (!a || !b || a.length !== b.length) return Infinity;
    let d = 0;
    for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
    return d;
}
const EMPTY = { 'meta.shrunk': 1 }; // fields whose empty value is not 0 or false
function blank(field, v) {
    return v === undefined || v === 0 || v === false || v === EMPTY[field];
}

// The fields that differ between two notes: { field: { n, example } }. float32: the six moving numbers of b are
// allowed to be the float32 of a's (a restore of the moment the world is at).
function differences(a, b, float32 = false) {
    const out = {};
    const add = (field, what, id, x, y) => {
        const row = out[field] || (out[field] = { n: 0, example: null });
        row.n++;
        if (!row.example) row.example = { what, id, was: x, now: y };
    };
    // (a field not there yet and one at its empty value are the same: the game reads them as meta.x || 0, and a
    // restore writes the 0. Across a restore of this very moment the six moving numbers may be off by float32's
    // rounding, once for the snapshot and once more for Box2D, which keeps speeds as float32 in px a second.)
    const same = (field, x, y) => Object.is(x, y) || (blank(field, x) && blank(field, y))
        || (float32 && MOVES.includes(field) && Math.abs(x - y) <= FLOAT32 * Math.max(1, Math.abs(x)))
        || (field === 'body.cornersAt' && (float32 || farthest(x, y) === 0)); // (the corners move with the body)
    // A number that is off only in its last bits (a body is moved and turned by the difference from where it
    // was, so where it ends depends on where it came from) is listed apart, as "field (last bits)"
    const named = (field, x, y) => {
        const d = field === 'body.cornersAt' ? farthest(x, y) : typeof x === 'number' && typeof y === 'number' ? Math.abs(x - y) / Math.max(1, Math.abs(x)) : 1;
        return d <= LAST_BITS ? `${field}${LAST}` : field;
    };
    const shown = v => (ArrayBuffer.isView(v) ? hashNumbers(v) : v);
    const maps = (ma, mb, missing) => {
        for (const [id, fa] of ma) {
            const fb = mb.get(id);
            const what = a.kinds.get(id) || b.kinds.get(id) || 'joint';
            if (!fb) {
                add(`${missing} (gone)`, what, id, 'in the world', 'gone');
                continue;
            }
            for (const k in fa) if (!same(k, fa[k], fb[k])) add(named(k, fa[k], fb[k]), what, id, shown(fa[k]), shown(fb[k]));
            for (const k in fb) if (!(k in fa) && !same(k, undefined, fb[k])) add(k, what, id, undefined, shown(fb[k]));
        }
        for (const id of mb.keys()) if (!ma.has(id)) add(`${missing} (new)`, b.kinds.get(id) || 'joint', id, 'not in the world', 'in the world');
    };
    maps(a.bodies, b.bodies, 'body');
    maps(a.joints, b.joints, 'joint');
    for (const k of new Set([...Object.keys(a.world), ...Object.keys(b.world)])) {
        if (!Object.is(a.world[k], b.world[k])) add(k, 'world', 0, a.world[k], b.world[k]);
    }
    return out;
}

// ---- One checkpoint ------------------------------------------------------------------------------------
// The world stands at a checkpoint (an even step, so the newest snapshot is of this moment). step(n) steps it.
// ownStream: the physics has a seeded stream of its own (the fire lab), or draws from Math.random (the hole lab)
function roundTrip(step, mark, putBack, stepsOn, rewindStep, ownStream) {
    const snap = state.history[state.history.length - 1];
    if (!snap) throw new Error('No Rewind snapshot at the checkpoint');
    const stepAt = state.stepCounter;
    const before = note();
    const again = () => {
        const i = state.history.indexOf(snap);
        if (i < 0) throw new Error('The snapshot left the Rewind history: fewer steps on');
        state.history.length = i + 1; // (as resumeFromRewind: the future after it is dropped)
        restoreRewindSnapshot(i);
        if (rewindStep) state.stepCounter = stepAt;
        putBack(mark);
        seedPhysicsRandom(ownStream ? SEED + 1 : null);
        Math.random = seeded(SEED + 2);
    };
    const places = () => {
        const at = new Map();
        for (const b of Composite.allBodies(world)) at.set(b.id, [b.position.x, b.position.y]);
        return at;
    };
    again();
    const first = note();
    step(stepsOn);
    const printA = fire.fingerprint();
    const atA = places();
    again();
    const second = note();
    step(stepsOn);
    const printB = fire.fingerprint();
    const atB = places();
    let apart = 0;
    for (const [id, p] of atA) {
        const q = atB.get(id);
        if (q) apart = Math.max(apart, Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    // (float32 only where the restore moved it: a fixed body is not in a snapshot and stays as it was)
    return {
        changedByRestore: differences(before, first, true),
        notRestored: differences(first, second),
        same: printA === printB,
        bodies: [atA.size, atB.size],
        apart: Math.round(apart * 1e6) / 1e6
    };
}

// ---- Scenes --------------------------------------------------------------------------------------------
async function fireScene(name, opts) {
    const built = await fire.build(name); // (seeds the physics' random numbers, empties the world)
    const last = built.events.reduce((t, e) => Math.max(t, parseFloat(e)), 0);
    const out = [];
    let steps = 0;
    for (const after of opts.fireAt) {
        const target = 2 * Math.round(((last + after) * 60) / 2);
        fire.step(target - steps);
        steps = target;
        const r = roundTrip(n => fire.step(n), fire.harnessMark(), m => fire.harnessRestore(m), opts.stepsOn, opts.rewindStep, true);
        steps += opts.stepsOn; // (the scene goes on from the end of the second run)
        out.push({ at: target / 60, ...r });
        await pause();
    }
    return out;
}

function holeScene(name, opts) {
    seedPhysicsRandom(null);
    holes.buildScene(name);
    const step = n => { for (let i = 0; i < n; i++) physicsStep(); };
    const out = [];
    let steps = 0;
    for (const at of opts.holeAt) {
        const target = at * 60;
        step(target - steps);
        steps = target + opts.stepsOn;
        out.push({ at, ...roundTrip(step, null, () => {}, opts.stepsOn, opts.rewindStep, false) });
    }
    return out;
}

// Runs fn with the page put back afterwards: the saved game and settings, Math.random, the clock, the menu's scene
async function keeping(fn) {
    holes.gameStarted();
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    const was = { paused: state.menuPaused, floor: state.floorEnabled, random: Math.random, demo: menuDemoRunning() };
    if (was.demo) stopMenuDemo();
    state.menuPaused = true;
    performance.now = () => STOPPED_CLOCK;
    try {
        return await fn();
    } finally {
        delete performance.now; // back to the real clock
        Math.random = was.random;
        fire.done();
        state.floorEnabled = was.floor;
        clearCanvas(true);
        state.gravityDir = 'down';
        setGravityState(false, true);
        localStorage.clear();
        Object.keys(kept).forEach(k => localStorage.setItem(k, kept[k]));
        state.menuPaused = was.paused;
        status.scene = null;
        if (was.demo) startMenuDemo();
    }
}

const defaults = opts => ({ stepsOn: STEPS_ON, fireAt: FIRE_AT, holeAt: HOLE_AT, rewindStep: false, ...opts });

async function runScene(name, opts) {
    Math.random = seeded(SEED);
    status.scene = name;
    const points = name.includes(':') ? holeScene(name, opts) : await fireScene(name, opts);
    // A scene's fields are those of any of its checkpoints (the most bodies a field differed on, and an example)
    const merge = key => {
        const out = {};
        for (const p of points) {
            for (const [field, row] of Object.entries(p[key])) {
                if (!out[field] || row.n > out[field].n) out[field] = { n: row.n, at: p.at, example: row.example };
            }
        }
        return out;
    };
    return {
        scene: name,
        notRestored: merge('notRestored'),
        changedByRestore: merge('changedByRestore'),
        same: points.every(p => p.same),
        apart: Math.max(...points.map(p => p.apart)),
        points: points.map(p => ({ at: p.at, same: p.same, bodies: p.bodies, apart: p.apart, notRestored: Object.keys(p.notRestored), changedByRestore: Object.keys(p.changedByRestore) }))
    };
}

// One scene in full: what was not restored, what the restore itself changed (each with how many bodies and one
// example), and how the continuation went at each checkpoint
export async function scene(name, opts = {}) {
    await fire.scenes();
    return keeping(() => runScene(name, defaults(opts)));
}

// Every scene of both labs (or those named). Returns, and keeps for saveReport:
// - scenes, clean (nothing not restored but state.stepCounter and numbers off in their last bits), sameContinuation,
//   unexplained (parted though clean)
// - notRestored, changedByRestore: field -> { scenes: how many, bodies: the most in one scene, in: up to 6 scene names }
// - perScene: each scene's own lists
// state.stepCounter is left out of "clean": it is never rewound, in any scene. So are the "(last bits)" fields.
let last = null;
export async function check(names = null, opts = {}) {
    const o = defaults(opts);
    const fireNames = await fire.scenes();
    const all = names || [...fireNames, ...holes.sceneNames(), ...holes.levelNames()];
    status.of = all.length;
    status.done = 0;
    const perScene = [];
    await keeping(async () => {
        for (const name of all) {
            try {
                perScene.push(await runScene(name, o));
            } catch (e) {
                perScene.push({ scene: name, error: String(e) });
            }
            status.done++;
            await pause();
        }
    });
    const gather = key => {
        const out = {};
        for (const s of perScene) {
            if (s.error) continue;
            for (const [field, row] of Object.entries(s[key])) {
                const g = out[field] || (out[field] = { scenes: 0, bodies: 0, in: [], example: null });
                g.scenes++;
                if (row.n > g.bodies) {
                    g.bodies = row.n;
                    g.example = { scene: s.scene, at: row.at, ...row.example };
                }
                if (g.in.length < 6) g.in.push(s.scene);
            }
        }
        return Object.fromEntries(Object.entries(out).sort((x, y) => y[1].scenes - x[1].scenes));
    };
    const ok = perScene.filter(s => !s.error);
    const cleanOf = s => Object.keys(s.notRestored).every(k => k === 'state.stepCounter' || k.endsWith(LAST));
    last = {
        taken: new Date().toISOString(),
        options: o,
        scenes: perScene.length,
        errors: perScene.filter(s => s.error).map(s => `${s.scene}: ${s.error}`),
        clean: ok.filter(cleanOf).length,
        sameContinuation: ok.filter(s => s.same).length,
        unexplained: ok.filter(s => !s.same && cleanOf(s)).map(s => s.scene),
        notRestored: gather('notRestored'),
        changedByRestore: gather('changedByRestore'),
        perScene: ok.map(s => ({ scene: s.scene, same: s.same, apart: s.apart, notRestored: Object.keys(s.notRestored), changedByRestore: Object.keys(s.changedByRestore) }))
    };
    return last;
}

// The last check(), written to dev/lab/rewind-<label>.json
export async function saveReport(label) {
    if (!last) throw new Error('check() first');
    await fetch(`/__out/rewind-${label}.json`, { method: 'POST', body: JSON.stringify(last, null, 1) });
    return `dev/lab/rewind-${label}.json`;
}

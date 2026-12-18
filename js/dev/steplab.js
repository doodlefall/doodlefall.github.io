// Where a physics step's time goes, pass by pass (docs/material-framework.md, stage 5). The game doesn't load this
// module: import it from the console in a started game, served by dev/serve.py (which lets the page use the JS
// Self-Profiling API):
//     const sl = await import('/js/dev/steplab.js');
//     await sl.passes('inferno');                // ms a step by pass, timed directly: a Benchmarks scene (avalanche,
//                                                // flood, ropes, inferno) or a fire lab scene
//     await sl.passes('pile-lava', { at: 1200 }); // built and stepped `at` steps first, then measured
//     await sl.split('pile-lava', { at: 1200, steps: 2400 }); // what is inside the passes, from the profiler
//     await sl.snapshots('inferno');             // what one Rewind snapshot costs, part by part
//     await sl.contactReads('pile-lava');        // the contacts read in place against the bindings' fields: diffs []
//     await sl.turns('pile-lava', { at: 1200 }); // two copies of the code under dev/lab/ stepped in turns
// split() times every step with the clock and Box2D's own parts (box2d/step.js stepTimes), and samples the run with
// the profiler: each sample is put down to the pass physicsStep was in (the function just under it on the stack),
// and, inside the passes named in DEEPER, to the function just under that. Sampling every millisecond, a pass under
// a few hundredths of a ms a step is noise: run more steps for those.
import { build as buildScene } from './drawlab.js';
import * as fire from './firelab.js';
import { physicsStep } from '../loop.js';
import { stepTimes } from '../physics/box2d/step.js';
import { Composite, Engine, engine, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { checkChallengeGoal } from '../challenges/challenge.js';
import { flushAcid } from '../physics/acid.js';
import { steerGrabbed } from '../physics/body-utils.js';
import { processDissolves, soakStep } from '../physics/fluids.js';
import { stepEtch } from '../physics/etch.js';
import { crushCrumbs } from '../physics/fracture.js';
import { stepGas } from '../physics/gas.js';
import { stepBlasts } from '../physics/blast.js';
import { applyBalloonLift, stepMaterials } from '../physics/materials.js';
import { stepSoftBodies } from '../physics/jelly.js';
import { stepMotorsThrustersAndBreakables } from '../physics/mechanisms.js';
import { torchStep } from '../tools/blowtorch.js';
import { applyDispensers } from '../toys/dispensers.js';
import { applyFans } from '../toys/fans.js';
import { applyMagnets } from '../toys/magnets.js';
import { collectConstrainedBodies } from '../toys/common.js';
import { holesAfterStep, holesBeforeStep } from '../toys/holes/core.js';
import { stepPortals } from '../toys/portals.js';
import { REWIND_EVERY_STEPS, recordRewindSnapshot } from '../toys/rewind.js';
import { applyGravityWells, swallowIntoWells } from '../toys/wells.js';

const r3 = x => Math.round(x * 1000) / 1000;
const pause = () => new Promise(done => setTimeout(done, 0));
const PRESETS = ['avalanche', 'flood', 'ropes', 'inferno'];
// The passes whose own parts are split too
const DEEPER = ['stepMaterials', 'update', 'stepWorld', 'stepGas', 'stepMaterialsTick'];

function stepOnce(name, stepper = physicsStep) {
    if (PRESETS.includes(name)) stepper();
    else fire.step(1, stepper);
}

// physicsStep (js/loop.js) pass by pass, each timed: the same calls in the same order. Keep it in step with loop.js
// (sameAsLoop() checks the order by the source text).
export const passTimes = {};
let clock = 0;
function lap(k) {
    const now = performance.now();
    passTimes[k] = (passTimes[k] || 0) + now - clock;
    clock = now;
}
function timedStep(afterEngine = null) {
    clock = performance.now();
    const all = Composite.allBodies(world);
    steerGrabbed();
    holesBeforeStep(all);
    applyGravityWells(all);
    lap('before: grab, holes, wells');
    applyBalloonLift(all);
    lap('applyBalloonLift');
    applyMagnets(all);
    applyFans(all);
    lap('magnets, fans');
    applyDispensers(all);
    lap('applyDispensers');
    torchStep();
    stepMotorsThrustersAndBreakables();
    stepSoftBodies();
    stepBlasts();
    lap('torch, motors, jelly, blasts');
    Engine.update(engine, 1000 / 60);
    lap('Engine.update');
    if (afterEngine) afterEngine();
    if (state.portals.length > 0 || state.attractors.length > 0) {
        const bodies = Composite.allBodies(world);
        const constrained = collectConstrainedBodies();
        if (state.portals.length > 0) stepPortals(bodies, constrained);
        if (state.attractors.length > 0) {
            swallowIntoWells(bodies, constrained);
            holesAfterStep();
        }
    }
    lap('portals, holes after');
    stepMaterials();
    lap('stepMaterials');
    soakStep();
    lap('soakStep');
    crushCrumbs();
    lap('crushCrumbs');
    if (state.pendingDissolve.size > 0) processDissolves();
    flushAcid();
    stepEtch();
    lap('dissolves, acid, etch');
    stepGas();
    lap('stepGas');
    if (state.challenge) checkChallengeGoal();
    if (++state.stepCounter % REWIND_EVERY_STEPS === 0) recordRewindSnapshot();
    lap('goal, Rewind snapshot');
}

// Whether timedStep still makes the same calls in the same order as physicsStep
export async function sameAsLoop() {
    const calls = src => [...src.matchAll(/\b([a-zA-Z]+)\(/g)].map(m => m[1]).filter(n => !['lap', 'if', 'now', 'push'].includes(n));
    const loop = (await (await fetch('/js/loop.js', { cache: 'reload' })).text()).match(/export function physicsStep\(\) \{([\s\S]*?)\n\}/)[1];
    const mine = timedStep.toString();
    return JSON.stringify(calls(loop)) === JSON.stringify(calls(mine).slice(calls(mine).indexOf('allBodies')));
}

// ms a step by pass, timed directly: the scene built and stepped `at` steps, then `steps` steps measured in `rounds`
// rounds; for each pass the lowest and highest of the rounds. Box2D's parts (box2d/step.js) the same way.
export async function passes(name, { at = 600, steps = 300, rounds = 3 } = {}) {
    await buildScene(name, at);
    const per = [];
    for (let r = 0; r < rounds; r++) {
        for (const k in passTimes) delete passTimes[k];
        for (const k in stepTimes) if (k !== 'on') stepTimes[k] = 0;
        stepTimes.on = true;
        const t = performance.now();
        try {
            for (let i = 0; i < steps; i++) {
                stepOnce(name, timedStep);
                if (i % 60 === 59) await pause();
            }
        } finally {
            stepTimes.on = false;
        }
        const row = { step: (performance.now() - t) / steps };
        for (const k in passTimes) row[k] = passTimes[k] / steps;
        for (const k of ['passIn', 'step', 'writeBack', 'joints', 'contacts']) row['box2d.' + k] = stepTimes[k] / steps;
        per.push(row);
    }
    const bodies = Composite.allBodies(world).length;
    if (!PRESETS.includes(name)) fire.done();
    const out = { scene: name, bodies };
    for (const k of Object.keys(per[0])) {
        const v = per.map(p => p[k]).sort((a, b) => a - b);
        out[k] = v.length > 1 ? `${r3(v[0])}–${r3(v[v.length - 1])}` : r3(v[0]);
    }
    return out;
}

// Each sample's stack from the root down, as function names
function stackOf(trace, id) {
    const names = [];
    while (id !== undefined) {
        const s = trace.stacks[id];
        names.push(trace.frames[s.frameId].name || '(anon)');
        id = s.parentId;
    }
    return names.reverse();
}

export async function split(name, { at = 600, steps = 600, interval = 1 } = {}) {
    await buildScene(name, at);
    for (const k in stepTimes) if (k !== 'on') stepTimes[k] = 0;
    const windows = [];
    const profiler = typeof Profiler === 'function' ? new Profiler({ sampleInterval: interval, maxBufferSize: 1e6 }) : null;
    let total = 0;
    stepTimes.on = true;
    try {
        for (let i = 0; i < steps; i++) {
            const t0 = performance.now();
            stepOnce(name);
            const t1 = performance.now();
            total += t1 - t0;
            windows.push([t0, t1]);
            if (i % 60 === 59) await pause();
        }
    } finally {
        stepTimes.on = false;
    }
    const trace = profiler ? await profiler.stop() : null;
    const bodies = Composite.allBodies(world).length;
    if (!PRESETS.includes(name)) fire.done();
    const box2d = {};
    for (const k in stepTimes) if (k !== 'on' && k !== 'steps') box2d[k] = r3(stepTimes[k] / steps);
    const out = { scene: name, bodies, step: r3(total / steps), box2d, passes: {}, inside: {} };
    if (!trace || trace.samples.length < 2) return out;
    const samples = trace.samples;
    const ms = (samples[samples.length - 1].timestamp - samples[0].timestamp) / (samples.length - 1);
    const passes = {};
    const inside = {};
    let w = 0, counted = 0;
    for (const s of samples) {
        while (w < windows.length && windows[w][1] < s.timestamp) w++;
        if (w >= windows.length || windows[w][0] > s.timestamp || s.stackId === undefined) continue;
        counted++;
        const names = stackOf(trace, s.stackId);
        const at = names.indexOf('physicsStep');
        const pass = at < 0 ? '(outside physicsStep)' : names[at + 1] || '(physicsStep itself)';
        passes[pass] = (passes[pass] || 0) + ms;
        for (const parent of DEEPER) {
            const p = names.indexOf(parent, at < 0 ? 0 : at);
            if (p < 0) continue;
            const child = names[p + 1] || '(itself)';
            const bucket = inside[parent] || (inside[parent] = {});
            bucket[child] = (bucket[child] || 0) + ms;
        }
        // Reading contacts through the game's own passes (box2d/contacts.js), wherever it is called from
        for (const fn of ['readManifold', 'fetchContact', 'eachBox2DContact', 'readContactEvents', 'fireImpacts']) {
            if (names.includes(fn)) {
                const bucket = inside.contacts || (inside.contacts = {});
                bucket[fn] = (bucket[fn] || 0) + ms;
            }
        }
    }
    const perStep = o => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r3(v / steps)]));
    out.passes = perStep(passes);
    for (const k in inside) out.inside[k] = perStep(inside[k]);
    out.sampled = r3((counted * ms) / steps);
    out.msPerSample = r3(ms);
    return out;
}

// What a Rewind snapshot costs in the scene as it stands after `at` steps: the whole of recordRewindSnapshot and each
// part of it, ms a snapshot (a snapshot is taken every second step), the median of `rounds` rounds of `reps` calls
async function snapshotParts(reps, rounds) {
    const rw = await import('../toys/rewind.js');
    const parts = {
        whole: rw.recordRewindSnapshot,
        material: (await import('../physics/materials.js')).materialSnapshot,
        blast: (await import('../physics/blast.js')).blastSnapshot,
        wells: (await import('../toys/holes/core.js')).wellSnapshot,
        fixed: (await import('../toys/holes/ground.js')).fixedSwapMark,
        acid: (await import('../physics/acid.js')).acidSnapshot,
        gas: (await import('../physics/gas.js')).gasSnapshot,
        dispensers: (await import('../toys/dispensers.js')).dispenserSnapshot
    };
    const kept = state.history.slice();
    const out = {};
    try {
        for (const [k, fn] of Object.entries(parts)) {
            const times = [];
            for (let r = 0; r < rounds; r++) {
                const t = performance.now();
                for (let i = 0; i < reps; i++) fn();
                times.push((performance.now() - t) / reps);
            }
            times.sort((a, b) => a - b);
            out[k] = r3(times[Math.floor(rounds / 2)]);
        }
    } finally {
        state.history = kept;
    }
    out.motion = r3(out.whole - Object.entries(out).filter(([k]) => k !== 'whole').reduce((s, [, v]) => s + v, 0));
    return out;
}

export async function snapshots(name, { at = 640, reps = 60, rounds = 9 } = {}) {
    await buildScene(name, at);
    const out = { scene: name, bodies: Composite.allBodies(world).length, history: state.history.length, ...(await snapshotParts(reps, rounds)) };
    // What the history holds, MB: the moving numbers and the material rows
    let motion = 0, material = 0;
    for (const s of state.history) {
        motion += s.data.byteLength;
        if (s.mat) material += s.mat.values.byteLength + s.mat.left.byteLength + (s.mat.rowOf ? s.mat.rowOf.byteLength : 0);
    }
    out.mb = { motion: r3(motion / 1e6), material: r3(material / 1e6) };
    if (!PRESETS.includes(name)) fire.done();
    return out;
}

// The contacts the game reads from memory (box2d/contacts.js) against the same read the old way, through the
// bindings' fields: after every step of the scene, the list of touching things (each contact's id, bodies and parts,
// in order) against a shadow list kept from the events read field by field, and every contact's manifold (depth,
// point, normal) against one read by GetPoint, bit for bit. Returns the first differences ([] is right).
export async function contactReads(name, { at = 300, steps = 600 } = {}) {
    const { box2d: B } = await import('../physics/box2d/load.js');
    const { b2 } = await import('../physics/box2d/world.js');
    const { eachBox2DContact, manifoldOf } = await import('../physics/box2d/contacts.js');
    await buildScene(name, at);
    // The shadow: built from the events since the scene was built, the old way
    const shadow = new Map();
    eachBox2DContact((a, b, c) => {
        if (!c.sensor) shadow.set(c.entry.id.index1, { ...c.entry });
    });
    const diffs = [];
    const note = d => { if (diffs.length < 20) diffs.push(d); };
    let contacts = 0, events = 0;
    // (read when the game reads them, straight after Box2D's step: the passes after it can take bodies out, which
    // adds end events)
    const readShadow = () => {
        const ev = B.b2World_GetContactEvents(b2.world);
        for (let j = 0; j < ev.endCount; j++) {
            const id = ev.GetEndEvent(j).contactId; // (an end event is a plain object; a begin event a copy to delete)
            const e = shadow.get(id.index1);
            if (e && e.gen === id.generation) shadow.delete(id.index1);
            events++;
        }
        for (let j = 0; j < ev.beginCount; j++) {
            const event = ev.GetBeginEvent(j);
            const shapeA = event.shapeIdA, shapeB = event.shapeIdB, id = event.contactId;
            event.delete();
            events++;
            const a = b2.shapeOwner[shapeA.index1], b = b2.shapeOwner[shapeB.index1];
            if (!a || !b) continue;
            shadow.set(id.index1, { gen: id.generation, id, a, b, recA: a._b2, recB: b._b2, partA: b2.shapePart[shapeA.index1], partB: b2.shapePart[shapeB.index1] });
        }
        ev.delete();
    };
    for (let i = 0; i < steps && diffs.length < 20; i++) {
        stepOnce(name, () => timedStep(readShadow));
        const game = [];
        eachBox2DContact((a, b, c) => { if (!c.sensor) game.push(c.entry); });
        const mine = [...shadow.values()].filter(e => e.a._b2 === e.recA && e.b._b2 === e.recB);
        for (const e of [...shadow.values()]) if (!(e.a._b2 === e.recA && e.b._b2 === e.recB)) shadow.delete(e.id.index1);
        if (game.length !== mine.length) note({ step: i, what: 'count', game: game.length, old: mine.length });
        for (let j = 0; j < Math.min(game.length, mine.length); j++) {
            const g = game[j], o = mine[j];
            contacts++;
            for (const k of ['gen', 'a', 'b', 'recA', 'recB', 'partA', 'partB']) if (g[k] !== o[k]) note({ step: i, at: j, what: k });
            for (const k of ['index1', 'world0', 'padding', 'generation']) if (g.id[k] !== o.id[k]) note({ step: i, at: j, what: 'id.' + k, game: g.id[k], old: o.id[k] });
            const now = manifoldOf(g);
            const old = { depth: 0, point: null, normal: { x: 0, y: 0 } };
            if (B.b2Contact_IsValid(o.id)) {
                const data = B.b2Contact_GetData(o.id);
                const m = data.manifold;
                old.normal = { x: m.normal.x, y: m.normal.y };
                for (let q = 0; q < m.pointCount; q++) {
                    const p = m.GetPoint(q);
                    if (-p.separation > old.depth) old.depth = -p.separation;
                    if (q === 0) old.point = { x: o.a.position.x + p.anchorA.x, y: o.a.position.y + p.anchorA.y };
                    p.delete();
                }
                data.delete();
            }
            const same = Object.is(now.depth, old.depth) && Object.is(now.normal.x, old.normal.x) && Object.is(now.normal.y, old.normal.y) &&
                (now.point === null ? old.point === null : old.point !== null && Object.is(now.point.x, old.point.x) && Object.is(now.point.y, old.point.y));
            if (!same) note({ step: i, at: j, what: 'manifold', now, old });
        }
        if (i % 60 === 59) await pause();
    }
    if (!PRESETS.includes(name)) fire.done();
    return { scene: name, steps, contacts, events, diffs };
}

// ---- Old and new code in turns, in one tab --------------------------------------------------------------------
// Two copies of the code (each its js/, vendor/ and levels/ under dev/lab/<name>/), the same scene built in each, then
// stepped in turns, `chunk` steps at a time, `rounds` rounds: ms a step and Box2D's parts for each copy, the lowest
// and highest of the rounds. A copy is only imported, so it runs as a game that wasn't started (no fuels, gas or
// impact rules: holelab.js gameStarted()); both copies alike.
export async function prepare(name, at) {
    await buildScene(name, at);
}

export function timeSteps(name, n) {
    for (const k in stepTimes) if (k !== 'on') stepTimes[k] = 0;
    stepTimes.on = true;
    const t = performance.now();
    try {
        for (let i = 0; i < n; i++) stepOnce(name);
    } finally {
        stepTimes.on = false;
    }
    const row = { ms: (performance.now() - t) / n };
    for (const k of ['passIn', 'step', 'writeBack', 'joints', 'contacts']) row['box2d.' + k] = stepTimes[k] / n;
    row.contactPass = contactPass();
    return row;
}

// One walk over every contact with its depth and point read (what the game's pair pass reads, at most), ms
async function contactsModule() {
    return import('../physics/contacts.js');
}
let eachContactFn = null;
contactsModule().then(m => { eachContactFn = m.eachContact; });
function contactPass() {
    let sum = 0;
    const t = performance.now();
    eachContactFn((a, b, c) => {
        sum += c.depth;
        const p = c.point;
        if (p) sum += p.x;
    });
    return performance.now() - t + (sum === 0.5 ? 1e-9 : 0);
}

export async function turns(name, { copies = ['/dev/lab/s5old', '/dev/lab/s5new'], at = 600, chunk = 60, rounds = 6 } = {}) {
    const labs = [];
    for (const c of copies) labs.push(await import(`${c}/js/dev/steplab.js`));
    for (const lab of labs) await lab.prepare(name, at);
    const rows = labs.map(() => []);
    for (let r = 0; r < rounds; r++) {
        for (let i = 0; i < labs.length; i++) {
            rows[i].push(labs[i].timeSteps(name, chunk));
            await pause();
        }
    }
    const out = { scene: name };
    copies.forEach((c, i) => {
        const o = {};
        for (const k of Object.keys(rows[i][0])) {
            const v = rows[i].map(x => x[k]).sort((a, b) => a - b);
            o[k] = `${r3(v[0])}–${r3(v[v.length - 1])}`;
        }
        out[c.split('/').pop()] = o;
    });
    return out;
}

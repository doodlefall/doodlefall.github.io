// The liquid lab's runner: builds a scene (scenes.js) for the particle solver (solver.js) and steps and times it.
// It imports nothing from the game, so it runs on /dev/liquidlab.html, from the game's console and under Node:
//     const lab = await import('/js/dev/liquidlab/lab.js');
//     await lab.ready();                        // loads the WebAssembly solver
//     console.table(lab.timeAll());             // ms a step for each pool, script solver
//     console.table(lab.timeAll(undefined, { solver: 'wasm' }));
//     const run = lab.build('dam', { solver: 'wasm' }); for (let i = 0; i < 600; i++) run.tick(); run.liquid.extent();
//     lab.fingerprints()                        // the fixed scenes on the WebAssembly solver: equal on every device
//     console.table(lab.measures())             // script against WebAssembly, by measures
// Under Node: node dev/liquidlab-node.mjs (see its header).
import { Liquid, box, kindIndex, seededRandom } from './solver.js';
import { SCENES, worldBoxes } from './scenes.js';
import { WasmLiquid, loadWasmLiquid } from './wasm.js';

export const ready = loadWasmLiquid;

// The settings in use (docs/particle-liquids.md, "Stage 1 results"): LiquidFun's own, the solver's defaults. The user
// chose them on 2026-12-19 over FIRM, stage 1's trial: a density limit that keeps deep water from squeezing and calmer
// spray, but water that holds a box set gently on it too high. Pass either to build() or WasmLiquid.
export const QUALITY = {};
export const FIRM = { limitIterations: 2, limitRelax: 0.5, limitWeight: 1.05, surfaceDamping: 0.3, calmSpeed: 4, surfaceWeight: 0.5 };
export const SOLVERS = { script: Liquid, wasm: WasmLiquid };

// opts: solver ('script', the default, or 'wasm'), the solver's own (radius, iterations, pressure, ...), seed, and
// spacing for the scene's blocks of drops
export function build(name, opts = {}) {
    const scene = SCENES[name];
    if (!scene) throw new Error(`No such scene: ${name}. There are: ${Object.keys(SCENES).join(', ')}`);
    const Solver = SOLVERS[opts.solver ?? 'script'];
    if (!Solver) throw new Error(`No such solver: ${opts.solver}`);
    const liquid = new Solver(opts);
    liquid.setShapes([...worldBoxes(), ...scene.boxes].map(b => box(...b)));
    const rand = seededRandom(opts.seed ?? 1);
    const spacing = opts.spacing ?? liquid.D * 0.83;
    for (const f of scene.fills) liquid.fill(f.x0, f.y0, f.x1, f.y1, kindIndex(f.kind), spacing, rand, f.count);
    const pours = (scene.pours || []).map(p => ({ ...p, left: p.count }));
    // A step: the streams pour, then the liquid moves
    const tick = () => {
        for (const p of pours) {
            if (liquid.steps < (p.from || 0)) continue;
            for (let k = 0; k < p.rate && p.left > 0; k++) {
                if (!liquid.add(p.x + (rand() - 0.5) * p.width, p.y + rand() * liquid.D, p.vx, p.vy, kindIndex(p.kind))) break;
                p.left--;
            }
        }
        liquid.step();
    };
    return { name, scene, liquid, tick, pours };
}

const round = (v, places = 3) => Math.round(v * 10 ** places) / 10 ** places;

// One scene: settled for `settle` steps, then timed over `steps`. ms a step, and what the pool looks like.
export function time(name, { settle = 300, steps = 120, ...opts } = {}) {
    const run = build(name, opts);
    for (let i = 0; i < settle; i++) run.tick();
    const t = performance.now();
    for (let i = 0; i < steps; i++) run.tick();
    const ms = (performance.now() - t) / steps;
    const l = run.liquid, e = l.extent();
    return { scene: name, solver: opts.solver ?? 'script', drops: l.n, iterations: l.iterations, msStep: round(ms), contacts: l.contacts, shapeContacts: l.bodyContacts,
        meanSpeed: round(l.meanSpeed()), top: e && Math.round(e.top), width: e && Math.round(e.x1 - e.x0), fingerprint: l.fingerprint() };
}

export function timeAll(names = ['pool', 'pool1500', 'pool5000', 'pool10000'], opts = {}) {
    return names.map(n => time(n, opts));
}

// Where a step's time goes, by part (ms a step)
export function parts(name, { settle = 300, steps = 120, ...opts } = {}) {
    const run = build(name, opts), l = run.liquid;
    for (let i = 0; i < settle; i++) run.tick();
    const sum = { sort: 0, contacts: 0, shapeContacts: 0, solve: 0, collide: 0, move: 0 };
    const dt = 1 / l.iterations;
    const clock = (key, fn) => { const t = performance.now(); fn(); sum[key] += performance.now() - t; };
    for (let i = 0; i < steps; i++) {
        if (l.beginStep) l.beginStep();
        for (let s = 0; s < l.iterations; s++) {
            if (l.place) l.place(s);
            clock('sort', () => l.sort());
            clock('contacts', () => l.findContacts());
            clock('shapeContacts', () => l.findShapeContacts());
            clock('solve', () => l.solve(dt));
            clock('collide', () => l.collide(dt));
            clock('move', () => { if (l.move) l.move(dt); else for (let k = 0; k < l.n; k++) { l.x[k] += l.vx[k] * dt; l.y[k] += l.vy[k] * dt; } });
        }
        if (l.finishStep) l.finishStep();
        else { l.cull(); l.steps++; }
    }
    const out = { scene: name, solver: opts.solver ?? 'script', drops: l.n };
    let total = 0;
    for (const k of Object.keys(sum)) { out[k] = round(sum[k] / steps); total += sum[k]; }
    out.total = round(total / steps);
    return out;
}

// The fixed scenes, stepped from the same start, and a fingerprint of every drop's place and speed after `steps`.
// On the WebAssembly solver these must be equal in Chrome on the PC, on the phone and under Node.
export const FIXED = ['pool', 'dam', 'utube', 'ramps', 'layers', 'thick', 'dew'];
export function fingerprints({ solver = 'wasm', steps = 300, names = FIXED, ...opts } = {}) {
    const out = {};
    for (const name of names) {
        const run = build(name, { solver, ...opts });
        for (let i = 0; i < steps; i++) run.tick();
        out[name] = `${run.liquid.n}:${run.liquid.fingerprint()}`;
    }
    return out;
}

// The pool's depth: the share of its drops in the lower half of the height they fill (0.5 when even)
function lowerShare(l) {
    const e = l.extent();
    if (!e) return 0;
    const mid = (e.top + e.bottom) / 2;
    let below = 0;
    for (let i = 0; i < l.n; i++) if (l.y[i] > mid) below++;
    return below / l.n;
}

// Drops outside the box they should stay in: a scene's world plus a margin (none should leave through a wall)
function escaped(l) {
    let out = 0;
    for (let i = 0; i < l.n; i++) if (!(l.x[i] > -2 && l.x[i] < l.width + 2 && l.y[i] < 885 + 1)) out++;
    return out;
}

// Script against WebAssembly, scene by scene, by measures: they can't match to the bit (script computes in doubles)
export function measures({ steps = 600, names = FIXED, ...opts } = {}) {
    const rows = [];
    for (const name of names) {
        for (const solver of ['script', 'wasm']) {
            const run = build(name, { solver, ...opts }), l = run.liquid;
            for (let i = 0; i < steps; i++) run.tick();
            const e = l.extent();
            rows.push({ scene: name, solver, drops: l.n, top: e && round(e.top, 1), bottom: e && round(e.bottom, 1), width: e && round(e.x1 - e.x0, 1),
                lowerHalf: round(lowerShare(l)), meanSpeed: round(l.meanSpeed()), escaped: escaped(l) });
        }
    }
    return rows;
}

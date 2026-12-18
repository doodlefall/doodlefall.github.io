// The liquid lab's runner: builds a scene (scenes.js) for the particle solver (solver.js) and steps and times it.
// It imports nothing from the game, so it runs on /dev/liquidlab.html, from the game's console and under Node:
//     const lab = await import('/js/dev/liquidlab/lab.js');
//     console.table(lab.timeAll());             // ms a step for each pool
//     const run = lab.build('dam'); for (let i = 0; i < 600; i++) run.tick(); run.liquid.extent();
import { Liquid, box, kindIndex, seededRandom } from './solver.js';
import { SCENES, worldBoxes } from './scenes.js';

// opts: the solver's own (radius, iterations, pressure, ...), seed, and spacing for the scene's blocks of drops
export function build(name, opts = {}) {
    const scene = SCENES[name];
    if (!scene) throw new Error(`No such scene: ${name}. There are: ${Object.keys(SCENES).join(', ')}`);
    const liquid = new Liquid(opts);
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
    return { scene: name, drops: l.n, iterations: l.iterations, msStep: round(ms), contacts: l.contacts, shapeContacts: l.bodyContacts,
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
        for (let s = 0; s < l.iterations; s++) {
            clock('sort', () => l.sort());
            clock('contacts', () => l.findContacts());
            clock('shapeContacts', () => l.findShapeContacts());
            clock('solve', () => l.solve(dt));
            clock('collide', () => l.collide(dt));
            clock('move', () => { for (let k = 0; k < l.n; k++) { l.x[k] += l.vx[k] * dt; l.y[k] += l.vy[k] * dt; } });
        }
        l.cull();
        l.steps++;
    }
    const out = { scene: name, drops: l.n };
    let total = 0;
    for (const k of Object.keys(sum)) { out[k] = round(sum[k] / steps); total += sum[k]; }
    out.total = round(total / steps);
    return out;
}

// The liquid lab's comparison: a scene's blocks of water as the game makes them (Box2D circle bodies) against
// the particle solver, in script (solver.js) and in WebAssembly (wasm.js), in the same tab and stepped in turns, as
// CLAUDE.md asks for speed comparisons. From the console on the Sandbox screen (it clears the sandbox, without
// saving over the autosaved one):
//     const cmp = await import('/js/dev/liquidlab/compare.js');
//     console.table(await cmp.compare('pool1500', { radius: 5.8 }));   // settled; { settle: 30 } times it moving
//     console.table(await cmp.compareAll({ radius: 5.8 }));
// solvers: which particle sides run, ['script', 'wasm'] by default.
// Only a scene's boxes and fills are built on the game's side, not its pours.
import { Bodies, Body, worldAdd } from '../../core/engine.js';
import { state } from '../../core/state.js';
import { physicsStep } from '../../loop.js';
import { stepTimes } from '../../physics/box2d/step.js';
import { makeFluidDrop } from '../../physics/fluids.js';
import { clearCanvas } from '../../scene/editing.js';
import { setGravityState } from '../../scene/simulation.js';
import { build, ready } from './lab.js';
import { SCENES } from './scenes.js';
import { seededRandom } from './solver.js';

// The game's side: the scene's boxes as fixed bodies and its fills as rows of drops (bench.js's pool)
function buildGame(name, r = 4.2) {
    const scene = SCENES[name];
    if (!scene) throw new Error(`No such scene: ${name}`);
    clearCanvas(true);
    for (const [cx, cy, w, h, angle] of scene.boxes) {
        const b = Bodies.rectangle(cx, cy, w, h, { isStatic: true, customMeta: { color: '#6366f1' } });
        if (angle) Body.rotate(b, angle);
        worldAdd(b);
    }
    const rand = seededRandom(1), step = r * 2 + 0.6, drops = [];
    for (const f of scene.fills) {
        let made = 0;
        for (let y = f.y1 - r; made < f.count; y -= step) {
            for (let x = f.x0 + r + 2; x <= f.x1 - r - 2 && made < f.count; x += step) {
                drops.push(makeFluidDrop(x + rand() - 0.5, y, f.kind, r));
                made++;
            }
        }
    }
    worldAdd(drops);
    setGravityState(true, true);
    return drops;
}

const round = (v, places = 3) => Math.round(v * 10 ** places) / 10 ** places;
const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];

function gameMeasures(drops) {
    const xs = drops.map(d => d.position.x).sort((a, b) => a - b), ys = drops.map(d => d.position.y).sort((a, b) => a - b);
    let speed = 0, asleep = 0;
    for (const d of drops) { speed += Math.hypot(d.velocity.x, d.velocity.y); if (d.isSleeping) asleep++; }
    return { top: Math.round(at(ys, 0.02)), width: Math.round(at(xs, 0.98) - at(xs, 0.02)), meanSpeed: round(speed / drops.length), asleep };
}

// settle: steps each side runs before timing; rounds x chunk: the timed steps, the two sides taking turns a chunk
// at a time. opts: the particle solver's (radius, iterations, ...). ms a step.
export async function compare(name, { settle = 300, rounds = 4, chunk = 60, solvers = ['script', 'wasm'], ...opts } = {}) {
    await ready();
    const wasPaused = state.timePaused;
    state.timePaused = true;   // so the game's own loop adds no steps between these
    try {
        const drops = buildGame(name);
        const runs = solvers.map(solver => build(name, { ...opts, solver }));
        for (let i = 0; i < settle; i++) physicsStep();
        for (const run of runs) for (let i = 0; i < settle; i++) run.tick();
        for (const k of Object.keys(stepTimes)) if (typeof stepTimes[k] === 'number') stepTimes[k] = 0;
        let game = 0;
        const lab = runs.map(() => 0);
        for (let r = 0; r < rounds; r++) {
            stepTimes.on = true;
            let t = performance.now();
            for (let i = 0; i < chunk; i++) physicsStep();
            game += performance.now() - t;
            stepTimes.on = false;
            runs.forEach((run, k) => {
                t = performance.now();
                for (let i = 0; i < chunk; i++) run.tick();
                lab[k] += performance.now() - t;
            });
        }
        const steps = rounds * chunk, gameMs = game / steps;
        return [
            { side: 'Box2D drops', scene: name, drops: drops.length, msStep: round(gameMs), box2dOwn: round(stepTimes.step / steps), writeBack: round(stepTimes.writeBack / steps),
                passIn: round((stepTimes.passIn + stepTimes.joints + stepTimes.contacts) / steps), ...gameMeasures(drops) },
            ...runs.map((run, k) => {
                const l = run.liquid, e = l.extent(), ms = lab[k] / steps;
                return { side: `${solvers[k]} particles x${l.iterations}`, scene: name, drops: l.n, msStep: round(ms), timesBox2D: round(gameMs / ms, 2),
                    top: Math.round(e.top), width: Math.round(e.x1 - e.x0), meanSpeed: round(l.meanSpeed()), contacts: l.contacts };
            })
        ];
    } finally {
        stepTimes.on = false;
        clearCanvas(true);
        state.timePaused = wasPaused;
    }
}

export async function compareAll(opts = {}, names = ['pool1500', 'pool5000', 'pool10000']) {
    const rows = [];
    for (const n of names) rows.push(...await compare(n, opts));
    return rows;
}

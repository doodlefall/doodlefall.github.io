// Benchmark scenes and a timer for them, for tuning how the game draws. The game doesn't load this module:
// import it from the console on the Sandbox screen,
//     const bench = await import('/js/dev/bench.js');
//     bench.benchScene('pour');          // build one and watch it with the frame meter (F2)
//     console.table(bench.benchRun());   // or time them all; this doesn't need frames to be running
//     console.table(await bench.benchSteps());   // the physics step alone, on bigger scenes and levels
// Building a scene clears the sandbox (without saving over the autosaved one).
import { loadChallenge } from '../challenges/challenge.js';
import { CHALLENGES } from '../challenges/levels.js';
import { ctx } from '../core/canvas.js';
import { Bodies, Body, Composite, Engine, engine, world, worldAdd } from '../core/engine.js';
import { useWorldTransform } from '../core/view.js';
import { physicsStep } from '../loop.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { makeFluidDrop } from '../physics/fluids.js';
import { buildGround } from '../terrain/build.js';
import { DISPENSER_H, DISPENSER_W } from '../toys/dispensers.js';
import { addWell, makeWell } from '../toys/holes/core.js';
import { drawPhysicsBodies } from '../render/bodies.js';
import { finishLiquidsGl } from '../render/liquids-gl.js';
import { drawLiquids, lastLiquidRenderer, setLiquidRenderer } from '../render/liquids.js';
import { clearCanvas } from '../scene/editing.js';
import { setGravityState } from '../scene/simulation.js';

const FLOOR = 885;

// Two walls that hold a pool between x0 and x1
function basin(x0, x1, height) {
    const wall = x => Bodies.rectangle(x, 900 - height / 2, 16, height, { isStatic: true, customMeta: { color: '#6366f1' } });
    worldAdd([wall(x0 - 8), wall(x1 + 8)]);
}

// count drops in rows from the floor up, between x0 and x1
function pool(count, kind, x0, x1, r = 4.2) {
    const step = r * 2 + 0.6;
    const drops = [];
    for (let y = FLOOR - r; drops.length < count; y -= step) {
        for (let x = x0 + r + 2; x <= x1 - r - 2 && drops.length < count; x += step) {
            drops.push(makeFluidDrop(x + Math.random() - 0.5, y, kind, r));
        }
    }
    worldAdd(drops);
}

// settle: physics steps to run before timing; 0 leaves gravity off, so the drops stay where they are
export const BENCH_SCENES = {
    pool: {
        settle: 300,
        build() {
            basin(500, 1100, 420);
            pool(350, 'water', 500, 1100);
        }
    },
    deepPool: {
        settle: 240,
        build() {
            basin(500, 800, 600);
            pool(1000, 'water', 500, 800);
        }
    },
    threeKinds: {
        settle: 200,
        build() {
            basin(100, 500, 300);
            basin(600, 1000, 300);
            basin(1100, 1500, 300);
            pool(300, 'water', 100, 500);
            pool(300, 'lava', 600, 1000, 4.76);
            pool(300, 'sand', 1100, 1500, 3.64);
        }
    },
    // Six dispensers pouring into a basin, each with its stream joined to its nozzle (render/dispensers.js)
    dispensers: {
        settle: 150,
        build() {
            basin(200, 1400, 260);
            ['water', 'lava', 'sand', 'acid', 'oil', 'water'].forEach((kind, i) => {
                const d = { kind, volume: 1, rate: 40, capacity: 300, size: 1, remaining: 300, carry: 0 };
                const body = Bodies.rectangle(300 + i * 200, 300, DISPENSER_W, DISPENSER_H, { isStatic: true, customMeta: { color: '#38bdf8', dispenser: d } });
                Body.rotate(body, Math.PI / 2 + (i % 2 ? 0.4 : -0.4));
                worldAdd(body);
            });
        }
    },
    // Like water being poured: 40 separate splashes of 8 drops each
    pour: {
        settle: 0,
        build() {
            const drops = [];
            for (let g = 0; g < 40; g++) {
                const gx = 80 + (g % 8) * 190;
                const gy = 80 + Math.floor(g / 8) * 170;
                for (let i = 0; i < 8; i++) drops.push(makeFluidDrop(gx + Math.random() * 20, gy + Math.random() * 20, 'water', 4.2));
            }
            worldAdd(drops);
        }
    },
    // One liquid spread thin over the whole world
    scatter: {
        settle: 0,
        build() {
            const drops = [];
            for (let i = 0; i < 600; i++) drops.push(makeFluidDrop(20 + Math.random() * 1560, 20 + Math.random() * 860, 'water', 4.2));
            worldAdd(drops);
        }
    }
};

export function benchScene(name) {
    const scene = BENCH_SCENES[name];
    if (!scene) throw new Error(`No such scene: ${name}. There are: ${Object.keys(BENCH_SCENES).join(', ')}`);
    clearCanvas(true);
    scene.build();
    setGravityState(scene.settle > 0, true);
    for (let i = 0; i < scene.settle; i++) physicsStep();
}

// The average time of one call, in milliseconds, drawing in world units
function timed(fn, reps) {
    ctx.save();
    useWorldTransform(ctx);
    const start = performance.now();
    for (let i = 0; i < reps; i++) fn();
    const ms = (performance.now() - start) / reps;
    ctx.restore();
    return Math.round(ms * 100) / 100;
}

// Times each scene: a physics step, the liquids drawn each way (the WebGL time includes the graphics card
// finishing its work) and all the bodies. Milliseconds per frame.
export function benchRun(names = Object.keys(BENCH_SCENES), reps = 20) {
    return names.map(name => {
        benchScene(name);
        const drops = Composite.allBodies(world).filter(b => b.customMeta && b.customMeta.isFluid);
        const row = { scene: name, drops: drops.length };
        if (BENCH_SCENES[name].settle > 0) row.physicsStep = timed(physicsStep, reps);
        setLiquidRenderer('canvas');
        row.liquidsCanvas = timed(() => drawLiquids(drops), reps);
        setLiquidRenderer('auto');
        row.liquidsAuto = timed(() => {
            drawLiquids(drops);
            finishLiquidsGl();
        }, reps);
        row.auto = lastLiquidRenderer();
        row.allBodies = timed(drawPhysicsBodies, reps);
        return row;
    });
}

// ---- The physics step ------------------------------------------------------------------------------
// Bigger scenes for timing the physics step alone, under either engine: liquids, a pile of solids, terrain
// with things on it, and holes eating that terrain. They aren't among the fingerprinted scenes (simcheck).
function pile(count, x0, x1) {
    const kinds = ['rectangle', 'circle', 'triangle', 'pentagon', 'square'];
    const bodies = [];
    for (let i = 0; bodies.length < count; i++) {
        const x = x0 + 20 + ((i * 37) % (x1 - x0 - 40));
        const y = 860 - Math.floor(i / 20) * 34 - Math.random() * 4;
        const size = 18 + ((i * 7) % 14);
        bodies.push(createPrimitiveShape(kinds[i % kinds.length], x, y, size, size * 0.8, '#94a3b8'));
    }
    worldAdd(bodies);
}

function ground(x0, x1, y) {
    const pts = [];
    for (let x = x0; x <= x1; x += 20) pts.push({ x, y: y + Math.sin(x / 90) * 14 + Math.sin(x / 31) * 5 });
    worldAdd(buildGround(pts, 'earth'));
}

export const STEP_SCENES = {
    pool: BENCH_SCENES.pool,
    deepPool: BENCH_SCENES.deepPool,
    threeKinds: BENCH_SCENES.threeKinds,
    pour: { settle: 60, build: BENCH_SCENES.pour.build },
    pile: {
        settle: 240,
        build() {
            basin(300, 1300, 500);
            pile(400, 300, 1300);
        }
    },
    terrain: {
        settle: 180,
        build() {
            ground(20, 1580, 640);
            pile(250, 200, 1400);
        }
    },
    holeGround: {
        settle: 60,
        build() {
            ground(20, 1580, 640);
            pile(150, 200, 1400);
            addWell(makeWell({ x: 500, y: 650, eatsGround: true }));
            addWell(makeWell({ x: 1100, y: 640, eatsGround: true, strength: 0.7 }));
        }
    }
};

function buildStepScene(name) {
    clearCanvas(true);
    const level = /^level:(\d+)$/.exec(name);
    if (level) {
        loadChallenge(Number(level[1]));
        setGravityState(true, true);
        return 60;
    }
    const scene = STEP_SCENES[name];
    if (!scene) throw new Error(`No such scene: ${name}. There are: ${Object.keys(STEP_SCENES).join(', ')}, level:<n>`);
    scene.build();
    setGravityState(true, true);
    return scene.settle;
}

// Runs fn and puts the saved game, progress and settings back afterwards (loading a level writes them)
function keepingStorage(fn) {
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    try {
        return fn();
    } finally {
        clearCanvas(true);
        localStorage.clear();
        Object.keys(kept).forEach(k => localStorage.setItem(k, kept[k]));
    }
}

// The n levels with the most bodies, as level:<n> names for benchSteps
export function heaviestLevels(n = 4) {
    return keepingStorage(() => {
        const counts = CHALLENGES.map((_, i) => {
            loadChallenge(i);
            return [i, Composite.allBodies(world).length];
        });
        return counts.sort((a, b) => b[1] - a[1]).slice(0, n).map(([i]) => `level:${i}`);
    });
}

const round = (ms, steps) => Math.round((ms / steps) * 1000) / 1000;

// Times the physics step on each scene, after letting it settle: the whole step (physicsStep, with the
// game's own work around the engine), the engine's step (Engine.update) and the parts of that
// (box2d/step.js: what goes in, Box2D's own step, writing back, joints, contacts). ms a step.
export async function benchSteps(names = Object.keys(STEP_SCENES), steps = 120) {
    const parts = (await import('../physics/box2d/step.js')).stepTimes;
    const update = Engine.update;
    let inEngine = 0;
    Engine.update = (...args) => {
        const t = performance.now();
        const out = update.apply(Engine, args);
        inEngine += performance.now() - t;
        return out;
    };
    try {
        return keepingStorage(() => names.map(name => {
            const settle = buildStepScene(name);
            for (let i = 0; i < settle; i++) physicsStep();
            inEngine = 0;
            if (parts) {
                for (const k of Object.keys(parts)) if (typeof parts[k] === 'number') parts[k] = 0;
                parts.on = true;
            }
            const t = performance.now();
            for (let i = 0; i < steps; i++) physicsStep();
            const total = performance.now() - t;
            if (parts) parts.on = false;
            const row = { scene: name, bodies: Composite.allBodies(world).length, physicsStep: round(total, steps), engine: round(inEngine, steps) };
            if (parts) for (const k of ['passIn', 'step', 'writeBack', 'joints', 'contacts']) row[k] = round(parts[k], steps);
            return row;
        }));
    } finally {
        Engine.update = update;
        if (parts) parts.on = false;
    }
}

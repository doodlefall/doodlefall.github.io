// Benchmark scenes and a timer for them, for tuning how the game draws. The game doesn't load this module:
// import it from the console on the Sandbox screen,
//     const bench = await import('/js/dev/bench.js');
//     bench.benchScene('pour');          // build one and watch it with the frame meter (F2)
//     console.table(bench.benchRun());   // or time them all; this doesn't need frames to be running
// Building a scene clears the sandbox (without saving over the autosaved one).
import { ctx } from '../core/canvas.js';
import { Bodies, Composite, world } from '../core/engine.js';
import { useWorldTransform } from '../core/view.js';
import { physicsStep } from '../loop.js';
import { makeFluidDrop } from '../physics/fluids.js';
import { drawPhysicsBodies } from '../render/bodies.js';
import { finishLiquidsGl } from '../render/liquids-gl.js';
import { drawLiquids, lastLiquidRenderer, setLiquidRenderer } from '../render/liquids.js';
import { clearCanvas } from '../scene/editing.js';
import { setGravityState } from '../scene/simulation.js';

const FLOOR = 885;

// Two walls that hold a pool between x0 and x1
function basin(x0, x1, height) {
    const wall = x => Bodies.rectangle(x, 900 - height / 2, 16, height, { isStatic: true, customMeta: { color: '#6366f1' } });
    Composite.add(world, [wall(x0 - 8), wall(x1 + 8)]);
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
    Composite.add(world, drops);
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
            Composite.add(world, drops);
        }
    },
    // One liquid spread thin over the whole world
    scatter: {
        settle: 0,
        build() {
            const drops = [];
            for (let i = 0; i < 600; i++) drops.push(makeFluidDrop(20 + Math.random() * 1560, 20 + Math.random() * 860, 'water', 4.2));
            Composite.add(world, drops);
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

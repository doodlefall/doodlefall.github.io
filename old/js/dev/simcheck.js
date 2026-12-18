// Checks that a change to the physics leaves the simulation exactly as it was, and times it. The game
// doesn't load this module: import it from the console on the Sandbox screen,
//     const sim = await import('/js/dev/simcheck.js');
//     const before = sim.simFingerprints();   // then make the change, reload, and take them again
// Each scene is built the same way every time (same body ids, same random numbers) and stepped with gravity
// on; its fingerprint is a hash of every body's position, angle and speed, to the last bit, after each 100
// steps. Two versions of the code that give the same fingerprints simulate the same.
// Running a scene clears the sandbox.
import { Composite, Engine, engine, setNextId, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { physicsStep } from '../loop.js';
import { clearCanvas } from '../scene/editing.js';
import { PRESET_GROUPS, loadPresetContraption } from '../scene/presets.js';
import { setGravityState } from '../scene/simulation.js';
import { BENCH_SCENES } from './bench.js';

const FIRST_ID = 1000000;
const STEP_MS = 1000 / 60;

// The benchmark scenes and every preset but the stress tests and benchmarks
export const SIM_SCENES = [
    ...Object.keys(BENCH_SCENES).map(name => `bench:${name}`),
    ...PRESET_GROUPS.filter(group => !group.heavy).flatMap(group => group.presets.map(([name]) => `preset:${name}`))
];

// mulberry32
function seededRandom(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Builds a scene from nothing, the same way every time, with gravity on
function build(name) {
    const [kind, scene] = name.split(':');
    // Ids start over before the clearing, which builds the arena's walls anew: the walls get the first
    // ids and the scene's bodies the ones after, so no two bodies ever share one, as in the game. Under
    // Box2D the clearing also makes its world new, so what ran before leaves nothing behind.
    setNextId(FIRST_ID);
    clearCanvas(true);
    Engine.update(engine, STEP_MS); // the last scene's contacts are forgotten
    state.stepCounter = 0;
    if (kind === 'bench') BENCH_SCENES[scene].build();
    else loadPresetContraption(scene);
    setGravityState(true, true);
}

// Every body's state, hashed (two FNV-1a sums over the bytes of the numbers)
function fingerprint() {
    const bodies = Composite.allBodies(world);
    const values = new Float64Array(bodies.length * 6);
    for (let i = 0, o = 0; i < bodies.length; i++, o += 6) {
        const b = bodies[i];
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
    return `${bodies.length}:${hex(h1)}${hex(h2)}`;
}

function withSeed(fn) {
    const random = Math.random;
    Math.random = seededRandom(20240229);
    try {
        return fn();
    } finally {
        Math.random = random;
    }
}

// { scene: 'bodies:hash bodies:hash bodies:hash' }, a hash after each 100 steps
export function simFingerprints(names = SIM_SCENES, steps = 300) {
    const out = {};
    for (const name of names) {
        out[name] = withSeed(() => {
            build(name);
            const marks = [];
            for (let i = 1; i <= steps; i++) {
                physicsStep();
                if (i % 100 === 0) marks.push(fingerprint());
            }
            return marks.join(' ');
        });
    }
    return out;
}

// The scenes whose fingerprints differ between two results of simFingerprints()
export function simDifferences(before, after) {
    return Object.keys(before).filter(name => before[name] !== after[name]);
}

// How long a step takes in each scene, in milliseconds: the usual one (median), the slow ones (19 in 20 are
// faster than p95) and the slowest. A long slowest step is mostly the browser clearing out memory the steps
// used up, which garbageKb (memory used up per step, where the browser tells) is a rough guide to: the
// browser updates its figure only now and then, so it means something over hundreds of steps, not tens.
export function simTimes(names = SIM_SCENES, steps = 300, warmUp = 60) {
    return names.map(name => withSeed(() => {
        build(name);
        for (let i = 0; i < warmUp; i++) physicsStep();
        const times = new Float64Array(steps);
        const heapNow = () => (performance.memory ? performance.memory.usedJSHeapSize : 0);
        let garbage = 0;
        let heap = heapNow();
        for (let i = 0; i < steps; i++) {
            const start = performance.now();
            physicsStep();
            times[i] = performance.now() - start;
            const now = heapNow();
            if (now > heap) garbage += now - heap;
            heap = now;
        }
        times.sort();
        const round = ms => Math.round(ms * 100) / 100;
        return {
            scene: name,
            bodies: Composite.allBodies(world).length,
            median: round(times[steps >> 1]),
            p95: round(times[Math.floor(steps * 0.95)]),
            slowest: round(times[steps - 1]),
            garbageKb: Math.round(garbage / steps / 1024)
        };
    }));
}

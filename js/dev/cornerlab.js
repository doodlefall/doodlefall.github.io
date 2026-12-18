// The corners of bodies (docs/material-framework.md, stage 2, from stage 0b): after every step box2d/step.js moveTo
// turns every corner, axis and bounding box of every awake body by the turn since the last step. Could that wait
// until something reads them, for the bodies whose corners nothing in the simulation reads? The game doesn't load
// this module: import it from the console of a started page,
//     const cl = await import('/js/dev/cornerlab.js');
//     await cl.readers('flood', 120)     // who reads the corners and bounds of drops, rope links and the rest
//     await cl.cost('flood', 120)        // what moving them costs a step: every body, drops and links alone
//     await cl.drift('pile-lava', 20)    // how far today's corners are from corners worked out from place and angle
// A scene is a stress preset of the Benchmarks (shapes: avalanche, liquids: flood, ropes: ropes, fire: inferno) or a
// fire lab scene. Nothing in the game changes; readers() wraps the bodies' fields in counting getters for its run.
import { Composite, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { physicsStep } from '../loop.js';
import { clearCanvas } from '../scene/editing.js';
import { setGravityState } from '../scene/simulation.js';
import { buildStressPreset } from '../scene/stress-presets.js';
import { gameStarted } from './holelab.js';
import * as fire from './firelab.js';

const PRESETS = ['avalanche', 'flood', 'ropes', 'inferno'];

const kindOf = b => {
    const m = b.customMeta || {};
    if (m.isFluid) return 'drop';
    if (m.isChainNode) return 'rope link';
    if (m.isJellyNode) return 'jelly bead';
    return b.circleRadius ? 'ball' : 'other';
};

async function build(name) {
    gameStarted();
    if (PRESETS.includes(name)) {
        clearCanvas(true);
        worldAdd(buildStressPreset(name).list);
        setGravityState(true, true);
        return n => { for (let i = 0; i < n; i++) physicsStep(); };
    }
    await fire.scenes();
    await fire.build(name);
    return n => fire.step(n);
}

const pause = () => new Promise(done => setTimeout(done, 0));

// Who reads the corners (vertices), the axes and the bounds of each kind of body during n steps, by the function
// and file:line that read them (box2d/step.js moving them is left out). { kind: { reader: reads } }, and the bodies
// of each kind.
export async function readers(name, n = 120, { settle = 60 } = {}) {
    const step = await build(name);
    step(settle);
    const counts = {};
    const bodies = {};
    const hit = (kind, what) => {
        const stack = new Error().stack.split('\n').slice(2, 4).map(s => s.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\/js\//, '').replace(/\)$/, ''));
        if (stack[0].includes('box2d/step.js')) return; // (moveTo)
        const where = `${what} ${stack[0]}${stack[1] ? ` < ${stack[1]}` : ''}`;
        const row = counts[kind] || (counts[kind] = {});
        row[where] = (row[where] || 0) + 1;
    };
    const undo = [];
    for (const b of Composite.allBodies(world)) {
        if (b.isStatic) continue;
        const kind = kindOf(b);
        bodies[kind] = (bodies[kind] || 0) + 1;
        for (const part of b.parts) {
            for (const field of ['vertices', 'bounds', 'axes']) {
                let value = part[field];
                Object.defineProperty(part, field, { configurable: true, enumerable: true, get() { hit(kind, field); return value; }, set(v) { value = v; } });
                undo.push(() => { delete part[field]; part[field] = value; });
            }
        }
    }
    try {
        for (let i = 0; i < n; i += 20) {
            step(Math.min(20, n - i));
            await pause();
        }
    } finally {
        undo.forEach(f => f());
    }
    const sorted = {};
    for (const [kind, row] of Object.entries(counts)) sorted[kind] = Object.fromEntries(Object.entries(row).sort((a, b) => b[1] - a[1]));
    return { scene: name, steps: n, bodies, reads: sorted };
}

// What moving the corners, axes and bounds costs a step, as moveTo does it, for every awake body and for drops and
// rope links alone (the work is done on copies, so the world isn't touched): ms a step, and the corners moved.
export async function cost(name, n = 120, { settle = 60, rounds = 3 } = {}) {
    const step = await build(name);
    step(settle);
    const all = Composite.allBodies(world).filter(b => !b.isStatic);
    const pick = which => all.filter(b => which === 'all' || ['drop', 'rope link'].includes(kindOf(b)));
    const copies = list => list.map(b => b.parts.map(p => ({ vs: p.vertices.map(v => ({ x: v.x, y: v.y })), axes: (p.axes || []).map(a => ({ x: a.x, y: a.y })), pos: { x: p.position.x, y: p.position.y }, bounds: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } } })));
    const sets = { all: pick('all'), 'drops and links': pick('dl') };
    const out = { scene: name, bodies: all.length };
    for (const [label, list] of Object.entries(sets)) {
        const data = copies(list);
        const corners = data.reduce((s, parts) => s + parts.reduce((t, p) => t + p.vs.length, 0), 0);
        const times = [];
        for (let r = 0; r < rounds; r++) {
            const t0 = performance.now();
            for (let k = 0; k < n; k++) {
                // a small turn and move each step, as moveTo makes them
                const dc = Math.cos(0.001), ds = Math.sin(0.001);
                for (let i = 0; i < data.length; i++) {
                    const ox = list[i].position.x, oy = list[i].position.y, x = ox + 0.01, y = oy + 0.01;
                    const parts = data[i];
                    for (let p = 0; p < parts.length; p++) {
                        const part = parts[p];
                        const vs = part.vs;
                        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                        for (let j = 0; j < vs.length; j++) {
                            const v = vs[j];
                            const rx = v.x - ox, ry = v.y - oy;
                            const nx = x + rx * dc - ry * ds;
                            const ny = y + rx * ds + ry * dc;
                            v.x = nx - 0.01; // (back where it was, so the copies don't wander off)
                            v.y = ny - 0.01;
                            if (nx < minX) minX = nx;
                            if (nx > maxX) maxX = nx;
                            if (ny < minY) minY = ny;
                            if (ny > maxY) maxY = ny;
                        }
                        const axes = part.axes;
                        for (let j = 0; j < axes.length; j++) {
                            const a = axes[j];
                            const ax = a.x;
                            a.x = ax * dc - a.y * ds;
                            a.y = ax * ds + a.y * dc;
                        }
                        const b = part.bounds;
                        b.min.x = minX;
                        b.min.y = minY;
                        b.max.x = maxX;
                        b.max.y = maxY;
                    }
                }
            }
            times.push((performance.now() - t0) / n);
            await pause();
        }
        out[label] = { bodies: list.length, corners, msAStep: times.map(t => Math.round(t * 1e4) / 1e4) };
    }
    return out;
}

// How far today's corners (turned a little each step from the last step's) are from the corners worked out afresh
// from each body's place and angle (its corners at the start, in its own frame, turned by its angle now): the most
// any corner is off, px, over n steps, and how many bodies are off at all
export async function drift(name, seconds = 20) {
    const step = await build(name);
    const local = new Map();
    const remember = b => {
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        local.set(b, b.parts.map(p => p.vertices.map(v => {
            const dx = v.x - b.position.x, dy = v.y - b.position.y;
            return [dx * c - dy * s, dx * s + dy * c];
        })));
    };
    let most = 0;
    let off = 0;
    let looked = 0;
    for (let t = 0; t < seconds * 60; t += 60) {
        for (const b of Composite.allBodies(world)) if (!local.has(b)) remember(b);
        step(60);
        for (const b of Composite.allBodies(world)) {
            const l = local.get(b);
            if (!l || b.isStatic || l.length !== b.parts.length) continue;
            const c = Math.cos(b.angle), s = Math.sin(b.angle);
            let d = 0;
            b.parts.forEach((p, i) => {
                if (l[i].length !== p.vertices.length) return;
                p.vertices.forEach((v, j) => {
                    const [lx, ly] = l[i][j];
                    d = Math.max(d, Math.abs(b.position.x + lx * c - ly * s - v.x), Math.abs(b.position.y + lx * s + ly * c - v.y));
                });
            });
            looked++;
            if (d > 0) off++;
            if (d > most && d < 1) most = d; // (a body reshaped since it was remembered is left out)
        }
        await pause();
    }
    return { scene: name, seconds, bodiesLooked: looked, off, mostPx: most, stepCounter: state.stepCounter };
}

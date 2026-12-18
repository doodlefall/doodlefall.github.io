// Level AI, stage 0 (docs/level-ai.md): one level played with a list of the player's actions, as fast as the
// physics allows: nothing drawn, no sound, seeded as holelab.js and levelcheck.js seed it, so the same level
// and actions give the same outcome every time. The game doesn't load this module: from the console,
//     const h = await import('/js/dev/levelai/harness.js');
//     h.quietly(() => h.simulate(h.levelDef('bank-shot'), [{ tool: 'wall', args: [380, 380, 560, 470] }]));
//     await h.speedTable();                    // how fast each campaign level runs: dev/lab/levelai-speed.json
// A level is loaded as a custom level (the same physics as the level select's, but nothing is written to the
// saved progress), the actions are played with gravity off, as a player draws before Go, then gravity goes on.
import { exitChallenge, loadCustomLevel } from '../../challenges/challenge.js';
import { LEVEL_FILES } from '../../challenges/levels.js';
import { Composite, Engine, engine, setNextId, world } from '../../core/engine.js';
import { state } from '../../core/state.js';
import { WORLD } from '../../core/view.js';
import { physicsStep } from '../../loop.js';
import { blastsRunning } from '../../physics/blast.js';
import { reactionsRunning } from '../../physics/materials.js';
import { clearCanvas } from '../../scene/editing.js';
import { setGravityState } from '../../scene/simulation.js';
import { applyAction } from './actions.js';

export const STEP_MS = 1000 / 60;
const FIRST_ID = 1000000;
export const DEFAULTS = Object.freeze({
    steps: 900, // the longest run: 15 s with gravity on...
    extend: 1800, // ...or up to this many while something still burns, a fuse is lit, a blast spreads or the
    //               ball still moves
    seed: 20240229, // as holelab.js and levelcheck.js
    rest: 90, // stop once the ball and every large loose body has been still this many steps, with nothing
    //           burning, no fuse lit, no ice melting and no blast spreading (0: never)
    path: 0, // record the ball's position every this many steps (0: not at all)
    field: null // a distance field (fieldFor) to measure how close the ball came to the goal along
});
const RESTING_SPEED = 0.08;
const OUT_MARGIN = 100; // px past the world's edge: the ball is gone

// mulberry32, as holelab.js
export function seededRandom(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// A level file: a campaign level's index or id, or a level definition itself (scene format v4)
export function levelDef(ref) {
    if (ref && typeof ref === 'object') return ref;
    const def = typeof ref === 'number' ? LEVEL_FILES[ref] : LEVEL_FILES.find(d => d.level.id === ref);
    if (!def) throw new Error(`No level ${ref}`);
    return def;
}

export function levelIndex(def) {
    return LEVEL_FILES.findIndex(d => d === def || d.level.id === def.level.id);
}

// Run fn with the page held still and quiet: the render loop doesn't step the world, no sound plays, and the
// saved game, progress, settings and current tool are put back afterwards. Nested calls share the outer one.
let depth = 0;
let kept = null;
function hold() {
    if (depth++ > 0) return;
    const store = {};
    for (let i = 0; i < localStorage.length; i++) store[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    kept = { store, paused: state.menuPaused, audio: state.audioEnabled, tool: state.activeTool };
    state.menuPaused = true;
    state.audioEnabled = false;
}
function release() {
    if (--depth > 0) return;
    clearCanvas(true);
    exitChallenge();
    state.gravityDir = 'down';
    setGravityState(false, true);
    localStorage.clear();
    Object.keys(kept.store).forEach(k => localStorage.setItem(k, kept.store[k]));
    state.menuPaused = kept.paused;
    state.audioEnabled = kept.audio;
    state.activeTool = kept.tool;
    kept = null;
}
export function quietly(fn) {
    hold();
    try {
        return fn();
    } finally {
        release();
    }
}
export async function quietlyAsync(fn) {
    hold();
    try {
        return await fn();
    } finally {
        release();
    }
}

// Load a level ready for the player's pieces: gravity off, seeded. Returns the challenge state.
export function loadLevel(def, seed = DEFAULTS.seed) {
    Math.random = seededRandom(seed);
    setNextId(FIRST_ID);
    clearCanvas(true);
    Engine.update(engine, STEP_MS);
    state.stepCounter = 0;
    state.gravityDir = 'down';
    state.shiftHeld = false;
    if (!loadCustomLevel(structuredClone(def), null)) throw new Error('The level did not load');
    return state.challenge;
}

// How far a point is outside the goal zone (0 inside)
export function goalDistance(p, g) {
    const dx = Math.max(g.x - p.x, 0, p.x - (g.x + g.w));
    const dy = Math.max(g.y - p.y, 0, p.y - (g.y + g.h));
    return Math.hypot(dx, dy);
}

const isSmall = b => !!(b.customMeta && (b.customMeta.isFluid || b.customMeta.isJellyNode));

// Play a level with the player's actions. Returns what happened:
//   solved, reason ('solved', 'popped', 'out', 'rest', 'steps', 'error'), steps (with gravity on), used
//   (pieces), placed (which actions made a piece), pickups (taken), minGoal (closest the ball came to the goal,
//   px), minField (the same along the distance field, if given), gone (the level's own loose or breakable
//   bodies burnt, blown up, eaten or broken by the end), chimes (rung), end (where the ball ended), path, ms.
// Call it inside quietly().
export function simulate(def, actions = [], opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    const random = Math.random;
    const t0 = performance.now();
    performance.now = () => -1e12; // as holelab.js: sparks rationed by the clock stay off
    const out = { solved: false, reason: 'steps', steps: 0, used: 0, placed: [], pickups: 0, minGoal: Infinity,
        minField: Infinity, gone: 0, chimes: 0, end: null, path: o.path ? [] : null, error: null, ms: 0 };
    try {
        const c = loadLevel(def, o.seed);
        out.placed = actions.map(a => applyAction(a));
        out.used = c.used;
        setGravityState(true, true);
        const hero = c.hero;
        if (!hero) throw new Error('The level has no ball');
        let still = 0;
        // A hole with jets keeps working after the last thing moved (it fires once fed, and may burn something
        // long after): no early stop on rest, and the run goes on to its longest
        const jets = state.attractors.some(w => w.jets);
        const rest = jets ? 0 : o.rest;
        // Nothing burning, lit, melting or blowing up, and no large loose body moving
        const settled = () => !reactionsRunning() && !blastsRunning() && Composite.allBodies(world).every(b =>
            b.isStatic || isSmall(b) || Math.hypot(b.velocity.x, b.velocity.y) < RESTING_SPEED * 2);
        for (let i = 1; i <= Math.max(o.steps, o.extend); i++) {
            physicsStep();
            out.steps = i;
            const p = hero.position;
            const d = goalDistance(p, c.goal);
            if (d < out.minGoal) out.minGoal = d;
            if (o.field) {
                const f = fieldAt(o.field, p);
                if (f < out.minField) out.minField = f;
            }
            if (out.path && i % o.path === 0) out.path.push([Math.round(p.x), Math.round(p.y)]);
            if (c.solved) { out.solved = true; out.reason = 'solved'; break; }
            if (hero.customMeta && hero.customMeta.consumed) { out.reason = 'popped'; break; }
            if (p.x < -OUT_MARGIN || p.x > WORLD.w + OUT_MARGIN || p.y < -OUT_MARGIN || p.y > WORLD.h + OUT_MARGIN) {
                out.reason = 'out';
                break;
            }
            const v = hero.velocity;
            still = Math.hypot(v.x, v.y) < RESTING_SPEED && c.insideSteps === 0 ? still + 1 : 0;
            // (settled() is checked only once the ball has rested, which is rarely)
            if (rest > 0 && still >= rest && settled()) {
                out.reason = 'rest';
                break;
            }
            // Past the usual length, go on only while something still happens
            if (i >= o.steps && (i >= o.extend || (!jets && still >= 60 && settled()))) break;
        }
        out.pickups = c.pickups.filter(pk => pk.taken).length;
        const now = new Set(Composite.allBodies(world));
        out.gone = c.levelBodies.filter(b => b !== hero && !isSmall(b) && (!now.has(b) || (b.customMeta && b.customMeta.consumed))).length;
        out.chimes = c.chimes.filter(b => b.customMeta.chimeLit).length;
        out.chimesTotal = c.chimes.length;
        out.end = [Math.round(hero.position.x * 10) / 10, Math.round(hero.position.y * 10) / 10];
    } catch (e) {
        out.reason = 'error';
        out.error = e.message;
    } finally {
        Math.random = random;
        delete performance.now;
    }
    out.ms = Math.round((performance.now() - t0) * 10) / 10;
    return out;
}

// ---- Distance field: how far the ball has to travel to the goal, around what is fixed --------------------
// A grid over the world (cell px), with the cells inside or close to a fixed body closed, filled outwards from
// the goal zone. A ball behind a wall is then far from the goal even when it is near it in a straight line.
export const FIELD_CELL = 10;

function pointInPolygon(x, y, vs) {
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const a = vs[i], b = vs[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

function distToPolygon(x, y, vs) {
    let best = Infinity;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const a = vs[j], b = vs[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = dx * dx + dy * dy;
        const t = len > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len)) : 0;
        const d = Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
        if (d < best) best = d;
    }
    return best;
}

// Build the field for the level as it is loaded now (inside quietly(), after loadLevel)
export function buildField(goal, cell = FIELD_CELL) {
    const cols = Math.ceil(WORLD.w / cell);
    const rows = Math.ceil(WORLD.h / cell);
    const blocked = new Uint8Array(cols * rows);
    const fixed = Composite.allBodies(world).filter(b => b.isStatic && !b.isSensor && !(b.customMeta && b.customMeta.isArenaBound));
    const reach = cell * 0.6;
    for (const b of fixed) {
        const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
        for (const part of parts) {
            const vs = part.vertices;
            const bx0 = Math.max(0, Math.floor((part.bounds.min.x - reach) / cell));
            const bx1 = Math.min(cols - 1, Math.floor((part.bounds.max.x + reach) / cell));
            const by0 = Math.max(0, Math.floor((part.bounds.min.y - reach) / cell));
            const by1 = Math.min(rows - 1, Math.floor((part.bounds.max.y + reach) / cell));
            for (let r = by0; r <= by1; r++) {
                for (let q = bx0; q <= bx1; q++) {
                    const x = (q + 0.5) * cell, y = (r + 0.5) * cell;
                    if (pointInPolygon(x, y, vs) || distToPolygon(x, y, vs) < reach) blocked[r * cols + q] = 1;
                }
            }
        }
    }
    const dist = new Float32Array(cols * rows).fill(Infinity);
    const queue = [];
    for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
            const x = (q + 0.5) * cell, y = (r + 0.5) * cell;
            if (goalDistance({ x, y }, goal) <= cell / 2) {
                dist[r * cols + q] = 0;
                queue.push(r * cols + q);
            }
        }
    }
    // 8 neighbours, diagonal steps cost √2 cells; a queue with re-relaxation is enough at this size
    const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    for (let h = 0; h < queue.length; h++) {
        const i = queue[h];
        const q = i % cols, r = (i - q) / cols;
        for (const [sq, sr, cost] of steps) {
            const nq = q + sq, nr = r + sr;
            if (nq < 0 || nr < 0 || nq >= cols || nr >= rows) continue;
            const n = nr * cols + nq;
            if (blocked[n] && dist[n] !== 0) continue;
            const nd = dist[i] + cost * cell;
            if (nd < dist[n]) {
                dist[n] = nd;
                queue.push(n);
            }
        }
    }
    return { cell, cols, rows, dist, blocked };
}

// How far a point is from the goal along the field: a closed or unreached cell counts as its straight-line
// distance plus a penalty, so the search still has a slope to climb there
export function fieldAt(field, p) {
    const q = Math.floor(p.x / field.cell), r = Math.floor(p.y / field.cell);
    if (q < 0 || r < 0 || q >= field.cols || r >= field.rows) return 5000;
    const d = field.dist[r * field.cols + q];
    return Number.isFinite(d) ? d : 2500;
}

// Load a level and build its field (inside quietly())
export function fieldFor(def) {
    const c = loadLevel(def);
    return buildField(c.goal);
}

// ---- Stage 0's checks -----------------------------------------------------------------------------------

// Did the page start up whole? (as levelcheck.js: a module that timed out leaves spikes harmless). Spike
// Alley's ball, left alone, lands on the spikes in under 5 s.
export function booted() {
    return quietly(() => simulate(levelDef('spike-alley'), [], { steps: 300, rest: 0 }).reason === 'popped');
}

// How fast every campaign level runs with no pieces: a full run of `steps` steps (no early stop), and how long
// a run with early stops lasts. Saved to dev/lab/levelai-speed.json when served by dev/serve.py.
export async function speedTable(steps = 600, save = true) {
    if (!booted()) throw new Error('The page did not start up whole (spikes do not pop the ball): reload it and run again');
    const rows = [];
    quietly(() => {
        for (let i = 0; i < LEVEL_FILES.length; i++) {
            const def = LEVEL_FILES[i];
            const full = simulate(def, [], { steps, extend: steps, rest: 0 });
            const early = simulate(def, [], {});
            rows.push({
                index: i, id: def.level.id, tools: def.level.tools,
                bodies: def.bodies.length,
                stepsPerSec: Math.round(full.steps / (full.ms / 1000)),
                fullMs: full.ms,
                earlyReason: early.reason, earlySteps: early.steps, earlyMs: early.ms,
                solvedAlone: early.solved, error: full.error || early.error
            });
        }
    });
    const ms = rows.map(r => r.earlyMs).sort((a, b) => a - b);
    const summary = {
        levels: rows.length,
        medianEarlyMs: ms[Math.floor(ms.length / 2)],
        slowest: [...rows].sort((a, b) => b.earlyMs - a.earlyMs).slice(0, 8).map(r => `${r.id} ${r.earlyMs} ms`),
        solvedAlone: rows.filter(r => r.solvedAlone).map(r => r.id),
        errors: rows.filter(r => r.error).map(r => `${r.id}: ${r.error}`)
    };
    if (save) await saveLab('levelai-speed.json', { taken: new Date().toISOString(), steps, summary, rows });
    return summary;
}

// Write a JSON file to dev/lab/ through dev/serve.py (POST /__out/<name>)
export async function saveLab(name, data) {
    const res = await fetch(`/__out/${name}`, { method: 'POST', body: JSON.stringify(data, null, 1) });
    if (!res.ok) throw new Error(`Saving ${name} failed: ${res.status} (is the page served by dev/serve.py?)`);
}

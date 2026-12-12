// Plays every campaign level for a while, untouched, and measures what a change to the physics could change
// in it. Matter.js is gone (docs/box2d-port.md stage 5); its last results are kept, to compare against. The
// game doesn't load this module: from the console,
//     const lc = await import('/js/dev/levelcheck.js');
//     lc.run();                                // every level (or lc.run(from, to))
//     await lc.save();                         // dev/lab/levelcheck.json
//     await lc.compare();                      // the levels ranked by how differently they behave from
//                                              // Matter's last results (levelcheck-matter.json)
//     lc.driveLevel(i);                        // a car level, its car dropped in START and driven right
// run() first checks that the page started whole (a module that timed out leaves spikes harmless); if it
// throws, reload, or import('/js/main.js?boot=' + Date.now()) to start the page over.
// Each level is loaded as the level select loads it, gravity turned on, and stepped 600 times (10 s) with no
// pieces of the player's. Random numbers and body ids start over for each level, as in holelab.js.
import { exitChallenge, loadChallenge } from '../challenges/challenge.js';
import { CHALLENGES, LEVEL_FILES } from '../challenges/levels.js';
import { Composite, Engine, engine, setNextId, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { physicsStep } from '../loop.js';
import { clearCanvas } from '../scene/editing.js';
import { setGravityState } from '../scene/simulation.js';
import { buildCar, carDefaults } from '../tools/car.js';

const FIRST_ID = 1000000;
const STEP_MS = 1000 / 60;
const STEPS = 600;
const SETTLE = 60; // steps: what moves in the first second moves by itself
const MOVED = 5; // px: a body that went further than this in the first second didn't rest
const ENGINE = 'box2d';

export const results = {};

// mulberry32, as holelab.js
function seededRandom(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const r1 = x => Math.round(x * 10) / 10;
const inWorld = b => b.position.x > -50 && b.position.x < WORLD.w + 50 && b.position.y > -50 && b.position.y < WORLD.h + 50;
const small = b => !!(b.customMeta && (b.customMeta.isFluid || b.customMeta.isJellyNode));

// How far a joint's ends are apart beyond its length (px)
function stretchOf(c) {
    const a = c.bodyA ? { x: c.bodyA.position.x + c.pointA.x, y: c.bodyA.position.y + c.pointA.y } : c.pointA;
    const b = c.bodyB ? { x: c.bodyB.position.x + c.pointB.x, y: c.bodyB.position.y + c.pointB.y } : c.pointB;
    return Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - (c.length || 0));
}

function stiffJoints() {
    return Composite.allConstraints(world).filter(c => (c.stiffness === undefined || c.stiffness >= 0.5) && !(c.label || '').includes('Mouse'));
}

// One level, stepped `steps` times: what happened to it. setup(challenge), if given, runs once the level is
// built and gravity is on (to try a change on it).
export function runLevel(index, steps = STEPS, setup = null) {
    const errors = [];
    const random = Math.random;
    const error = console.error;
    Math.random = seededRandom(20240229);
    performance.now = () => -1e12; // as holelab.js: sparks rationed by the clock stay off
    console.error = (...a) => {
        errors.push(String(a.map(x => (x && x.message) || x).join(' ')).slice(0, 200));
        error.apply(console, a);
    };
    const t0 = Date.now();
    try {
        setNextId(FIRST_ID);
        clearCanvas(true);
        Engine.update(engine, STEP_MS);
        state.stepCounter = 0;
        state.gravityDir = 'down';
        loadChallenge(index);
        setGravityState(true, true);
        const c = state.challenge;
        if (setup) setup(c);
        const hero = c && c.hero;
        const all0 = Composite.allBodies(world);
        const loose0 = all0.filter(b => !b.isStatic);
        const start = new Map(loose0.map(b => [b.id, { x: b.position.x, y: b.position.y }]));
        const joints0 = stiffJoints();
        const out = {
            index, id: LEVEL_FILES[index].level.id || null, title: CHALLENGES[index].title, engine: ENGINE,
            bodies0: all0.length, loose0: loose0.length, joints0: Composite.allConstraints(world).length,
            nan: 0, nanAt: null, maxSpeed: 0, maxSpeedBody: null, maxSpin: 0, stretch1: 0, stretch60: 0,
            hero: null, path: [], errors
        };
        const heroStart = hero ? { x: hero.position.x, y: hero.position.y } : null;
        let travelled = 0;
        let last = heroStart;
        for (let i = 1; i <= steps; i++) {
            try {
                physicsStep();
            } catch (e) {
                errors.push(`step ${i} threw: ${e.message}`);
                break;
            }
            const all = Composite.allBodies(world);
            for (const b of all) {
                if (b.isStatic) continue;
                const v = b.velocity;
                if (!Number.isFinite(b.position.x + b.position.y + v.x + v.y + b.angle + b.angularVelocity)) {
                    out.nan++;
                    if (out.nanAt === null) out.nanAt = i;
                    continue;
                }
                const s = Math.hypot(v.x, v.y);
                if (s > out.maxSpeed) {
                    out.maxSpeed = s;
                    out.maxSpeedBody = `${b.label} ${b.id}${small(b) ? ' (small)' : ''} at step ${i}`;
                }
                if (Math.abs(b.angularVelocity) > out.maxSpin) out.maxSpin = Math.abs(b.angularVelocity);
            }
            if (i <= SETTLE) {
                for (const j of joints0) {
                    if (!Composite.allConstraints(world).includes(j)) continue;
                    const s = stretchOf(j);
                    if (i === 1 && s > out.stretch1) out.stretch1 = s;
                    if (s > out.stretch60) out.stretch60 = s;
                }
            }
            if (i === SETTLE) {
                const moved = [];
                for (const b of loose0) {
                    const p = start.get(b.id);
                    const d = Math.hypot(b.position.x - p.x, b.position.y - p.y);
                    if (d > MOVED && b !== hero && !small(b)) moved.push([b.id, r1(d)]);
                }
                out.movedIn1s = moved.length;
                out.movedList = moved.sort((a, b) => b[1] - a[1]).slice(0, 6);
                out.at1s = Object.fromEntries(loose0.filter(b => !small(b)).map(b => [b.id, [r1(b.position.x), r1(b.position.y)]]));
            }
            if (hero && last) {
                travelled += Math.hypot(hero.position.x - last.x, hero.position.y - last.y);
                last = { x: hero.position.x, y: hero.position.y };
            }
            if (hero && i % 60 === 0) out.path.push([r1(hero.position.x), r1(hero.position.y)]);
        }
        const all = Composite.allBodies(world);
        const now = new Set(all);
        const loose = all.filter(b => !b.isStatic);
        out.bodiesEnd = all.length;
        out.looseEnd = loose.length;
        out.looseInWorld = loose.filter(inWorld).length;
        out.looseGone = loose0.filter(b => !now.has(b)).length;
        out.looseOut = loose0.filter(b => now.has(b) && !inWorld(b)).length;
        out.jointsEnd = Composite.allConstraints(world).length;
        out.end = Object.fromEntries(loose0.filter(b => !small(b)).map(b => [b.id, now.has(b) ? [r1(b.position.x), r1(b.position.y)] : null]));
        out.smallCount = loose0.filter(small).length;
        out.smallLeft = loose0.filter(b => small(b) && now.has(b) && inWorld(b)).length;
        if (hero) {
            out.hero = {
                start: [r1(heroStart.x), r1(heroStart.y)],
                end: [r1(hero.position.x), r1(hero.position.y)],
                travelled: r1(travelled),
                gone: !now.has(hero) || !!(hero.customMeta && hero.customMeta.consumed),
                solved: !!c.solved,
                goal: c.goal
            };
        }
        out.maxSpeed = r1(out.maxSpeed);
        out.maxSpin = Math.round(out.maxSpin * 1000) / 1000;
        out.stretch1 = r1(out.stretch1);
        out.stretch60 = r1(out.stretch60);
        out.ms = Date.now() - t0;
        return out;
    } catch (e) {
        errors.push(`load threw: ${e.message}`);
        return { index, title: CHALLENGES[index].title, engine: ENGINE, errors };
    } finally {
        Math.random = random;
        console.error = error;
        delete performance.now;
    }
}

// Did the page start up whole? With several tabs loading at once a module request can time out; the page
// then runs without some of main.js's set-up (the collision handler: spikes don't pop the ball), and its
// numbers mean nothing. Spike Alley's ball, left alone, lands on the spikes in under 5 s.
function booted() {
    const spikes = LEVEL_FILES.findIndex(def => def.level.id === 'spike-alley');
    const r = runLevel(spikes, 300);
    return !!(r.hero && r.hero.gone);
}

// Runs levels from..to-1, leaving the saved game, progress and settings as they were
export function run(from = 0, to = LEVEL_FILES.length, steps = STEPS) {
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    const paused = state.menuPaused;
    state.menuPaused = true;
    try {
        if (!booted()) throw new Error('The page did not start up whole (spikes do not pop the ball): reload it and run again');
        for (let i = from; i < to; i++) results[i] = runLevel(i, steps);
    } finally {
        clearCanvas(true);
        exitChallenge();
        state.gravityDir = 'down';
        setGravityState(false, true);
        localStorage.clear();
        Object.keys(kept).forEach(k => localStorage.setItem(k, kept[k]));
        state.menuPaused = paused;
    }
    return Object.keys(results).length;
}

// A car level played the simple way: the level's own car dropped near the top of its START area (lower down
// it can be in the ground), driven right with the key held the whole time. Returns runLevel's record plus
// where the car got to.
export function driveLevel(index, steps = 900) {
    const def = LEVEL_FILES[index].level;
    const zone = def.carZone;
    let car = null;
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    const paused = state.menuPaused;
    state.menuPaused = true;
    try {
        const out = runLevel(index, steps, () => {
            const made = buildCar({ ...carDefaults(def.toolSettings.car.type), ...def.toolSettings.car },
                { x: zone.x + zone.w / 2, y: zone.y + 30 }, 1);
            worldAdd([...made.bodies, ...made.constraints]);
            state.thrusters.push(...made.thrusters);
            car = made.bodies[0];
            state.driveInput = 1;
        });
        out.car = car && { x: r1(car.position.x), y: r1(car.position.y), angle: r1(car.angle) };
        return out;
    } finally {
        state.driveInput = 0;
        clearCanvas(true);
        exitChallenge();
        state.gravityDir = 'down';
        setGravityState(false, true);
        localStorage.clear();
        Object.keys(kept).forEach(k => localStorage.setItem(k, kept[k]));
        state.menuPaused = paused;
    }
}

export async function save() {
    await fetch('/__out/levelcheck.json', { method: 'POST', body: JSON.stringify(results) });
    return Object.keys(results).length;
}

async function load(file) {
    return (await fetch(`/__lab/${file}`, { cache: 'reload' })).json();
}

// The levels side by side, the most different first. Each row: why it differs.
export async function compare() {
    const m = await load('levelcheck-matter.json');
    const b = await load('levelcheck.json');
    const rows = [];
    for (const k of Object.keys(m)) {
        const a = m[k];
        const z = b[k];
        if (!z) continue;
        const notes = [];
        let score = 0;
        if (z.errors.length) {
            notes.push(`errors: ${z.errors.slice(0, 2).join(' | ')}`);
            score += 100;
        }
        if (z.nan) {
            notes.push(`NaN from step ${z.nanAt}`);
            score += 100;
        }
        if (a.hero && z.hero) {
            const d = Math.hypot(a.hero.end[0] - z.hero.end[0], a.hero.end[1] - z.hero.end[1]);
            if (d > 40) {
                notes.push(`ball ends ${Math.round(d)} px apart (${a.hero.end} | ${z.hero.end})`);
                score += Math.min(40, d / 10);
            }
            if (a.hero.gone !== z.hero.gone) {
                notes.push(`ball ${a.hero.gone ? 'lost' : 'kept'} | ${z.hero.gone ? 'lost' : 'kept'}`);
                score += 30;
            }
            if (a.hero.solved !== z.hero.solved) {
                notes.push(`solves by itself ${a.hero.solved} | ${z.hero.solved}`);
                score += 30;
            }
            if (Math.abs(a.hero.travelled - z.hero.travelled) > Math.max(60, 0.3 * a.hero.travelled)) {
                notes.push(`ball travels ${a.hero.travelled} | ${z.hero.travelled} px`);
                score += 5;
            }
        }
        // Loose pieces (not drops or beads) that end far from where they end under Matter
        let far = 0;
        let lost = 0;
        for (const id of Object.keys(a.end || {})) {
            const p = a.end[id];
            const q = (z.end || {})[id];
            if (!p || !q) {
                if (!!p !== !!q) lost++;
                continue;
            }
            if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 40) far++;
        }
        if (far > 0) {
            notes.push(`${far} of ${Object.keys(a.end || {}).length} pieces end >40 px apart`);
            score += far * 2;
        }
        if (lost > 0) {
            notes.push(`${lost} pieces gone under one engine only`);
            score += lost * 2;
        }
        if (a.movedIn1s !== z.movedIn1s) {
            notes.push(`moving in the first second: ${a.movedIn1s} | ${z.movedIn1s}`);
            score += Math.abs(a.movedIn1s - z.movedIn1s) * 2;
        }
        if (a.jointsEnd - a.joints0 !== z.jointsEnd - z.joints0) {
            notes.push(`joints ${a.joints0}→${a.jointsEnd} | ${z.joints0}→${z.jointsEnd}`);
            score += 5;
        }
        if (z.stretch60 > Math.max(5, a.stretch60 * 2)) {
            notes.push(`joints stretch up to ${a.stretch60} | ${z.stretch60} px in the first second`);
            score += 5;
        }
        if (z.maxSpeed > Math.max(30, a.maxSpeed * 1.5)) {
            notes.push(`fastest ${a.maxSpeed} | ${z.maxSpeed} px/step (${z.maxSpeedBody})`);
            score += 10;
        }
        if (a.smallCount && Math.abs(a.smallLeft - z.smallLeft) > Math.max(10, a.smallCount * 0.1)) {
            notes.push(`drops/beads left ${a.smallLeft} | ${z.smallLeft} of ${a.smallCount}`);
            score += 5;
        }
        if (a.looseOut !== z.looseOut) {
            notes.push(`out of the world ${a.looseOut} | ${z.looseOut}`);
            score += 3;
        }
        rows.push({ index: a.index, title: a.title, score: Math.round(score), notes, ms: `${a.ms} | ${z.ms}` });
    }
    return rows.sort((p, q) => q.score - p.score);
}

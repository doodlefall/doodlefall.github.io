// Engine comparison, for the port to Box2D (docs/box2d-port.md): fixed scenes that measure what a player
// sees (how far a box must fall to break a pane of glass, how high a jelly bounces, how far a car gets in two
// seconds), run under each engine and shown side by side. The game doesn't load this module: import it from
// the console on the Sandbox screen, once at / and once at /?engine=box2d:
//     const cmp = await import('/js/dev/compare.js');
//     await cmp.run();                 // every scene; or cmp.run(['glass', 'car']) for some
//     await cmp.table();               // after a run under each engine: both side by side
// run() saves its results through dev/serve.py, in dev/lab/compare-<engine>.json. The scenes leave the
// sandbox empty and the saved scene, progress and settings as they were.
import { Body, Composite, Constraint, usingBox2D, world, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { moveGrabbed } from '../physics/body-utils.js';
import { createSoftBodyJellyStroke } from '../physics/jelly.js';
import { blast } from '../toys/bomb.js';
import { buildCar, carDefaults } from '../tools/car.js';
import { clearCanvas } from '../scene/editing.js';
import { setGravityState } from '../scene/simulation.js';
import { kit } from '../challenges/levels.js';
import { ball, box, drops, go, jelly, reset, step } from './holelab.js';

const ENGINE = usingBox2D ? 'box2d' : 'matter';
const K = kit((x, y) => ({ x, y }));

const alive = b => Composite.allBodies(world).includes(b);
const loose = () => Composite.allBodies(world).filter(b => !b.isStatic && !(b.customMeta && b.customMeta.isArenaBound));
const round = (v, k = 1) => Math.round(v * 10 ** k) / 10 ** k;

// The top of the floor: things rest on it
function floorTop() {
    const floor = Composite.allBodies(world).filter(b => b.customMeta && b.customMeta.isArenaBound)
        .sort((a, b) => (b.bounds.max.x - b.bounds.min.x) - (a.bounds.max.x - a.bounds.min.x))[0];
    return floor ? floor.bounds.min.y : 900;
}

// The lowest of the heights at which test(h) is true, or null if none
function lowest(heights, test) {
    for (const h of heights) if (test(h)) return h;
    return null;
}

// How many of the beads lie inside the outline (the convex hull) of the other jelly's beads
function beadsInside(beads, other) {
    const hull = convexHull(other.map(b => b.position));
    let n = 0;
    for (const b of beads) {
        let inside = hull.length > 2;
        for (let i = 0; i < hull.length && inside; i++) {
            const p = hull[i], q = hull[(i + 1) % hull.length];
            if ((q.x - p.x) * (b.position.y - p.y) - (q.y - p.y) * (b.position.x - p.x) < 0) inside = false;
        }
        if (inside) n++;
    }
    return n;
}

function convexHull(points) {
    const pts = points.map(p => ({ x: p.x, y: p.y })).sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [], upper = [];
    for (const p of pts) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
    }
    for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
    }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
}

const HEIGHTS = [5, 10, 20, 30, 45, 60, 80, 100, 130, 160, 200, 260, 330, 420, 520, 640];
const SPEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 17, 20, 24, 28, 34, 40];

export const SCENES = {
    // How fast a 40 px wooden box must hit a pane of glass lying on the floor to break it (px/step)
    glassHit() {
        return {
            breaksAt: lowest(SPEEDS, v => {
                reset();
                const top = floorTop();
                const pane = box(800, top - 6, 120, 12, 'glass');
                const stone = box(800, top - 12 - 22, 40, 40, 'wood');
                go();
                Body.setVelocity(stone, { x: 0, y: v });
                step(30);
                return !alive(pane);
            })
        };
    },
    // How far a pane of glass must fall flat onto the floor to break (px)
    glassFall() {
        return {
            breaksFrom: lowest(HEIGHTS, h => {
                reset();
                const pane = box(800, floorTop() - 6 - h, 120, 12, 'glass');
                go();
                step(150);
                return !alive(pane);
            })
        };
    },
    // How fast a 40 px stone must hit a block of TNT to light its fuse (px/step)
    tnt() {
        return {
            lightsAt: lowest(SPEEDS, v => {
                reset();
                const top = floorTop();
                const tnt = box(800, top - 18, 36, 36, 'tnt');
                const stone = box(800, top - 36 - 22, 40, 40, 'stone');
                go();
                Body.setVelocity(stone, { x: 0, y: v });
                step(20);
                return !alive(tnt) || tnt.customMeta.fuse > 0;
            })
        };
    },
    // A balloon on its own, and one tied to a 30 px box: how far each rises in 2 s
    balloon() {
        reset();
        const top = floorTop();
        const free = ball(500, top - 300, 22, 'balloon');
        const load = box(1000, top - 15, 30, 30);
        const [tied, string] = K.balloon(1000, top - 120, 24, load, { x: 0, y: -15 });
        worldAdd([tied, string]);
        const y0 = free.position.y;
        const l0 = load.position.y;
        go();
        step(120);
        return { freeRise: round(y0 - free.position.y), loadRise: round(l0 - load.position.y) };
    },
    // A pool of water between two walls, packed as settled drops lie and loosely: its surface before and
    // after 3 s, and how fast its drops still move
    pool() {
        const out = {};
        for (const packed of [true, false]) {
            reset();
            const top = floorTop();
            box(590, top - 100, 20, 200, null, true);
            box(1010, top - 100, 20, 200, null, true);
            const list = K.pool(600, top - 150, 1000, top, 'water', packed);
            worldAdd(list);
            const surface = () => {
                const ys = list.filter(alive).map(d => d.position.y).sort((a, b) => a - b);
                return ys[Math.floor(ys.length * 0.05)];
            };
            const s0 = surface();
            go();
            step(180);
            const speeds = list.filter(alive).map(d => d.speed).sort((a, b) => a - b);
            const name = packed ? 'packed' : 'loose';
            out[name + 'Drops'] = list.length;
            out[name + 'Slump'] = round(surface() - s0);
            out[name + 'MedianSpeed'] = round(speeds[speeds.length >> 1], 3);
            out[name + 'MaxSpeed'] = round(speeds[speeds.length - 1], 2);
        }
        return out;
    },
    // 400 grains of sand poured from one spot: how high and wide the pile ends
    sand() {
        reset();
        const top = floorTop();
        const grains = [];
        go();
        for (let i = 0; i < 40; i++) {
            grains.push(...drops(780 + (i % 2) * 2, top - 300, 10, 'sand', 10, 3.6));
            step(6);
        }
        step(240);
        const left = grains.filter(alive);
        const xs = left.map(g => g.position.x).sort((a, b) => a - b);
        const ys = left.map(g => g.position.y).sort((a, b) => a - b);
        return {
            height: round(top - ys[Math.floor(ys.length * 0.02)]),
            width: round(xs[Math.floor(xs.length * 0.98)] - xs[Math.floor(xs.length * 0.02)]),
            stillMoving: left.filter(g => g.speed > 0.2).length
        };
    },
    // Acid poured on a wooden block: how much of the block is left after 5 s
    acid() {
        reset();
        const top = floorTop();
        const block = box(800, top - 30, 120, 60, 'wood');
        const area0 = block.area;
        go();
        drops(760, top - 90, 64, 'acid', 16);
        step(300);
        const pieces = loose().filter(b => b.customMeta && b.customMeta.material === 'wood');
        return { woodLeft: round(pieces.reduce((s, b) => s + b.area, 0) / area0, 2), pieces: pieces.length };
    },
    // A heavy stone dropped on a pane of glass: how many shards
    shatter() {
        reset();
        const top = floorTop();
        box(800, top - 6, 160, 12, 'glass');
        box(800, top - 400, 60, 60, 'stone');
        go();
        step(120);
        return { shards: loose().filter(b => b.customMeta && b.customMeta.material === 'glass').length };
    },
    // A jelly dropped 200 px onto the floor: how far it squashes, how high it bounces, how it rests
    jelly() {
        reset();
        const top = floorTop();
        const j = jelly(800, top - 260, 16);
        const nodes = j.bodies;
        const bottom = () => Math.max(...nodes.map(n => n.position.y + n.circleRadius));
        const height = () => bottom() - Math.min(...nodes.map(n => n.position.y - n.circleRadius));
        const h0 = height();
        go();
        let squash = h0;
        let touched = false;
        let bounce = 0;
        let lowestCentre = 0;
        for (let i = 0; i < 300; i++) {
            step(1);
            const c = nodes.reduce((s, n) => s + n.position.y, 0) / nodes.length;
            if (!touched && bottom() >= top - 1) {
                touched = true;
                lowestCentre = c;
            }
            if (touched) {
                squash = Math.min(squash, height());
                lowestCentre = Math.max(lowestCentre, c);
                bounce = Math.max(bounce, lowestCentre - c);
            }
        }
        const speeds = nodes.map(n => n.speed);
        return {
            squash: round(squash / h0, 2), bounce: round(bounce), restHeight: round(height() / h0, 2),
            maxSpeed: round(Math.max(...speeds), 2)
        };
    },
    // A jelly ribbon dropped across a peg: does it hang there in one piece, and does it come to rest
    ribbon() {
        reset();
        const top = floorTop();
        box(800, top - 200, 24, 24, null, true);
        const pts = [];
        for (let x = 600; x <= 1000; x += 10) pts.push({ x, y: top - 300 });
        const made = createSoftBodyJellyStroke(pts, 18, '#ec4899');
        worldAdd([...made.bodies, ...made.constraints]);
        go();
        step(300);
        const nodes = made.bodies;
        const xs = nodes.map(n => n.position.x);
        const ys = nodes.map(n => n.position.y);
        let crossed = 0; // beads lying inside another bead of the ribbon, not its neighbour
        for (let i = 0; i < nodes.length; i++) {
            for (let k = i + 1; k < nodes.length; k++) {
                if (Math.hypot(xs[i] - xs[k], ys[i] - ys[k]) < nodes[i].circleRadius * 0.6) crossed++;
            }
        }
        return {
            hangs: Math.max(...ys) < top - 2 ? 1 : 0, span: round(Math.max(...xs) - Math.min(...xs)),
            drop: round(Math.max(...ys) - (top - 200)), crossed, maxSpeed: round(Math.max(...nodes.map(n => n.speed)), 2)
        };
    },
    // A jelly dropped on another: how many of the beads of one end up inside the other, how high they stack
    jellies() {
        reset();
        const top = floorTop();
        const below = jelly(800, top - 60, 24);
        const above = jelly(812, top - 260, 24);
        go();
        let inside = 0;
        for (let i = 0; i < 300; i++) {
            step(1);
            inside = Math.max(inside, beadsInside(above.bodies, below.bodies) + beadsInside(below.bodies, above.bodies));
        }
        const all = [...below.bodies, ...above.bodies];
        return {
            inside,
            stack: round(top - Math.min(...all.map(b => b.bounds.min.y))),
            maxSpeed: round(Math.max(...all.map(b => b.speed)), 2)
        };
    },
    // The longest ribbon the brush makes (78 points: 156 beads), let fall upright onto the floor, where it
    // folds over onto itself: beads lying in each other, and how long a step takes with it (ms)
    heap() {
        reset();
        const top = floorTop();
        const pts = [];
        for (let y = top - 60; y >= top - 1700; y -= 10) pts.push({ x: 800 + Math.sin(y / 40) * 6, y });
        const made = createSoftBodyJellyStroke(pts, 18, '#ec4899');
        worldAdd([...made.bodies, ...made.constraints]);
        go();
        step(10);
        const t = performance.now();
        step(300);
        const msPerStep = (performance.now() - t) / 300;
        const nodes = made.bodies;
        let crossed = 0;
        for (let i = 0; i < nodes.length; i++) {
            for (let k = i + 1; k < nodes.length; k++) {
                if (Math.hypot(nodes[i].position.x - nodes[k].position.x, nodes[i].position.y - nodes[k].position.y) < nodes[i].circleRadius * 0.6) crossed++;
            }
        }
        return {
            beads: nodes.length, springs: made.constraints.length, crossed,
            height: round(top - Math.min(...nodes.map(n => n.bounds.min.y))),
            maxSpeed: round(Math.max(...nodes.map(n => n.speed)), 2), msPerStep: round(msPerStep, 2)
        };
    },
    // Cars on the flat: how far each drives in 2 s with the key held, then how far it rolls once braking
    car() {
        const out = {};
        for (const type of ['racer', 'buggy', 'monster', 'bus']) {
            reset();
            const top = floorTop();
            const made = buildCar(carDefaults(type), { x: 300, y: top - 60 }, 1);
            worldAdd([...made.bodies, ...made.constraints]);
            state.thrusters.push(...made.thrusters);
            const body = made.bodies[0];
            go();
            step(60);
            const x0 = body.position.x;
            state.driveInput = 1;
            step(120);
            const driven = body.position.x - x0;
            const speed = body.velocity.x;
            state.driveInput = 0;
            state.brakeHeld = true;
            const x1 = body.position.x;
            step(60);
            state.brakeHeld = false;
            out[type] = `${round(driven)} px, ${round(speed, 2)} px/step, brakes in ${round(body.position.x - x1)} px, tilt ${round(body.angle, 2)}`;
        }
        state.driveInput = 0;
        return out;
    },
    // A racer with each extra (and the ice tyres), driven 2 s: how far, and how much it tilted on the way
    extras() {
        const out = {};
        const kinds = { trailer: { trailer: true }, balloons: { balloons: true }, plow: { plow: true }, booster: { booster: true }, auto: { drive: 'auto' }, ice: { tyre: 'ice' } };
        for (const [name, extra] of Object.entries(kinds)) {
            reset();
            const top = floorTop();
            const made = buildCar({ ...carDefaults('racer'), ...extra }, { x: 300, y: top - 60 }, 1);
            worldAdd([...made.bodies, ...made.constraints]);
            state.thrusters.push(...made.thrusters);
            const body = made.bodies[0];
            go();
            step(60);
            const x0 = body.position.x;
            let tilt = 0;
            state.driveInput = name === 'auto' ? 0 : 1;
            if (name === 'booster') state.thrusters.forEach(t => { t.autoFire = true; });
            for (let i = 0; i < 120; i++) {
                step(1);
                tilt = Math.max(tilt, Math.abs(body.angle));
            }
            state.driveInput = 0;
            out[name] = `${round(body.position.x - x0)} px, tilt up to ${round(tilt, 2)}, ${made.bodies.length} bodies, ${made.constraints.length} joints`;
        }
        state.thrusters.length = 0;
        return out;
    },
    // A buggy and a monster truck dropped 120 px: how far the body sinks towards its wheels on landing, and
    // how many steps it takes to settle
    suspension() {
        const out = {};
        for (const type of ['racer', 'buggy', 'monster']) {
            reset();
            const top = floorTop();
            const made = buildCar(carDefaults(type), { x: 800, y: top - 180 }, 1);
            worldAdd([...made.bodies, ...made.constraints]);
            const body = made.bodies[0];
            const wheels = made.bodies.filter(b => b.customMeta && b.customMeta.carWheel);
            const gap = () => wheels.reduce((s, w) => s + (w.position.y - body.position.y), 0) / wheels.length;
            const g0 = gap();
            go();
            let least = g0;
            let settled = -1;
            const gaps = [];
            for (let i = 0; i < 240; i++) {
                step(1);
                gaps.push(gap());
                least = Math.min(least, gaps[i]);
            }
            const rest = gaps[gaps.length - 1];
            for (let i = gaps.length - 1; i >= 0; i--) if (Math.abs(gaps[i] - rest) > 1) { settled = i + 1; break; }
            out[type] = `sinks ${round(g0 - least)} px, rests ${round(g0 - rest)} px in, settled by step ${settled}`;
        }
        return out;
    },
    // Without gravity: a wheel on a motorised pin to the world, and a bar on one in the middle of a box,
    // after 1 s: how fast each turns, and the box
    motor() {
        reset();
        const wheel = ball(500, 400, 30);
        worldAdd(Constraint.create({
            bodyA: wheel, pointA: { x: 0, y: 0 }, pointB: { x: 500, y: 400 }, length: 0, stiffness: 0.95, damping: 0.05,
            customMeta: { jointType: 'pin', motorEnabled: true, motorSpeed: 5 }
        }));
        const base = box(1000, 400, 160, 60);
        const rotor = box(1000, 400, 120, 16);
        worldAdd(Constraint.create({
            bodyA: base, pointA: { x: 0, y: 0 }, bodyB: rotor, pointB: { x: 0, y: 0 }, length: 0, stiffness: 0.95, damping: 0.05,
            customMeta: { jointType: 'pin', motorEnabled: true, motorSpeed: 5 }
        }));
        rotor.collisionFilter.group = base.collisionFilter.group = -999;
        step(60);
        return {
            worldPin: round(wheel.angularVelocity, 3), barOnBox: round(rotor.angularVelocity - base.angularVelocity, 3),
            box: round(base.angularVelocity, 3)
        };
    },
    // A box hanging from a fixed point on a breakable rod, hit from above by a 60 px stone: how fast the stone
    // must come to break the rod (px/step); and the same box dragged down with the grab tool (moved and
    // stopped every step, as the pointer does): how fast a drag breaks it (px/step)
    breakable() {
        const hang = () => {
            const held = box(800, 400, 60, 30);
            const rod = Constraint.create({
                bodyA: held, pointA: { x: 0, y: 0 }, pointB: { x: 800, y: 300 }, length: 100, stiffness: 0.95, damping: 0.05,
                customMeta: { jointType: 'rod', breakStress: 18 }
            });
            worldAdd(rod);
            return { held, broken: () => !Composite.allConstraints(world).includes(rod) };
        };
        return {
            hitBreaksAt: lowest(SPEEDS, v => {
                reset();
                const { broken } = hang();
                const stone = box(800, 400 - 15 - 32, 60, 60, 'stone');
                go();
                Body.setVelocity(stone, { x: 0, y: v });
                step(30);
                return broken();
            }),
            dragBreaksAt: lowest(SPEEDS, v => {
                reset();
                const { held, broken } = hang();
                go();
                // As the grab tool drags (input/pointer.js), with the world running
                state.menuPaused = false;
                state.grabbedBody = held;
                const to = { x: held.position.x, y: held.position.y };
                for (let i = 0; i < 20 && !broken(); i++) {
                    to.x += v * 0.6;
                    to.y += v * 0.8;
                    state.grabPrevPos = { x: to.x, y: to.y };
                    moveGrabbed(held, to.x, to.y);
                    step(1);
                }
                state.grabbedBody = null;
                state.menuPaused = true;
                return broken();
            })
        };
    },
    // A bomb going off beside three boxes: how fast each flies off
    bomb() {
        reset();
        const top = floorTop();
        const boxes = [box(740, top - 20, 40, 40), box(860, top - 30, 60, 60), box(1000, top - 15, 30, 30)];
        go();
        step(10);
        blast({ x: 800, y: top - 10 }, 200, 1);
        step(1);
        return { speeds: boxes.map(b => round(b.speed, 2)).join(' / ') };
    },
    // A portal pair: a ball dropped into one end comes out of the other as fast as it went in
    portal() {
        reset();
        const top = floorTop();
        state.portals.push({ a: { x: 600, y: top - 100 }, b: { x: 1100, y: top - 600 }, r: 40, color: '#a855f7', id: 'cmp' });
        const b = ball(600, top - 400, 12);
        go();
        let before = 0;
        let after = 0;
        for (let i = 0; i < 120 && !after; i++) {
            const x = b.position.x;
            const v = b.speed;
            step(1);
            if (b.position.x - x > 200) after = b.speed;
            else before = v;
        }
        state.portals.length = 0;
        return { speedIn: round(before, 2), speedOut: round(after, 2) };
    }
};

// Runs the scenes and saves what they measured. Leaves the sandbox empty, the saved data as it was.
export async function run(names = Object.keys(SCENES)) {
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    const paused = state.menuPaused;
    const results = {};
    try {
        for (const name of names) {
            const t = performance.now();
            try {
                results[name] = SCENES[name]();
            } catch (err) {
                results[name] = { error: String(err && err.message) };
            }
            results[name].ms = Math.round(performance.now() - t);
        }
    } finally {
        state.grabbedBody = null;
        state.driveInput = 0;
        state.brakeHeld = false;
        clearCanvas(true);
        state.gravityDir = 'down';
        setGravityState(false, true);
        localStorage.clear();
        Object.keys(kept).forEach(k => localStorage.setItem(k, kept[k]));
        state.menuPaused = paused;
    }
    let saved = {};
    try {
        saved = await (await fetch(`/__lab/compare-${ENGINE}.json`, { cache: 'reload' })).json();
    } catch {
        saved = {};
    }
    Object.assign(saved, results);
    await fetch(`/__out/compare-${ENGINE}.json`, { method: 'POST', body: JSON.stringify(saved, null, 1) });
    return results;
}

// Both engines' last results, scene by scene: { scene: { measure: 'matter | box2d' } }
export async function table() {
    const load = async e => {
        try {
            return await (await fetch(`/__lab/compare-${e}.json`, { cache: 'reload' })).json();
        } catch {
            return {};
        }
    };
    const m = await load('matter');
    const b = await load('box2d');
    const out = {};
    for (const scene of new Set([...Object.keys(m), ...Object.keys(b)])) {
        const keys = new Set([...Object.keys(m[scene] || {}), ...Object.keys(b[scene] || {})]);
        out[scene] = {};
        for (const k of keys) {
            if (k === 'ms') continue;
            const show = v => (v === undefined ? '-' : typeof v === 'object' ? JSON.stringify(v) : v);
            out[scene][k] = `${show((m[scene] || {})[k])}  |  ${show((b[scene] || {})[k])}`;
        }
    }
    return out;
}

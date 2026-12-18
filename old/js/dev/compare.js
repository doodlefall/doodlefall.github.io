// Engine comparison, for the port to Box2D (docs/box2d-port.md): fixed scenes that measure what a player
// sees (how far a box must fall to break a pane of glass, how high a jelly bounces, how far a car gets in two
// seconds). Matter.js is gone (docs/box2d-port.md stage 5); its last results are kept, and table() shows
// them next to the game's. The game doesn't load this module: import it from the console on the Sandbox
// screen:
//     const cmp = await import('/js/dev/compare.js');
//     await cmp.run();                 // every scene; or cmp.run(['glass', 'car']) for some
//     await cmp.table();               // Matter's last results and these side by side
// run() saves its results through dev/serve.py, in dev/lab/compare.json; Matter's are in
// compare-matter.json. The scenes leave the sandbox empty and the saved scene, progress and settings as
// they were.
import { Body, Composite, Constraint, world, worldAdd, worldRemove } from '../core/engine.js';
import { state } from '../core/state.js';
import { moveGrabbed } from '../physics/body-utils.js';
import { createSoftBodyJellyStroke } from '../physics/jelly.js';
import { blast } from '../toys/bomb.js';
import { buildCar, carDefaults } from '../tools/car.js';
import { clearCanvas } from '../scene/editing.js';
import { applyGravityDirection, setGravityState } from '../scene/simulation.js';
import { kit } from '../challenges/levels.js';
import { lightFuseOf } from '../physics/materials.js';
import { buildGround } from '../terrain/build.js';
import { orbitSpeed, path, predictPath } from '../toys/holes/orbits.js';
import { HOLE_SCENES, ball, box, drops, go, hole, jelly, reset, step, stroke } from './holelab.js';
import { makeHero } from '../challenges/kit.js';
import { onImpact } from '../physics/contacts.js';
import { createNoteBlock } from '../toys/notes.js';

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

// Gravity off, with the holes' own pull only
function zeroG() {
    go('zero');
    applyGravityDirection('zero', false, true);
}

const looseBodies = () => Composite.allBodies(world).filter(b => !b.isStatic && !(b.customMeta && b.customMeta.isArenaBound));
const eatenSoFar = () => state.attractors.reduce((sum, w) => sum + (w.eaten || 0), 0);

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
    // A long ribbon (78 points: 156 beads, the brush's longest until the cap tripled), let fall upright onto
    // the floor, where it folds over onto itself: beads lying in each other, and how long a step takes with it (ms)
    heap() {
        reset();
        const top = floorTop();
        const pts = [];
        // The path ends between the 78th and 79th resampled point (17.1 px apart at thickness 18)
        let along = 0;
        for (let y = top - 60; y >= top - 1700; y -= 10) {
            const p = { x: 800 + Math.sin(y / 40) * 6, y };
            if (pts.length) along += Math.hypot(p.x - pts[pts.length - 1].x, p.y - pts[pts.length - 1].y);
            if (along >= 77.9 * 17.1) break;
            pts.push(p);
        }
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
    // ---- Black holes ----
    // holelab's hole scenes (holes as they were before the traits), 10 s each: how many loose things are
    // left, how much the holes ate, and how long a step takes
    holes() {
        const out = {};
        for (const name of Object.keys(HOLE_SCENES)) {
            reset();
            HOLE_SCENES[name]();
            if (name === 'zeroG') zeroG();
            else go();
            const t = performance.now();
            step(600);
            const ms = (performance.now() - t) / 600;
            out[name] = `${looseBodies().length} left, ${round(eatenSoFar())} px² eaten, ${round(ms, 2)} ms a step`;
        }
        return out;
    },
    // What a bite's swap costs the engine: the pieces a bite or a break leaves are new bodies put into the
    // world, and what they take the place of is taken out (toys/wells.js). 300 pieces of 4 corners, the
    // most common kind, made, put in and taken out one at a time; µs a piece, the best of 20 rounds (made:
    // Body.create, js/physics/model/body.js)
    swaps() {
        reset();
        const n = 300;
        const best = { made: Infinity, putIn: Infinity, takenOut: Infinity };
        for (let r = 0; r < 20; r++) {
            const pieces = [];
            let t = performance.now();
            for (let i = 0; i < n; i++) {
                const x = 200 + (i % 30) * 40;
                const y = 100 + Math.floor(i / 30) * 40;
                pieces.push(Body.create({ position: { x, y }, vertices: [{ x: x - 10, y: y - 8 }, { x: x + 12, y: y - 10 }, { x: x + 10, y: y + 9 }, { x: x - 9, y: y + 10 }] }));
            }
            best.made = Math.min(best.made, performance.now() - t);
            t = performance.now();
            for (const p of pieces) worldAdd(p);
            best.putIn = Math.min(best.putIn, performance.now() - t);
            t = performance.now();
            for (const p of pieces) worldRemove(p);
            best.takenOut = Math.min(best.takenOut, performance.now() - t);
        }
        return { made: round((best.made * 1000) / n, 1), putIn: round((best.putIn * 1000) / n, 1), takenOut: round((best.takenOut * 1000) / n, 1) };
    },
    // Without gravity, a ball set going round a hole of clean orbits at the speed for a circle 220 px out,
    // for 10 s: how near and far it gets, and how many times round. Spin 0 pulls and nothing else.
    orbit() {
        const out = {};
        for (const spin of [1, 0]) {
            reset();
            const well = hole(800, 450, { orbits: true, spin });
            const b = ball(1020, 450, 10);
            zeroG();
            Body.setVelocity(b, { x: 0, y: -orbitSpeed(well, 220, 1) });
            let near = Infinity, far = 0, turned = 0;
            let angle = Math.atan2(b.position.y - 450, b.position.x - 800);
            for (let i = 0; i < 600 && alive(b); i++) {
                step(1);
                const d = Math.hypot(b.position.x - 800, b.position.y - 450);
                near = Math.min(near, d);
                far = Math.max(far, d);
                const a = Math.atan2(b.position.y - 450, b.position.x - 800);
                turned += Math.atan2(Math.sin(a - angle), Math.cos(a - angle));
                angle = a;
            }
            out[`spin ${spin}`] = `${alive(b) ? 'circling' : 'eaten'}, ${round(near)}–${round(far)} px out, ${round(Math.abs(turned) / (2 * Math.PI), 2)} times round`;
        }
        return out;
    },
    // The path the grab tool shows for a throw past a hole, against where the ball then goes: the most it
    // is off in the first second and until the ball nears the floor
    preview() {
        const out = {};
        for (const [name, fields] of [['plain', {}], ['clean orbits', { orbits: true }], ['slows time', { slowsTime: true }]]) {
            reset();
            const top = floorTop();
            hole(900, 420, fields);
            const b = ball(450, 300, 12);
            go();
            const count = predictPath(b, 7, -3);
            const shown = Array.from(path.slice(0, count * 2));
            Body.setVelocity(b, { x: 7, y: -3 });
            let first = 0, all = 0, steps = 0;
            for (let i = 1; i < count && alive(b) && b.position.y < top - 30; i++) {
                step(1);
                const off = Math.hypot(b.position.x - shown[i * 2], b.position.y - shown[i * 2 + 1]);
                if (i <= 60) first = Math.max(first, off);
                all = Math.max(all, off);
                steps = i;
            }
            out[name] = `off by ${round(first)} px in 1 s, ${round(all)} px in ${steps} steps`;
        }
        return out;
    },
    // A white hole that slows time: a ball dropped past it, and TNT with a lit fuse beside it, against the same
    // away from any hole (steps until the ball lands, until the TNT goes off)
    time() {
        const out = {};
        for (const near of [true, false]) {
            reset();
            const top = floorTop();
            // (a white hole: it pushes the ball off rather than holding it)
            if (near) hole(800, 560, { mode: 'push', slowsTime: true, strength: 0.3 });
            const b = ball(860, 300, 10);
            const tnt = box(720, 560, 30, 30, 'tnt', true);
            go();
            lightFuseOf(tnt, 72);
            let lands = null, boom = null;
            for (let i = 1; i <= 600 && (lands === null || boom === null); i++) {
                step(1);
                if (lands === null && alive(b) && b.bounds.max.y >= top - 1) lands = i;
                if (boom === null && !alive(tnt)) boom = i;
            }
            out[near ? 'by the hole' : 'no hole'] = `lands after ${lands} steps, TNT goes off after ${boom}`;
        }
        return out;
    },
    // A hole with jets, fed a pour of water: how high it throws a box sitting over it
    jets() {
        reset();
        hole(800, 640, { jets: true, jetAngle: -90 });
        const lid = box(800, 420, 40, 40, 'wood');
        drops(740, 560, 240, 'water', 16);
        go();
        let highest = lid.position.y, fed = 0;
        for (let i = 0; i < 400; i++) {
            step(1);
            if (alive(lid)) highest = Math.min(highest, lid.position.y);
            fed = Math.max(fed, state.attractors[0] ? state.attractors[0].fed || 0 : 0);
        }
        return { boxRises: round(420 - highest), mostFed: round(fed) };
    },
    // A whirlpool hole with water all round it: how much is drunk in 5 s
    whirl() {
        reset();
        hole(800, 600, { whirls: true });
        const water = drops(600, 520, 300, 'water', 30);
        go();
        step(300);
        return { drunk: water.filter(d => !alive(d)).length, of: water.length };
    },
    // A hole that eats ground, sitting on a strip of earth and on a fixed slab: what it has eaten in 5 s
    ground() {
        reset();
        const pts = [];
        for (let x = 300; x <= 1300; x += 20) pts.push({ x, y: 700 + Math.sin(x / 90) * 10 });
        const strip = buildGround(pts, 'earth');
        worldAdd(strip);
        box(1200, 500, 200, 40, 'stone', true);
        hole(800, 700, { eatsGround: true });
        hole(1200, 480, { eatsGround: true, strength: 0.6 });
        go();
        const t = performance.now();
        step(300);
        const ms = (performance.now() - t) / 300;
        const fixed = Composite.allBodies(world).filter(b => b.isStatic && !(b.customMeta && b.customMeta.isArenaBound));
        return { eaten: round(eatenSoFar()), fixedPieces: fixed.length, msPerStep: round(ms, 2) };
    },
    // A black hole that feeds a white hole, with crates falling in: how many things come out by the white
    // hole in 8 s
    feeds() {
        reset();
        hole(500, 500, { feeds: true });
        hole(1150, 300, { mode: 'push' });
        for (let i = 0; i < 6; i++) box(480 + (i % 3) * 30, 200 - Math.floor(i / 3) * 60, 40, 40, 'wood');
        go();
        step(480);
        return { cameOut: looseBodies().filter(b => b.position.x > 850).length, eaten: round(eatenSoFar()) };
    },
    // Two drifting holes without gravity: steps until they have pulled each other together and merged
    drift() {
        reset();
        hole(600, 450, { drifts: true });
        hole(1000, 450, { drifts: true, strength: 0.8 });
        zeroG();
        let merged = null;
        for (let i = 1; i <= 900 && merged === null; i++) {
            step(1);
            if (state.attractors.length < 2) merged = i;
        }
        return { mergedAfter: merged };
    },
    // A hole that doesn't swallow, without gravity: a ball sent past it. How far from the core it keeps over
    // the 5th second: the disc's drag settles it in (a pull that adds energy near the core keeps it circling)
    trap() {
        reset();
        const well = hole(800, 450, { swallow: false });
        const b = ball(1100, 450, 10);
        zeroG();
        Body.setVelocity(b, { x: 0, y: 3 });
        step(240);
        let sum = 0;
        let most = 0;
        for (let i = 0; i < 60; i++) {
            step(1);
            const d = Math.hypot(b.position.x - well.x, b.position.y - well.y);
            sum += d;
            most = Math.max(most, d);
        }
        return { meanOut: round(sum / 60), mostOut: round(most) };
    },
    // Tides: a 50 px block of each material sent at a hole of strength 1.5 without gravity. How far from the
    // core it is when it first breaks (or "eaten whole"), and what is loose and eaten after 400 steps
    tides() {
        const out = {};
        for (const m of ['glass', 'ice', 'stone', 'wood', 'metal']) {
            reset();
            const well = hole(800, 450, { strength: 1.5 });
            const b = box(1180, 450, 50, 50, m);
            zeroG();
            Body.setVelocity(b, { x: -2.5, y: 0 });
            let at = null;
            for (let i = 1; i <= 400; i++) {
                const d = Math.hypot(b.position.x - well.x, b.position.y - well.y);
                step(1);
                if (at === null && !alive(b)) at = (well.eaten || 0) > 0 ? 'eaten whole' : `breaks ${round(d)} px out`;
            }
            out[m] = `${at}, ${looseBodies().length} left, ${round(eatenSoFar())} px² eaten`;
        }
        return out;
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
    },
    // Turning (decision 1: Box2D's bodies resist it as real ones do, Matter's 4 times as much). A 40 px box
    // hit 12 px off-centre by a jet: how fast it turns at step 10, and how far by 20 (the jet's twist is an
    // effect, scaled to look as it did: holes/jets.js). A box with a thruster 30 px off its middle, without
    // gravity, after 1 s: a real push off-centre, left real. A racer and a monster truck in the air with the
    // tilt key held 1 s (it sets the body's spin outright, tools/car.js): how far they turned.
    spin() {
        reset();
        const w = hole(800, 640, { jets: true, jetAngle: -90 });
        const hit = box(812, 470, 40, 40, 'wood');
        zeroG();
        let at10 = 0;
        for (let i = 1; i <= 20; i++) {
            w.fed = 5000; // feeding hard: the jets fire at full power
            step(1);
            if (i === 10) at10 = hit.angularVelocity;
        }
        const out = { jet: `${round(at10, 3)} rad/step at step 10, ${round(hit.angle, 2)} rad by 20` };
        reset();
        const pushed = box(800, 400, 80, 40, 'wood');
        state.thrusters.push({ body: pushed, localPos: { x: 30, y: 0 }, localDir: { x: 0, y: -1 }, power: 1, autoFire: true });
        zeroG();
        step(60);
        state.thrusters.length = 0;
        out.thruster = `${round(pushed.angularVelocity, 3)} rad/step`;
        for (const type of ['racer', 'monster']) {
            reset();
            const made = buildCar(carDefaults(type), { x: 800, y: 120 }, 1);
            worldAdd([...made.bodies, ...made.constraints]);
            go();
            state.driveInput = 1;
            step(60);
            state.driveInput = 0;
            out[`${type}Tilt`] = `${round(made.bodies[0].angle, 2)} rad`;
        }
        return out;
    },
    // What rings and clacks (physics/collisions.js): the least height a 12 px ball must fall onto a note
    // block to ring it (hit at over 0.8 px/step); thirty boxes dropped on the floor from 100 to 300 px, how
    // many hits in 4 s are over the speed that clacks (2.6 px/step) and the one that throws sparks (5.2)
    chimes() {
        const hits = heardImpacts();
        const noteFrom = lowest([1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30], h => {
            reset();
            const top = floorTop();
            const block = createNoteBlock({ x: 760, y: top - 60 }, { x: 840, y: top - 60 });
            worldAdd(block);
            ball(800, top - 60 - 6 - 12 - h, 12);
            go();
            hits.length = 0;
            step(60);
            return hits.some(i => (i.a === block ? i.speedB : i.b === block ? i.speedA : 0) > 0.8);
        });
        reset();
        const top = floorTop();
        for (let i = 0; i < 30; i++) box(300 + (i % 10) * 90, top - 120 - Math.floor(i / 10) * 100, 30 + (i % 3) * 10, 30, 'wood');
        go();
        hits.length = 0;
        step(240);
        const out = {
            noteFrom,
            hits: hits.length,
            clacks: hits.filter(i => i.speed > 2.6).length,
            sparks: hits.filter(i => i.speed > 5.2).length
        };
        hits.length = 0;
        return out;
    },
    // The level ball let go on a 20 degree ramp: how fast it goes after 1 s and 2 s (px/step), and how fast it
    // turns against how fast it would turn rolling without slipping
    roll() {
        reset();
        const top = floorTop();
        const slope = Math.tan((20 * Math.PI) / 180);
        const x0 = 200;
        const y0 = top - 40 - 900 * slope;
        stroke([[x0, y0], [x0 + 900, y0 + 900 * slope]], 16, null, true);
        const hero = makeHero(x0 + 60, y0 + 60 * slope - 25);
        worldAdd(hero);
        go();
        const out = {};
        for (let i = 1; i <= 120; i++) {
            step(1);
            if (i % 60 === 0) {
                const v = Math.hypot(hero.velocity.x, hero.velocity.y);
                out[`after${i / 60}s`] = `${round(v, 2)} px/step, turning ${round((hero.angularVelocity * 15) / v, 2)} of rolling`;
            }
        }
        return out;
    }
};

// Every impact (physics/contacts.js: onImpact) while a scene listens, in the list this returns: a, b, speed,
// speedA, speedB. It listens from the first call on; a scene empties the list before the part it counts.
let heard = null;
function heardImpacts() {
    if (!heard) {
        heard = [];
        onImpact((a, b, impact) => {
            if (heard.length < 10000) heard.push({ a, b, speed: impact.speed, speedA: impact.speedA, speedB: impact.speedB });
        });
    }
    return heard;
}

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
        saved = await (await fetch('/__lab/compare.json', { cache: 'reload' })).json();
    } catch {
        saved = {};
    }
    Object.assign(saved, results);
    await fetch('/__out/compare.json', { method: 'POST', body: JSON.stringify(saved, null, 1) });
    return results;
}

// Matter's last results and the game's, scene by scene: { scene: { measure: 'matter | box2d' } }
export async function table() {
    const load = async file => {
        try {
            return await (await fetch(`/__lab/${file}`, { cache: 'reload' })).json();
        } catch {
            return {};
        }
    };
    const m = await load('compare-matter.json');
    const b = await load('compare.json');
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

// The pulley lab (docs/pulleys.md, stages 0 and 1). The game doesn't load this module: import it from the console of
// a started page served by dev/serve.py,
//     const pl = await import('/js/dev/pulleylab.js');
//     pl.names();                                   // its scenes (built with the fire lab's harness: firelab.addScenes)
//     await pl.run('pulley-hang', 5);               // one scene: the ropes' overshoot and the watched bodies' moves
//     await pl.gate();                              // stage 0's gate, scene by scene
//     await pl.repeats();                           // every scene run twice: [] if both runs are equal to the bit
//     await pl.inWorld();                           // stage 1: what a save, the eraser, Rewind and a copy do to a rope
//     await pl.fires(); await pl.woodState();       // stage 4: when the wooden ropes catch and part; a save and Retry
//     await pl.fireEdits(); await pl.ropeOrder(); await pl.torchReach();   // stage 4's review: each [] when right
//     await pl.takeBaseline(); await pl.saveBaseline();   ... after a change:   await pl.check();   // []
// Its scenes are built, seeded and stepped by js/dev/firelab.js (build, step, fingerprints), so they repeat to the bit
// as the fire lab's do, and the Rewind check takes them by name: rw.check(pl.names()). Since stage 1 they are built
// through the world: real wheel bodies (physics/pulley-joints.js makeWheel) and ropes that are joints (makePulley), which
// physicsStep hands to the solver itself. Its baseline is its own, dev/lab/pulleybaseline.json.
//
// Masses are the game's (a 40 px box of plain matter weighs 3.5); gravity pulls G px a step², and a rope's pull is
// read as its impulse a step (rope.lambda, mass·px a step), so a rope holding mass m still pulls m·G.
import { Body, Composite, Constraint, REALISTIC_GRAVITY_SCALE, REALISTIC_GRAVITY_Y, world, worldAdd, worldReordered } from '../core/engine.js';
import { state } from '../core/state.js';
import { LOAD_UNIT, makePulley, makeWheel, pulleyPath, pulleySettings, pulleysInWorld, snappedRopes } from '../physics/pulley-joints.js';
import { consumeBodies } from '../toys/common.js';
import { startBlast } from '../physics/blast.js';
import { fireLaser } from '../tools/laser.js';
import { eraseAtPoint, redoLastAction, removeBodies, undoLastAction } from '../scene/editing.js';
import { addParts, deserializeScene, serializeParts, serializeScene } from '../scene/serialize.js';
import { setGravityState } from '../scene/simulation.js';
import { restoreRewindSnapshot, resumeFromRewind } from '../toys/rewind.js';
import * as fire from './firelab.js';

const BASELINE_FILE = 'pulleybaseline.json';
const SECONDS = 15;
const STEP_MS2 = (1000 / 60) ** 2;
const { box, shape, FLOOR } = fire.kit;

export const options = pulleySettings; // (passes: the solver's passes a step)

// ---- Building --------------------------------------------------------------------------------------------
let ropes = []; // the ropes (pulley joints) of the scene built last

// A weight: a box of mass m (plain matter, its mass set)
function weight(x, y, w, h, m) {
    const b = box(x, y, w, h);
    Body.setMass(b, m);
    return b;
}

// A wheel of radius r at (x, y): fixed, or pinned by its centre to the loose body on, and then not colliding with it
// (the game's own wheel: physics/pulley-joints.js makeWheel)
function wheel(x, y, r = 16, on = null) {
    const made = makeWheel(x, y, r, on);
    worldAdd(made.wheel);
    if (made.pin) worldAdd(made.pin);
    return made.wheel;
}

const tie = (body, x, y) => ({ body, x, y });
const fixed = (x, y) => ({ body: null, x, y });
// side +1: clockwise on the screen. (on, the body a wheel rides on, is the game's to find now: from the wheel's pin.)
const over = (body, side) => ({ body, side });

// A rope (a pulley joint, in the world), its length the path's now plus slack
function rope(a, wheels, b, slack = 0) {
    const c = makePulley(a, wheels, b);
    c.length += slack;
    worldAdd(c);
    ropes.push(c);
    return c;
}

// What the solver last made of rope c: C (px its path is longer than its length), lambda (its pull), active (wheels
// touched); before its first step, nothing
const NOT_YET = { C: 0, lambda: 0, active: 0 };
const solved = c => c._rope || NOT_YET;

// The ropes in the world now (a scene may have saved and loaded, copied or erased them)
const ropesNow = () => Composite.allConstraints(world).filter(c => c.customMeta && c.customMeta.jointType === 'pulley');

// What the scene built last watches, and the rest of what its build returned (the harness keeps them to itself)
let lastWatch = {};
let lastMade = {};

// A scene: build() makes the bodies and ropes and returns { watch, events, ... }
function scene(about, build) {
    return {
        about,
        build(rand) {
            ropes = [];
            const made = build(rand) || {};
            lastWatch = made.watch || {};
            lastMade = made;
            return made;
        }
    };
}

// n to 1: a load of mass m hangs from n strands, under n/2 wheels pinned to it; the rope runs from a fixed tie down
// under each of them and up over a fixed wheel, and down from the last to a counterweight of ratio × what balances
// the load and its wheels
function tackle(n, ratio) {
    return () => {
        const pairs = n / 2;
        const r = 16;
        const x0 = 720;
        const load = weight(x0 + (pairs - 1) * 2 * r, 630, 60 + (pairs - 1) * 4 * r, 30, 10);
        const wheels = [];
        let loadMass = load.mass;
        for (let i = 0; i < pairs; i++) {
            const lw = wheel(x0 + i * 4 * r, 600, r, load);
            loadMass += lw.mass;
            const fw = wheel(x0 + 2 * r + i * 4 * r, 300, r);
            wheels.push(over(lw, -1, load), over(fw, 1));
        }
        const cwX = x0 + (pairs - 1) * 4 * r + 3 * r;
        const cw = weight(cwX, 450, 24, 24, (ratio * loadMass) / n);
        rope(fixed(x0 - r, 150), wheels, tie(cw, cwX, 450 - 9));
        const free = box(1300, 300, 30, 30); // (falling free beside it: what the air leaves of gravity's speed-up)
        return { watch: { load, cw, free }, loadMass, cwMass: cw.mass, n };
    };
}

// A heavy weight of 42 falls slack into a rope: to a load of 5 on the floor over a wheel, or to a fixed point
function snatch(toFixed) {
    return () => {
        const w = wheel(740, 300, 40);
        const heavy = weight(780, 400, 60, 60, 42);
        if (toFixed) {
            rope(fixed(600, 260), [over(w, 1)], tie(heavy, 780, 400 - 27), 80);
            return { watch: { heavy } };
        }
        const load = weight(700, FLOOR - 20, 40, 40, 5);
        rope(tie(load, 700, FLOOR - 37), [over(w, 1)], tie(heavy, 780, 400 - 27), 80);
        return { watch: { heavy, load } };
    };
}

// Stage 3's settings: a bomb as the tool makes one at its defaults, how far from the strand it goes off, and the
// loads of the two Breakable snatches (the snatch's pull at most is 137.27: snatches())
const BOMB_E = 1.5;
const BLAST_NEAR = 90;
const BLAST_FAR = 200;
const SNAP_LOAD = 100;
const HOLD_LOAD = 140;

const SCENES = {
    'pulley-hang': scene('two weights of 10 over one fixed wheel (r 40), hanging still: how low they sit', () => {
        const w = wheel(800, 300, 40);
        const left = weight(760, 600, 40, 40, 10);
        const right = weight(840, 600, 40, 40, 10);
        rope(tie(left, 760, 583), [over(w, 1)], tie(right, 840, 583));
        return { watch: { left, right } };
    }),
    'pulley-atwood': scene('10 against 8.2 over one fixed wheel (r 40): the heavy side falls at g × 1.8 / 18.2', () => {
        const w = wheel(800, 300, 40);
        const heavy = weight(760, 500, 40, 40, 10);
        const light = weight(840, 500, 40, 40, 8.2);
        rope(tie(heavy, 760, 483), [over(w, 1)], tie(light, 840, 483));
        const free = box(1300, 300, 30, 30); // (falling free beside it: what the air leaves of gravity's speed-up)
        return { watch: { heavy, light, free } };
    }),
    'pulley-2to1': scene('a load of 10 on a wheel (2 to 1) balanced by a counterweight of half it and its wheel', tackle(2, 1)),
    'pulley-4to1': scene('a load of 10 on two wheels (4 to 1, block and tackle) balanced by a quarter', tackle(4, 1)),
    'pulley-rest': scene('a load of 10 on the floor, the rope taut over a wheel to a counterweight of 5: nothing moves', () => {
        const w = wheel(740, 300, 40);
        const load = weight(700, FLOOR - 25, 50, 50, 10);
        const cw = weight(780, 500, 24, 24, 5);
        rope(tie(load, 700, FLOOR - 47), [over(w, 1)], tie(cw, 780, 491));
        return { watch: { load, cw } };
    }),
    'pulley-table': scene('a crate of 5 dragged across a fixed table by a weight of 3 falling past its edge, over a wheel at the corner', () => {
        box(650, 620, 500, 40, null, true);
        const crate = weight(500, 580, 40, 40, 5);
        const w = wheel(916, 596, 16);
        const hang = weight(932, 700, 24, 24, 3);
        rope(tie(crate, 517, 580), [over(w, 1)], tie(hang, 932, 691));
        return { watch: { crate, hang } };
    }),
    'pulley-tray': scene('a tray with three crates hung by its two ends, each rope over two wheels to one counterweight of 1.3 times it all', () => {
        const tray = box(720, 700, 160, 10);
        const crates = [670, 720, 770].map(x => box(x, 679, 30, 30));
        const total = tray.mass + crates.reduce((s, c) => s + c.mass, 0);
        const cw = weight(1036, 622, 40, 40, 1.3 * total);
        const f1 = wheel(660, 300), f2 = wheel(1000, 300), f3 = wheel(812, 360), f4 = wheel(1040, 360);
        rope(tie(tray, 644, 698), [over(f1, 1), over(f2, 1)], tie(cw, 1018, 604));
        rope(tie(tray, 796, 698), [over(f3, 1), over(f4, 1)], tie(cw, 1054, 604));
        return { watch: { tray, left: crates[0], middle: crates[1], right: crates[2], cw } };
    }),
    'pulley-snatch': scene('a weight of 42 falls 80 px of slack and snatches a load of 5 off the floor over a wheel', snatch(false)),
    'pulley-snatch-fixed': scene('a weight of 42 falls 80 px of slack into a rope tied to a fixed point over a wheel', snatch(true)),
    'pulley-swing': scene('a load of 4 let go far out to the right, swinging under a wheel against a counterweight of 4: its strand starts bent round a peg (a small fixed wheel) on the right, lifts off it, and catches on a second peg on the left', () => {
        const w = wheel(800, 300, 40);
        const right = wheel(860, 440, 10);
        const left = wheel(820, 500, 10);
        const cw = weight(760, 400, 30, 30, 4);
        const load = weight(1000, 560, 30, 30, 4);
        rope(tie(cw, 760, 388), [over(w, 1), over(right, -1), over(left, 1)], tie(load, 1000, 548));
        return { watch: { load, cw } };
    }),
    'pulley-two-ropes': scene('a load of 10 hung by two ropes, one from each end, each over its own wheel to a counterweight of 5', () => {
        const load = weight(800, 600, 80, 30, 10);
        const w1 = wheel(748, 300), w2 = wheel(852, 300);
        const cw1 = weight(732, 450, 24, 24, 5);
        const cw2 = weight(868, 450, 24, 24, 5);
        rope(tie(load, 764, 588), [over(w1, -1)], tie(cw1, 732, 441));
        rope(tie(load, 836, 588), [over(w2, 1)], tie(cw2, 868, 441));
        return { watch: { load, cw1, cw2 } };
    }),
    'pulley-plank': scene('a plank tied by one end, lying flat, against a counterweight of its own mass: it swings down to hang from that end', () => {
        const plank = box(700, 500, 200, 12);
        const w = wheel(812, 300);
        const cw = weight(828, 450, 24, 24, plank.mass);
        rope(tie(plank, 796, 500), [over(w, 1)], tie(cw, 828, 441));
        return { watch: { plank, cw } };
    }),
    // ---- Stage 1: the rope in the world --------------------------------------------------------------------------
    'pulley-save': scene('a load of 10 on a wheel (2 to 1) against 6 over a fixed wheel; at 1 s the scene is saved and loaded again (scene/serialize.js), and goes on from the save', () => {
        const { load, cw } = twoToOne(6);
        return { watch: { load, cw }, events: [{ at: 1, what: 'saved and loaded', run: saveAndLoad }] };
    }),
    'pulley-erase': scene('a load of 10 on a wheel (2 to 1) against 6; at 1 s the eraser takes the load\'s wheel, and its rope with it', () => {
        const { load, cw, lw } = twoToOne(6);
        return { watch: { load, cw }, events: [{ at: 1, what: 'the load\'s wheel erased', run: () => eraseAtPoint({ x: lw.position.x, y: lw.position.y }) }] };
    }),
    'pulley-rewind': scene('10 against 8.2 over a fixed wheel; at 1 s the light weight is eaten (taken out as consumed, its rope with it), at 2 s Rewind goes back 1.5 s and it comes back on its rope', () => {
        const w = wheel(800, 300, 40);
        const heavy = weight(760, 500, 40, 40, 10);
        const light = weight(840, 500, 40, 40, 8.2);
        rope(tie(heavy, 760, 483), [over(w, 1)], tie(light, 840, 483));
        return {
            watch: { heavy, light },
            events: [
                { at: 1, what: 'the light weight eaten', run: () => consumeBodies([light], false) },
                { at: 2, what: 'Rewind 1.5 s back, and on from there', run: () => rewindBack(1.5) }
            ]
        };
    }),
    'pulley-paste': scene('a load of 10 on a wheel (2 to 1) against 6; at 0.5 s all of it is copied and pasted 320 px to the right (serializeParts, addParts), the copy\'s rope over the copy\'s wheels', () => {
        const made = twoToOne(6);
        return { watch: { load: made.load, cw: made.cw }, events: [{ at: 0.5, what: 'copied and pasted', run: () => pasteCopy(made.all, 320, 0) }] };
    }),
    // ---- Stage 3: what cuts and breaks it ------------------------------------------------------------------------
    'pulley-laser-strand': scene('10 against 8.2 over a fixed wheel (r 40); at 1 s the laser crosses the light weight\'s strand, and both fall', () => {
        const { heavy, light, w } = atwood40();
        return { watch: { heavy, light, w }, events: [{ at: 1, what: 'the laser across the right strand', run: () => fireLaser([[{ x: 815, y: 400 }, { x: 905, y: 400 }]]) }] };
    }),
    'pulley-laser-arc': scene('10 against 8.2 over a fixed wheel (r 40); at 1 s the laser crosses the arc over the top of the wheel (through the wheel, which stays whole)', () => {
        const { heavy, light, w } = atwood40();
        return { watch: { heavy, light, w }, events: [{ at: 1, what: 'the laser across the wheel\'s top', run: () => fireLaser([[{ x: 700, y: 270 }, { x: 900, y: 270 }]]) }] };
    }),
    'pulley-laser-wheel': scene('10 against 8.2 over a fixed wheel (r 40); at 1 s the laser comes up from below into the wheel\'s middle: it crosses no rope, and the wheel stays whole', () => {
        const { heavy, light, w } = atwood40();
        return { watch: { heavy, light, w }, events: [{ at: 1, what: 'the laser into the wheel\'s middle from below', run: () => fireLaser([[{ x: 800, y: 420 }, { x: 800, y: 300 }]]) }] };
    }),
    'pulley-blast-near': scene(`10 against 8.2 over a fixed wheel (r 40); at 1 s a bomb's blast (E ${BOMB_E}) ${BLAST_NEAR} px right of the light weight\'s strand: the rope snaps`, () => {
        const { heavy, light, w } = atwood40();
        return { watch: { heavy, light, w }, events: [{ at: 1, what: 'a bomb', run: () => startBlast({ x: 840 + BLAST_NEAR, y: 400 }, BOMB_E, { heat: 0.6 }) }] };
    }),
    'pulley-blast-far': scene(`10 against 8.2 over a fixed wheel (r 40); at 1 s a bomb's blast (E ${BOMB_E}) ${BLAST_FAR} px right of the light weight\'s strand: the rope holds`, () => {
        const { heavy, light, w } = atwood40();
        return { watch: { heavy, light, w }, events: [{ at: 1, what: 'a bomb', run: () => startBlast({ x: 840 + BLAST_FAR, y: 400 }, BOMB_E, { heat: 0.6 }) }] };
    }),
    'pulley-break': scene(`a weight of 42 falls 80 px of slack and snatches a load of 5 off the floor (pulley-snatch), the rope Breakable at ${SNAP_LOAD}: it snaps`, () => {
        const made = snatch(false)();
        ropes[0].customMeta.breakLoad = SNAP_LOAD;
        return made;
    }),
    'pulley-holds': scene(`the same snatch, the rope Breakable at ${HOLD_LOAD}, just over the snatch's pull: it holds`, () => {
        const made = snatch(false)();
        ropes[0].customMeta.breakLoad = HOLD_LOAD;
        return made;
    }),
    'pulley-wedge': scene('a block of 1.37 and a stone of 5.92 at the height of a fixed 16 px wheel, the rope straight across over its top (as seen in stage 2\'s review): the stone drags the block up against the wheel and over it', () => {
        const w = wheel(800, 300, 16);
        const block = weight(740, 300, 24, 24, 1.37);
        const stone = weight(860, 300, 24, 24, 5.92);
        rope(tie(block, 752, 300), [over(w, 1)], tie(stone, 848, 300));
        return { watch: { block, stone } };
    }),
    // ---- Stage 4: fire (physics/rope-fire.js) ---------------------------------------------------------------------
    'pulley-wood-lava': scene(`a wooden rope from a fixed tie runs level over a tray of lava (48 drops, 7 px under it) to a wheel and down to a weight of 5: it catches over the lava, and parts where it caught`, () => {
        const { load } = woodLine('wood');
        lavaTray();
        return { watch: { load } };
    }),
    'pulley-plain-lava': scene('the same over the same lava, the rope plain: it never burns, and the weight hangs on', () => {
        const { load } = woodLine(null);
        lavaTray();
        return { watch: { load } };
    }),
    'pulley-wood-torch': scene('the same wooden rope with no lava: at 1 s the blowtorch is held 10 px from its fixed tie for 1.5 s; it catches at that end, burns along and parts there', () => {
        state.torchAt = null;
        const { load } = woodLine('wood');
        return {
            watch: { load },
            events: [
                { at: 1, what: 'the blowtorch held at the fixed tie', run: () => { state.torchAt = [{ x: WOOD_X0 + 10, y: WOOD_Y }]; } },
                { at: 2.5, what: 'the blowtorch let go', run: () => { state.torchAt = null; } }
            ]
        };
    }),
    'pulley-wood-crate': scene('a wood crate (40 px) hanging from a wooden rope over a wheel 250 px above it, the other end tied to a fixed point; at 1 s the crate is lit: the rope catches over it, the fire climbs, and the crate falls', () => {
        const w = wheel(820, WOOD_Y - 250, 20);
        const crate = box(840, WOOD_Y, 40, 40, 'wood');
        rope(fixed(700, WOOD_Y - 270), [over(w, 1)], tie(crate, 840, WOOD_Y - 20)).customMeta.ropeKind = 'wood';
        return { watch: { crate }, events: [{ at: 1, what: 'the crate lit (heatBody 1.5 for a second)', run: () => fire.kit.light(crate) }] };
    }),
    'pulley-wood-rewind-catch': scene('pulley-wood-lava; at 3 s (after it caught) Rewind goes back 2.5 s, to before it caught, and it runs on from there', () => {
        const { load } = woodLine('wood');
        lavaTray();
        return { watch: { load }, events: [{ at: 3, what: 'Rewind 2.5 s', run: () => rewindBack(2.5) }] };
    }),
    'pulley-wood-rewind-part': scene('pulley-wood-lava; at 8 s (after it parted) Rewind goes back 4 s, to between its catching and its parting, and it runs on from there', () => {
        const { load } = woodLine('wood');
        lavaTray();
        return { watch: { load }, events: [{ at: 8, what: 'Rewind 4 s', run: () => rewindBack(4) }] };
    })
};

// Stage 4's rope: from a fixed tie at (WOOD_X0, WOOD_Y) level to a fixed wheel (r 20) at x 900, and down to a weight of
// 5, of kind ('wood' or null: plain)
const WOOD_Y = FLOOR - 200;
const WOOD_X0 = 460;
const LAVA_GAP = 7; // px from the strand to the top of the lava
function woodLine(kind) {
    const w = wheel(900, WOOD_Y + 20, 20);
    const load = weight(920, WOOD_Y + 180, 40, 40, 5);
    const c = rope(fixed(WOOD_X0, WOOD_Y), [over(w, 1)], tie(load, 920, WOOD_Y + 163));
    if (kind) c.customMeta.ropeKind = kind;
    return { load, w, c };
}

// A fixed stone tray of lava (two rows of 24 drops) under the level strand, from x 530 to 750
function lavaTray() {
    const top = WOOD_Y + LAVA_GAP + 4.2 + 8.8 + 4.2; // (the floor's top: under two rows of drops)
    box(640, top + 5, 240, 10, 'stone', true);
    box(515, top - 15, 10, 40, 'stone', true);
    box(765, top - 15, 10, 40, 'stone', true);
    fire.kit.drops(530, top - 4.2, 48, 'lava', 24);
}

// 10 against 8.2 over a fixed wheel of radius 40 at (800, 300), the light weight on the right
function atwood40() {
    const w = wheel(800, 300, 40);
    const heavy = weight(760, 500, 40, 40, 10);
    const light = weight(840, 500, 40, 40, 8.2);
    rope(tie(heavy, 760, 483), [over(w, 1)], tie(light, 840, 483));
    return { heavy, light, w };
}

// A load of 10 hanging from a wheel on it, the rope from a fixed tie down under that wheel, up over a fixed wheel and
// down to a counterweight of mass cw (2 to 1)
function twoToOne(cwMass) {
    const load = weight(720, 630, 60, 30, 10);
    const lw = wheel(720, 600, 16, load);
    const fw = wheel(752, 300, 16);
    const cw = weight(790, 450, 24, 24, cwMass);
    rope(fixed(704, 150), [over(lw, -1), over(fw, 1)], tie(cw, 790, 441));
    return { load, lw, fw, cw, all: [load, lw, fw, cw] };
}

// The scene saved and loaded again, as a player's save is (the load clears the world and turns gravity off)
function saveAndLoad() {
    const data = JSON.parse(JSON.stringify(serializeScene()));
    deserializeScene(data);
    setGravityState(true, true);
    ropes = ropesNow();
    lastWatch = {};
}

// Rewind seconds back from now, and on from there (as letting go of the Rewind button does)
function rewindBack(seconds) {
    const back = Math.round((seconds * 60) / 2); // (a snapshot every 2 steps: toys/rewind.js)
    state.timePaused = true;
    state.rewindCursor = Math.max(0, state.history.length - 1 - back);
    resumeFromRewind();
}

// A copy of these bodies, with what the clipboard would copy with them, put dx, dy away (as tools/clipboard.js places
// a paste: fixed points moved with it, collision groups of its own)
function pasteCopy(bodies, dx, dy) {
    const data = JSON.parse(JSON.stringify(serializeParts(bodies)));
    const groups = new Map();
    for (const sb of data.bodies) {
        sb.x += dx;
        sb.y += dy;
        if (sb.group && sb.group < 0) {
            if (!groups.has(sb.group)) groups.set(sb.group, Body.nextGroup(true));
            sb.group = groups.get(sb.group);
        }
    }
    for (const sc of data.constraints) {
        if ((sc.idxA === null || sc.idxA === undefined) && sc.pointA) sc.pointA = { x: sc.pointA.x + dx, y: sc.pointA.y + dy };
        if ((sc.idxB === null || sc.idxB === undefined) && sc.pointB) sc.pointB = { x: sc.pointB.x + dx, y: sc.pointB.y + dy };
    }
    const made = addParts(data);
    ropes = ropesNow();
    return made;
}

// Variants for measuring balance: '<scene>@<ratio>' (not in names(), so not in the baseline)
const VARIANTS = {};
function variant(n, ratio) {
    const name = `pulley-${n}to1@${ratio}`;
    if (!VARIANTS[name]) {
        VARIANTS[name] = scene(`${n} to 1 with ${ratio} of the balancing counterweight`, tackle(n, ratio));
        fire.addScenes({ [name]: VARIANTS[name] });
    }
    return name;
}

let added = false;
function register() {
    if (!added) fire.addScenes(SCENES);
    added = true;
}

export function names() {
    register();
    return Object.keys(SCENES);
}

// The ropes of the scene built last, and their paths now
export function currentRopes() {
    return ropes;
}
export const paths = () => ropes.map(pulleyPath);

// ---- Measuring -------------------------------------------------------------------------------------------
const r3 = x => Math.round(x * 1000) / 1000;
const r4 = x => Math.round(x * 10000) / 10000;
const G = () => REALISTIC_GRAVITY_Y * REALISTIC_GRAVITY_SCALE * STEP_MS2; // gravity down, px a step² (the harness's own)

// Builds name and steps it, calling each(step) after every step (and once before, with 0); the world is emptied after
async function stepping(name, steps, each) {
    register();
    await fire.build(name);
    try {
        each(0);
        for (let i = 1; i <= steps; i++) {
            fire.step(1);
            each(i);
        }
    } finally {
        fire.done();
    }
}

// One scene, seconds long: each rope's overshoot C (px) at most, at least and at the end, its pull at the end (as a
// mass held still: −lambda / G), how many wheels it touched at fewest and most; and each watched body's move
// (end − start, px) and turn (rad)
export async function run(name, seconds = 5) {
    const steps = Math.round(seconds * 60);
    const out = { ropes: [], bodies: {} };
    const start = {};
    await stepping(name, steps, i => {
        if (i === 0) {
            out.ropes = ropes.map(() => ({ maxC: -Infinity, minC: Infinity, endC: 0, pull: 0, touched: [Infinity, -Infinity] }));
            for (const [label, b] of Object.entries(lastWatch)) start[label] = [b.position.x, b.position.y, b.angle];
            return;
        }
        if (i === steps) {
            for (const [label, b] of Object.entries(lastWatch)) {
                const s0 = start[label];
                out.bodies[label] = { moved: [r3(b.position.x - s0[0]), r3(b.position.y - s0[1])], turned: r4(b.angle - s0[2]) };
            }
        }
        ropes.forEach((c, k) => {
            const r = solved(c);
            const o = out.ropes[k];
            if (!o) return; // (a rope a scene made since its start)
            if (r.C > o.maxC) o.maxC = r.C;
            if (r.C < o.minC) o.minC = r.C;
            o.endC = r.C;
            o.pull = -r.lambda / G();
            o.touched = [Math.min(o.touched[0], r.active), Math.max(o.touched[1], r.active)];
        });
    });
    out.ropes = out.ropes.map(o => ({ maxC: r4(o.maxC), minC: r4(o.minC), endC: r4(o.endC), pull: r3(o.pull), touched: o.touched }));
    return out;
}

// Each watched body's place at the steps asked: { label: [[x, y, angle] at each] }, and the ropes' C at every step
async function track(name, at) {
    register();
    const last = Math.max(...at);
    const out = { at, bodies: {}, C: [], lambda: [], active: [] };
    await stepping(name, last, i => {
        out.C.push(ropes.map(r => solved(r).C));
        out.lambda.push(ropes.map(r => solved(r).lambda));
        out.active.push(ropes.map(r => solved(r).active));
        if (at.includes(i)) {
            for (const [label, b] of Object.entries(lastWatch)) {
                (out.bodies[label] = out.bodies[label] || []).push([b.position.x, b.position.y, b.angle]);
            }
        }
    });
    return out;
}

const dist = (p, q) => Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2);

// How far a load at rest moves: from the start to step 600, and from step 60 to 660 (after the first second)
export async function rest(name = 'pulley-rest') {
    const t = await track(name, [0, 60, 600, 660]);
    const load = t.bodies.load;
    const cw = t.bodies.cw;
    return {
        'load moved, steps 0 to 600 (px)': load ? dist(load[0], load[2]) : null,
        'load moved, steps 60 to 660 (px)': load ? dist(load[1], load[3]) : null,
        'counterweight moved, steps 60 to 660 (px)': cw ? dist(cw[1], cw[3]) : null,
        'rope C at 660 (px)': r4(t.C[660][0])
    };
}

// How low a still hanging load sits: the rope's overshoot C averaged over steps 240 to 300, and how far the loads
// have dropped since the start; the pull against the weight it holds
export async function hang(name = 'pulley-hang') {
    const t = await track(name, [0, 300]);
    const avg = k => t.C.slice(240, 301).reduce((s, c) => s + c[k], 0) / 61;
    const pullAvg = k => -t.lambda.slice(240, 301).reduce((s, c) => s + c[k], 0) / 61 / G();
    const out = {};
    t.C[0].forEach((_, k) => {
        out[`rope ${k + 1}: C (px)`] = r4(avg(k));
        out[`rope ${k + 1}: pull as a mass held`] = r3(pullAvg(k));
    });
    for (const [label, p] of Object.entries(t.bodies)) out[`${label} dropped (px)`] = r4(p[1][1] - p[0][1]);
    return out;
}

// A snatch: the rope's overshoot at most (px), and when
export async function snatchStretch(name = 'pulley-snatch', steps = 300) {
    const t = await track(name, [0, steps]);
    let most = -Infinity, at = 0;
    t.C.forEach((c, i) => {
        if (c[0] > most) {
            most = c[0];
            at = i;
        }
    });
    return { 'stretch at most (px)': r4(most), 'at step': at, 'C at the end (px)': r4(t.C[steps][0]) };
}

// The load's speed-up over the first steps (px a step², upward positive), from its rise after steps, and the free
// box's fall over them as a speed-up (gravity's, less what the air takes)
async function loadRise(name, steps) {
    const t = await track(name, [0, steps]);
    const rise = t.bodies.load[0][1] - t.bodies.load[1][1];
    const fall = t.bodies.free[1][1] - t.bodies.free[0][1];
    return { accel: (2 * rise) / (steps * steps), free: (2 * fall) / (steps * steps), made: lastMade };
}

// Balance of an n to 1: the load's speed-up with the counterweight at 0.9 and 1.1 of the balancing mass, each times
// what it drives (loadMass + n²·cw), which is n·cw·G − loadMass·G in an ideal pulley (a straight line in cw); the cw
// where that line crosses 0 against loadMass / n. And the balanced scene's drift over 600 steps.
export async function balance(n = 2, steps = 90) {
    const f = [];
    let free = 0;
    for (const ratio of [0.9, 1.1]) {
        const got = await loadRise(variant(n, ratio), steps);
        const made = got.made;
        free = got.free;
        f.push({ cw: made.cwMass, driven: got.accel * (made.loadMass + n * n * made.cwMass), loadMass: made.loadMass });
    }
    const [a, b] = f;
    const cwStar = a.cw - (a.driven * (b.cw - a.cw)) / (b.driven - a.driven);
    const ideal = a.loadMass / n;
    const slope = (b.driven - a.driven) / (b.cw - a.cw); // n·G in an ideal pulley
    const still = await track(`pulley-${n}to1`, [0, 60, 600]);
    const L = still.bodies.load;
    return {
        'counterweight that balances': r4(cwStar),
        'it should be': r4(ideal),
        'off by (%)': r3((100 * (cwStar - ideal)) / ideal),
        'slope against n × a free fall (%)': r3((100 * slope) / (n * free)),
        'balanced load moved, steps 60 to 600 (px)': r4(dist(L[1], L[2])),
        'balanced rope C at 600 (px)': r4(still.C[600][0])
    };
}

// The heavy side's speed-up against an ideal Atwood machine's g(m1 − m2)/(m1 + m2), over the first steps, g being
// what a free box beside it falls at (gravity's, less what the air takes)
export async function atwood(steps = 60) {
    const t = await track('pulley-atwood', [0, steps]);
    const fall = t.bodies.heavy[1][1] - t.bodies.heavy[0][1];
    const accel = (2 * fall) / (steps * steps);
    const free = (2 * (t.bodies.free[1][1] - t.bodies.free[0][1])) / (steps * steps);
    const ideal = (free * 1.8) / 18.2;
    return { 'speed-up (px/step²)': r4(accel), 'free fall (px/step²)': r4(free), 'gravity (px/step²)': r4(G()), 'against ideal (%)': r3((100 * accel) / ideal) };
}

// The two ropes' pulls on one load, and the load's sag and turn
export async function twoRopes(name = 'pulley-two-ropes') {
    const h = await hang(name);
    const t = await track(name, [0, 600]);
    const L = t.bodies.load;
    return { ...h, 'load moved, steps 0 to 600 (px)': r4(dist(L[0], L[1])), 'load turned (rad)': L[1][2] - L[0][2] };
}

// A swinging load: the rope's overshoot over the swing, and the steps at which the number of wheels it touches changed:
// [step, wheels, C the step before, C at it] (a jump in C there would be the change of wheels moving the path's length)
export async function swing(name = 'pulley-swing', steps = 900) {
    const t = await track(name, [0, steps]);
    const changes = [];
    let lifts = 0, catches = 0, most = -Infinity, least = Infinity;
    for (let i = 2; i < t.active.length; i++) {
        if (t.active[i][0] !== t.active[i - 1][0]) changes.push([i - 1, t.active[i][0], r4(t.C[i - 1][0]), r4(t.C[i][0])]);
        const a = t.active[i][0], b = t.active[i - 1][0];
        if (a < b) lifts++;
        if (a > b) catches++;
        const c = t.C[i][0];
        if (c > most) most = c;
        if (c < least) least = c;
    }
    return { 'C at most (px)': r4(most), 'C at least (px)': r4(least), 'wheels touched (step, how many)': changes, 'lifted off': lifts, 'caught': catches };
}

// The plank tied by one end: where it hangs, and the rope's overshoot
export async function plank(name = 'pulley-plank', steps = 900) {
    const t = await track(name, [0, steps]);
    let most = -Infinity;
    t.C.forEach(c => (most = Math.max(most, c[0])));
    const p = t.bodies.plank;
    return { 'plank angle at the end (rad)': r4(p[1][2]), 'C at most (px)': r4(most), 'C at the end (px)': r4(t.C[steps][0]) };
}

// The tray: how far the crates moved on it (each against the tray), its tilt, the ropes' overshoot
export async function tray(name = 'pulley-tray', steps = 600) {
    const t = await track(name, [0, steps]);
    const T = t.bodies.tray;
    const out = { 'tray rose (px)': r3(T[0][1] - T[1][1]), 'tray tilt at the end (rad)': r4(T[1][2]) };
    for (const k of ['left', 'middle', 'right']) {
        const c = t.bodies[k];
        out[`${k} crate slid on it (px)`] = r3(Math.abs((c[1][0] - T[1][0]) - (c[0][0] - T[0][0])));
    }
    [0, 1].forEach(k => {
        let most = -Infinity;
        t.C.forEach(c => (most = Math.max(most, c[k])));
        out[`rope ${k + 1}: C at most (px)`] = r4(most);
    });
    return out;
}

// The table drag: how far the crate went and whether the rope stayed taut
export async function table(name = 'pulley-table', steps = 120) {
    const t = await track(name, [0, steps]);
    const c = t.bodies.crate;
    let most = -Infinity, least = Infinity;
    t.C.forEach(x => {
        most = Math.max(most, x[0]);
        least = Math.min(least, x[0]);
    });
    return { 'crate moved (px)': r3(c[1][0] - c[0][0]), 'C at most (px)': r4(most), 'C at least (px)': r4(least) };
}

// Stage 0's gate, scene by scene
export async function gate() {
    const out = {};
    out.rest = await rest();
    out.hang = await hang();
    out.snatch = await snatchStretch('pulley-snatch');
    out['snatch to a fixed point'] = await snatchStretch('pulley-snatch-fixed');
    out['2 to 1'] = await balance(2);
    out['4 to 1'] = await balance(4);
    out.atwood = await atwood();
    out['two ropes'] = await twoRopes();
    out.swing = await swing();
    out.plank = await plank();
    out.tray = await tray();
    out.table = await table();
    out['two runs equal'] = (await repeats()).length === 0;
    return out;
}

// Every scene run twice: the scenes whose two runs differ ([] is right)
export async function repeats(list = names(), seconds = SECONDS) {
    const a = await fire.fingerprints(list, seconds);
    const b = await fire.fingerprints(list, seconds);
    return list.filter(n => a[n] !== b[n]);
}

// ---- Stage 1: the rope in the world ---------------------------------------------------------------------------
const pulleyJoints = () => ropesNow().length;
const describe = c => {
    const path = pulleyPath(c);
    return { length: r4(c.length), path: path ? r4(path.length) : null, wheels: c.via.length, wheelsInWorld: c.via.every(w => !!w._b2) };
};

// What a save and load, the eraser, Rewind, a copy, and Undo and Redo do to a rope: each line says what it found
export async function inWorld() {
    const out = {};
    // A save, loaded again: the rope over the loaded wheels, as long as it was, the riding wheel pinned to the load
    let before = null;
    await stepping('pulley-save', 62, i => {
        if (i === 60) before = ropesNow().map(describe);
        if (i === 61) {
            const now = ropesNow();
            out['save: ropes before, after'] = [before, now.map(describe)];
            out['save: over wheel bodies of the loaded scene'] = now.every(c => c.via.every(w => w.customMeta.pulleyWheel && !!w._b2));
            out['save: the load\'s wheel finds the load'] = now.map(c => c._rope && c._rope.wheels.map(w => (w.on ? w.on.mass : null)));
        }
    });
    // The eraser at the load's wheel: the wheel, its pin and the rope go
    let counts = {};
    await stepping('pulley-erase', 61, i => {
        if (i === 60 || i === 61) {
            counts[i] = {
                ropes: pulleyJoints(),
                wheels: Composite.allBodies(world).filter(b => b.customMeta && b.customMeta.pulleyWheel).length,
                pins: Composite.allConstraints(world).filter(c => c.customMeta && c.customMeta.wheelPin).length
            };
        }
    });
    out['erase: ropes, wheels, pins before and after'] = counts;
    // A weight eaten and brought back by Rewind
    counts = {};
    await stepping('pulley-rewind', 200, i => {
        if ([60, 61, 120, 121, 200].includes(i)) {
            const light = Composite.allBodies(world).filter(b => !b.isStatic && Math.abs(b.mass - 8.2) < 1e-9).length;
            const r = ropesNow()[0];
            counts[i] = { ropes: pulleyJoints(), light, C: r && r._rope ? r4(r._rope.C) : null };
        }
    });
    out['rewind: ropes, light weight, C at steps'] = counts;
    // A copy: two ropes, the copy over wheels of its own, as long as the first
    await stepping('pulley-paste', 31, i => {
        if (i === 31) {
            const [a, b] = ropesNow();
            out['paste: ropes'] = ropesNow().map(describe);
            out['paste: the copy over wheels of its own'] = !!b && b.via.every(w => !a.via.includes(w));
        }
    });
    // A copy of part of it (the fixed wheel left out): no rope
    await fire.build('pulley-save');
    try {
        const all = Composite.allBodies(world).filter(b => !b.customMeta.isArenaBound);
        const parts = serializeParts(all.filter(b => !(b.customMeta.pulleyWheel && b.isStatic)));
        out['copy without a wheel: ropes copied'] = parts.constraints.filter(c => c.via).length;
        out['copy of all: ropes copied, wheels as indexes'] = serializeParts(all).constraints.filter(c => c.via).map(c => c.via);
    } finally {
        fire.done();
    }
    // Undo and Redo of Select's delete of a wheel, then of a tied body
    await fire.build('pulley-hang');
    try {
        const c = ropesNow()[0];
        const w = c.via[0];
        const tied = c.bodyB;
        const steps = [];
        const note = what => steps.push([what, pulleyJoints(), !!w._b2, !!tied._b2]);
        note('start');
        removeBodies([w]);
        note('wheel deleted');
        undoLastAction();
        note('undone');
        redoLastAction();
        note('redone');
        undoLastAction();
        removeBodies([tied]);
        note('tied body deleted');
        undoLastAction();
        note('undone');
        fire.step(30);
        note('30 steps on');
        out['undo: [what, ropes, wheel in, tied body in]'] = steps;
        out['undo: the rope after it all'] = describe(ropesNow()[0]);
    } finally {
        fire.done();
    }
    return out;
}

// ---- Stage 3: what snaps a rope ------------------------------------------------------------------------------------
// Each of stage 3's scenes: the step its rope left the world (null: it didn't), its pull at most before (as a mass
// held), whether every wheel is still in the world and whole, and the snapped ropes noted for drawing
export async function snaps(list = names().filter(n => STAGE3.includes(n)), seconds = SECONDS) {
    register();
    const out = {};
    for (const name of list) {
        let gone = null, most = 0, wheels = null, drawn = 0, before = 0, rope = null, whole = false;
        const steps = Math.round(seconds * 60);
        await stepping(name, steps, i => {
            if (i === 0) {
                wheels = Composite.allBodies(world).filter(b => b.customMeta && b.customMeta.pulleyWheel);
                before = snappedRopes.length;
                rope = ropes[0];
            }
            if (gone === null && rope._rope) most = Math.max(most, -rope._rope.lambda / G());
            if (gone === null && i > 0 && !ropesNow().includes(rope)) gone = i;
            if (i === steps) {
                drawn = snappedRopes.length - before;
                whole = wheels.every(w => !w.customMeta.consumed && !!w._b2);
            }
        });
        out[name] = {
            'snapped at step': gone, 'pull at most (mass held; a rope its own pull snapped: that pull)': r3(most),
            'wheels in the world, whole, at the end': whole, 'noted for drawing': drawn
        };
    }
    return out;
}
const STAGE3 = ['pulley-laser-strand', 'pulley-laser-arc', 'pulley-laser-wheel', 'pulley-blast-near', 'pulley-blast-far', 'pulley-break', 'pulley-holds'];

// What a Breakable rope's load means: the pull (as a mass held still, physics/pulley-joints.js LOAD_UNIT) of a weight
// hanging from a fixed tie over a wheel, settled; and the most a rope pulls in the scenes that jolt it
export async function loads() {
    const out = { hanging: {}, 'at most': {} };
    for (const m of [1, 5, 10, 42]) {
        const name = hangVariant(m);
        const t = await track(name, [0, 300]);
        out.hanging[`a weight of ${m}`] = r3(-t.lambda[300][0] * 1 / LOAD_UNIT);
    }
    for (const name of ['pulley-snatch', 'pulley-snatch-fixed', 'pulley-wedge', 'pulley-atwood', 'pulley-tray', 'pulley-plank', 'pulley-swing', 'pulley-rest']) {
        const t = await track(name, [SECONDS * 60]);
        let most = 0, at = 0, C = -Infinity;
        t.lambda.forEach((ls, i) => ls.forEach(l => { if (-l / LOAD_UNIT > most) { most = -l / LOAD_UNIT; at = i; } }));
        t.C.forEach(cs => cs.forEach(c => { if (c > C) C = c; }));
        out['at most'][name] = { pull: r3(most), 'at step': at, 'rope too long at most (px)': r4(C) };
    }
    return out;
}
function hangVariant(m) {
    const name = `pulley-hang-from-fixed@${m}`;
    if (!VARIANTS[name]) {
        VARIANTS[name] = scene(`a weight of ${m} hanging from a fixed tie over a wheel`, () => {
            const w = wheel(800, 300, 20);
            const load = weight(820, 500, 40, 40, m);
            rope(fixed(700, 280), [over(w, 1)], tie(load, 820, 483));
            return { watch: { load } };
        });
        fire.addScenes({ [name]: VARIANTS[name] });
    }
    return name;
}

// How far a bomb (E, at its defaults 1.5) snaps a joint: two wood boxes on the floor, 80 px apart along the line to
// the bomb, joined by a rod or by a chain link (blast.js snapJoints: what the wave threw one from the other); and a
// pulley's rope (snapRopes: by the distance to its path), the bomb at the light weight's strand's height. Each at
// distances from the near box's face (the rope's strand). { distance: { rod, chain, pulley } }, true: it snapped.
export async function blastReach(distances = [40, 60, 80, 100, 120, 140, 160, 180, 200, 240], E = BOMB_E) {
    const out = {};
    for (const d of distances) {
        const row = {};
        for (const type of ['rod', 'chain']) {
            const name = `pulley-blast-${type}@${d}@${E}`;
            if (!VARIANTS[name]) {
                VARIANTS[name] = scene(`two boxes joined by a ${type}, a bomb ${d} px from the near one`, () => {
                    const a = box(800, FLOOR - 15, 30, 30, 'wood');
                    const b = box(880, FLOOR - 15, 30, 30, 'wood');
                    const c = Constraint.create({ bodyA: a, pointA: { x: 0, y: 0 }, bodyB: b, pointB: { x: 0, y: 0 }, length: 80, stiffness: 0.95, damping: 0.05, customMeta: { jointType: type } });
                    worldAdd(c);
                    ropes = [c];
                    return { events: [{ at: 0.5, what: 'a bomb', run: () => startBlast({ x: 785 - d, y: FLOOR - 15 }, E, { heat: 0.6 }) }] };
                });
                fire.addScenes({ [name]: VARIANTS[name] });
            }
            let held = true;
            await stepping(name, 90, i => { if (i > 30 && !Composite.allConstraints(world).includes(ropes[0])) held = false; });
            row[type] = !held;
        }
        const name = `pulley-blast@${d}@${E}`;
        if (!VARIANTS[name]) {
            VARIANTS[name] = scene(`10 against 8.2, a bomb ${d} px right of the light weight's strand`, () => {
                atwood40();
                return { events: [{ at: 0.5, what: 'a bomb', run: () => startBlast({ x: 840 + d, y: 400 }, E, { heat: 0.6 }) }] };
            });
            fire.addScenes({ [name]: VARIANTS[name] });
        }
        let held = true;
        await stepping(name, 90, i => { if (i > 30 && ropesNow().length === 0) held = false; });
        row.pulley = !held;
        out[d] = row;
    }
    return out;
}

// A level's rope snapped and brought back by Retry, and a player's rope through a Retry: a level of 10 against 8.2
// over a fixed wheel (the level's rope) beside a player's 2 to 1, played from the start: 60 steps, the laser across
// the level's rope, 60 steps, Retry, 120 steps; against the same level played 120 steps from its start. Equal
// fingerprints mean Retry put back the level's rope and the player's as they began.
export async function levelRetry() {
    const { physicsStep } = await import('../loop.js');
    const { loadCustomLevel, retryChallenge } = await import('../challenges/challenge.js');
    const { clearCanvas } = await import('../scene/editing.js');
    const { addDrawn } = await import('../input/pointer.js');
    const out = {};
    clearCanvas(true);
    // The level: its own rope
    const w = wheel(800, 300, 40);
    const heavy = weight(760, 500, 40, 40, 10);
    const light = weight(840, 500, 40, 40, 8.2);
    worldAdd(makePulley(tie(heavy, 760, 483), [over(w, 1)], tie(light, 840, 483)));
    const block = weight(500, 600, 60, 30, 10);
    const fw = wheel(532, 300, 16);
    const def = JSON.parse(JSON.stringify(serializeScene()));
    def.version = 4;
    def.level = { title: 'Pulley retry (lab)', pieces: 5, par: 3, tools: ['pulley', 'laser'], goal: { x: 1400, y: 200, r: 40 } };
    const bodiesOf = () => Composite.allBodies(world).filter(b => !b.customMeta.isArenaBound);
    const where = () => bodiesOf().map(b => [b.position.x, b.position.y, b.angle]);
    const apart = (p, q) => (p.length !== q.length ? Infinity : Math.max(0, ...p.map((a, i) => Math.hypot(a[0] - q[i][0], a[1] - q[i][1]))));
    const ropesSay = () => ropesNow().map(c => [c.length, state.challenge && state.challenge.levelConstraints.includes(c) ? 'level' : 'player'].join(' '));
    const play = (steps) => { for (let i = 0; i < steps; i++) physicsStep(); };
    const start = () => {
        loadCustomLevel(JSON.parse(JSON.stringify(def)), null);
        setGravityState(true, true);
        // The player's rope: from the block's wheel... a 2 to 1 from a fixed tie under a wheel riding on the block
        const blockNow = bodiesOf().find(b => Math.abs(b.mass - 10) < 1e-9 && Math.abs(b.position.x - 500) < 1);
        const fixedWheel = bodiesOf().find(b => b.customMeta.pulleyWheel && Math.abs(b.position.x - 532) < 1);
        const { wheel: lw, pin } = makeWheel(500, 570, 16, blockNow);
        addDrawn([{ bodies: [lw], constraints: [pin] }]);
        const cw = weight(570, 450, 24, 24, 6);
        addDrawn([{ bodies: [cw], constraints: [] }]);
        addDrawn([{ bodies: [], constraints: [makePulley(fixed(484, 150), [over(lw, -1), over(fixedWheel, 1)], tie(cw, 570, 441))] }]);
    };
    start();
    out['ropes at the start'] = ropesSay();
    play(120);
    const fresh = where();
    // The control: Retry with nothing snapped
    start();
    play(120);
    retryChallenge();
    setGravityState(true, true); // (Retry stops the world, as the player then presses Go)
    play(120);
    out['Retry with nothing snapped, 120 steps on: px from a fresh start at most'] = apart(where(), fresh);
    start();
    play(60);
    fireLaser([[{ x: 815, y: 400 }, { x: 905, y: 400 }]]);
    out['ropes after the laser'] = ropesSay();
    play(60);
    retryChallenge();
    setGravityState(true, true);
    out['ropes after Retry'] = ropesSay();
    play(120);
    out['the level\'s rope lasered, Retry, 120 steps on: px from a fresh start at most'] = apart(where(), fresh);
    exitLevel();
    return out;

    function exitLevel() {
        clearCanvas(true);
    }
}

// ---- Stage 4: fire ------------------------------------------------------------------------------------------------
const STAGE4 = ['pulley-wood-lava', 'pulley-plain-lava', 'pulley-wood-torch', 'pulley-wood-crate', 'pulley-wood-rewind-catch', 'pulley-wood-rewind-part'];
const FIRE_KEYS = ['ropeCook', 'ropeLit', 'ropeLitAt', 'ropeLo', 'ropeHi', 'ropeBurnt'];
const fireOf = c => FIRE_KEYS.map(k => c.customMeta[k]);

// Each of stage 4's scenes: the steps its rope caught (ropeLit set), went out of the world (parted) and came back
// (Rewind), where it caught (px along its length), its burnt time the step before it parted (its fire is blank once it
// has: rope-fire.js partRope), and whether it is there at the end
export async function fires(list = STAGE4, seconds = SECONDS) {
    register();
    const out = {};
    for (const name of list) {
        const o = { caught: [], at: [], parted: [], burnt: [], back: [], end: null };
        let lit = false;
        let there = true;
        let c = null;
        let burnt = 0;
        await stepping(name, Math.round(seconds * 60), i => {
            if (i === 0) c = ropes[0];
            const m = c.customMeta;
            if (!!m.ropeLit !== lit) {
                lit = !!m.ropeLit;
                if (lit) { o.caught.push(i); o.at.push(r3(m.ropeLitAt)); }
            }
            const now = pulleysInWorld().includes(c);
            if (now !== there) {
                there = now;
                if (now) o.back.push(i);
                else { o.parted.push(i); o.burnt.push(r3(burnt)); }
            }
            if (now) burnt = m.ropeBurnt || 0;
        });
        o.end = there ? (lit ? 'there, alight' : 'there') : 'parted';
        out[name] = o;
    }
    return out;
}

// A wooden rope half burnt (pulley-wood-lava at 4 s: alight, not parted) saved and loaded again, as a save or a share
// link is: its fire the same after the load, and it parts as many steps after the load as the rope not saved parts
// after 4 s; and Retry (resetMaterialState, as a level's Retry calls it) after it parted: the rope back, whole and cold
export async function woodState() {
    const { resetMaterialState } = await import('../physics/materials.js');
    register();
    const out = {};
    const AT = 240;
    let partedAt = null;
    await stepping('pulley-wood-lava', 600, i => {
        if (partedAt === null && i > 0 && !pulleysInWorld().includes(ropes[0])) partedAt = i;
    });
    out['not saved: parted at step'] = partedAt;
    await fire.build('pulley-wood-lava');
    try {
        fire.step(AT);
        const before = fireOf(ropes[0]);
        saveAndLoad();
        const c = ropesNow()[0];
        out['fire before the save, after the load'] = [before, fireOf(c)];
        out['fire the same'] = before.every((v, k) => Object.is(v, fireOf(c)[k]));
        out['kind after the load'] = c.customMeta.ropeKind;
        let after = null;
        for (let i = 1; i <= 600 && after === null; i++) {
            fire.step(1);
            if (!pulleysInWorld().includes(c)) after = AT + i;
        }
        out['loaded: parted at step'] = after;
        // Retry after it parted
        const all = Composite.allBodies(world);
        resetMaterialState(all);
        const back = pulleysInWorld().filter(r => r.customMeta.ropeKind === 'wood');
        out['after Retry: wooden ropes in the world'] = back.length;
        out['after Retry: its fire'] = back.map(fireOf);
    } finally {
        fire.done();
    }
    return out;
}

// ---- Stage 4's review: what the player and Rewind do to a rope fire has touched ----------------------------------
const inWorldNow = c => Composite.allConstraints(world).includes(c);
const snapOf = step => Math.round(step / 2) - 1; // (the Rewind snapshot taken at a step: one every 2 steps)
const coldFire = c => !c.customMeta.ropeLit && !(c.customMeta.ropeCook > 0) && !(c.customMeta.ropeBurnt > 0);

// pulley-wood-lava (its rope catches at step 91 and parts at 381) and the player's tools on it. Each case is a name and
// whether it came out right: the list of the wrong ones ([] is right), and every case's numbers.
//  - A rope fire parted, put back by Rewind and then taken away (eraser, laser) or undone, is not brought back by Retry
//    nor by Rewind going forward and back; one left alone is.
//  - A rope's fire is set by Rewind and Retry out of the world too (taken away with its load, then Undo); a parted one
//    undone and redone is back whole and cold, and stays.
//  - A rope tied to a fixed thing that burns away after the rope parts comes back with it on Rewind.
export async function fireEdits() {
    const { resetMaterialState } = await import('../physics/materials.js');
    register();
    const cases = {};
    const scene = async () => {
        await fire.build('pulley-wood-lava');
        state.actionHistory = [];
        state.redoStack = [];
        const c = ropes[0];
        state.actionHistory.push({ bodies: [], constraints: [c] }); // (as if the player had made it)
        return { c, load: c.bodyB, x: c.pointA.x + 30, y: c.pointA.y };
    };
    const retry = () => resetMaterialState(Composite.allBodies(world));
    const run = async (name, body) => {
        try {
            cases[name] = await body();
        } finally {
            fire.done();
        }
    };
    await run('parted, Retry: back', async () => {
        const { c } = await scene();
        fire.step(400);
        const parted = !inWorldNow(c);
        retry();
        return { ok: parted && inWorldNow(c) && coldFire(c), parted, back: inWorldNow(c) };
    });
    await run('parted, Rewind to before it caught, erased, Retry: not back', async () => {
        const { c, x, y } = await scene();
        fire.step(400);
        restoreRewindSnapshot(snapOf(60));
        const rewound = inWorldNow(c);
        eraseAtPoint({ x, y });
        const erased = !inWorldNow(c);
        retry();
        return { ok: rewound && erased && !inWorldNow(c), rewound, erased, back: inWorldNow(c) };
    });
    await run('parted, Rewind to before it caught, lasered, Retry: not back', async () => {
        const { c, x, y } = await scene();
        fire.step(400);
        restoreRewindSnapshot(snapOf(60));
        fireLaser([[{ x, y: y - 40 }, { x, y: y + 40 }]]);
        const cut = !inWorldNow(c);
        retry();
        return { ok: cut && !inWorldNow(c), cut, back: inWorldNow(c) };
    });
    await run('parted, Rewind to before it caught, erased, Rewind on past the part and back: not back', async () => {
        const { c, x, y } = await scene();
        fire.step(400);
        restoreRewindSnapshot(snapOf(60));
        eraseAtPoint({ x, y });
        restoreRewindSnapshot(snapOf(390));
        restoreRewindSnapshot(snapOf(60));
        return { ok: !inWorldNow(c), back: inWorldNow(c) };
    });
    await run('parted, undone, Retry: not back', async () => {
        const { c } = await scene();
        fire.step(400);
        undoLastAction();
        retry();
        return { ok: !inWorldNow(c), back: inWorldNow(c) };
    });
    await run('parted, undone, redone: back whole and cold, and stays', async () => {
        const { c } = await scene();
        fire.step(400);
        undoLastAction();
        redoLastAction();
        const back = inWorldNow(c), cold = coldFire(c);
        fire.step(60);
        return { ok: back && cold && inWorldNow(c), back, cold, 'there 60 steps on': inWorldNow(c) };
    });
    await run('alight, its load erased, Rewind to before it caught, Undo: cold', async () => {
        const { c, load } = await scene();
        fire.step(200);
        const lit = !!c.customMeta.ropeLit;
        removeBodies([load]);
        restoreRewindSnapshot(snapOf(60));
        undoLastAction();
        return { ok: lit && inWorldNow(c) && !c.customMeta.ropeLit, lit, back: inWorldNow(c), 'alight after': !!c.customMeta.ropeLit };
    });
    await run('alight, its load erased, Rewind to while it was alight, Undo: alight as then', async () => {
        const { c, load } = await scene();
        fire.step(150);
        const then = c.customMeta.ropeBurnt;
        fire.step(50);
        removeBodies([load]);
        restoreRewindSnapshot(snapOf(150));
        undoLastAction();
        return { ok: !!c.customMeta.ropeLit && c.customMeta.ropeBurnt === then, then, now: c.customMeta.ropeBurnt };
    });
    await run('alight, its load erased, Retry, Undo: cold', async () => {
        const { c, load } = await scene();
        fire.step(200);
        removeBodies([load]);
        retry();
        undoLastAction();
        return { ok: inWorldNow(c) && coldFire(c), back: inWorldNow(c), cold: coldFire(c) };
    });
    await run('tied to a fixed paper block that burns away after it parts: Rewind to before it parted brings it back', async () => {
        await fire.build('pulley-hang');
        const Y = 400;
        const T = box(460, Y - 15, 30, 30, 'paper', true);
        const w = wheel(880, Y + 20, 20);
        const L = weight(900, Y + 150, 40, 40, 5);
        const c = rope(tie(T, 460, Y), [over(w, 1)], tie(L, 900, Y + 130));
        c.customMeta.ropeKind = 'wood';
        state.torchAt = [{ x: 460, y: Y + 6 }];
        fire.step(120);
        state.torchAt = null;
        fire.step(380);
        const gone = !inWorldNow(c) && !Composite.allBodies(world).includes(T);
        rewindBack(5); // (to step 200: alight, not parted)
        return { ok: gone && inWorldNow(c) && Composite.allBodies(world).includes(T), gone, 'rope back': inWorldNow(c), 'block back': Composite.allBodies(world).includes(T) };
    });
    return { wrong: Object.keys(cases).filter(k => !cases[k].ok), cases };
}

// Two ropes on one load, the first a wooden one that parts (lit by the torch at step 30, parted near step 363), in the
// world's order (A, then B) before, after a Rewind to while it burnt and after a Retry once it parted; the level's rope
// and the player's after stage 3's level Retry (levelRetry); and how far apart the load is, 120 steps after that
// Rewind, with the ropes in the other order (B, A) than in the order they were made. wrong: [] is right.
export async function ropeOrder() {
    const { resetMaterialState } = await import('../physics/materials.js');
    register();
    const out = {};
    const build = async () => {
        await fire.build('pulley-hang');
        const Y = 400;
        const w1 = wheel(880, Y + 20, 20);
        const w2 = wheel(980, Y + 20, 20);
        const L = weight(1010, Y + 150, 60, 40, 8);
        const A = rope(fixed(460, Y), [over(w1, 1)], tie(L, 990, Y + 130), 40);
        A.customMeta.ropeKind = 'wood';
        const B = rope(fixed(1400, Y), [over(w2, -1)], tie(L, 1030, Y + 130), 40);
        const order = () => pulleysInWorld().filter(c => c === A || c === B).map(c => (c === A ? 'A' : 'B')).join('');
        return { A, B, L, Y, order };
    };
    const runTo = (Y, from, to) => {
        for (let s = from; s <= to; s++) {
            if (s === 30) state.torchAt = [{ x: 612, y: Y }];
            if (s === 120) state.torchAt = null;
            fire.step(1);
        }
    };
    const after = {};
    for (const swap of [false, true]) {
        try {
            const { A, B, L, Y, order } = await build();
            out['before'] = order();
            runTo(Y, 1, 420);
            out['A parted'] = !inWorldNow(A);
            rewindBack(4); // (to step 180: A alight)
            out['after Rewind'] = order();
            if (swap) {
                const k = world.constraints;
                k.splice(k.indexOf(B), 1);
                k.splice(k.indexOf(A), 0, B);
                worldReordered();
            }
            runTo(Y, 181, 300);
            after[swap ? 'BA' : 'AB'] = [L.position.x, L.position.y];
        } finally {
            fire.done();
        }
    }
    out['load apart 120 steps after the Rewind, ropes B, A against A, B (px)'] = Math.hypot(after.AB[0] - after.BA[0], after.AB[1] - after.BA[1]);
    try {
        const { A, Y, order } = await build();
        runTo(Y, 1, 420);
        resetMaterialState(Composite.allBodies(world));
        out['A back after Retry'] = inWorldNow(A);
        out['after Retry'] = order();
    } finally {
        fire.done();
    }
    const level = await levelRetry();
    out['level Retry: at the start'] = level['ropes at the start'].map(r => r.split(' ')[1]).join(', ');
    out['level Retry: after'] = level['ropes after Retry'].map(r => r.split(' ')[1]).join(', ');
    out.wrong = ['after Rewind', 'after Retry'].filter(k => out[k] !== out.before);
    if (out['level Retry: after'] !== out['level Retry: at the start']) out.wrong.push('level Retry');
    return out;
}

// The blowtorch held on a level rope (no other fire), at brush sizes 6, 9 and 14, on a test point and up to midway
// between two: the steps it takes to catch (null: not in 5 s). wrong: the ones that didn't catch ([] is right).
export async function torchReach() {
    register();
    const out = {};
    const wrong = [];
    const saved = state.brushSize;
    try {
        for (const brush of [6, 9, 14]) {
            const row = {};
            for (const off of [0, 4, 8, 12]) {
                await fire.build('pulley-hang');
                const Y = 500;
                const w = wheel(900, Y + 20, 20);
                const L = weight(920, Y + 180, 40, 40, 5);
                const c = rope(fixed(400, Y), [over(w, 1)], tie(L, 920, Y + 163));
                c.customMeta.ropeKind = 'wood';
                const n = Math.ceil(c.length / 24), sp = c.length / n; // (the test points: rope-fire.js POINT_EVERY)
                state.brushSize = brush;
                state.torchAt = [{ x: 400 + sp * 2.5 + (off * sp) / 24, y: Y }];
                let caught = null;
                for (let s = 1; s <= 300 && caught === null; s++) {
                    fire.step(1);
                    if (c.customMeta.ropeLit) caught = s;
                }
                state.torchAt = null;
                fire.done();
                row[`${off} px off a point`] = caught;
                if (caught === null) wrong.push(`brush ${brush}, ${off} px off`);
            }
            out[`brush ${brush}`] = row;
        }
    } finally {
        state.brushSize = saved;
        state.torchAt = null;
    }
    return { wrong, ...out };
}

// ---- The lab's own baseline --------------------------------------------------------------------------------
const taken = {};

export async function takeBaseline(list = names(), seconds = SECONDS) {
    register();
    Object.assign(taken, await fire.fingerprints(list, seconds));
    return Object.keys(taken).length;
}

export async function saveBaseline() {
    await fetch(`/__out/${BASELINE_FILE}`, { method: 'POST', body: JSON.stringify({ seconds: SECONDS, scenes: taken }, null, 1) });
    return Object.keys(taken).length;
}

// The scenes that no longer run as in the baseline ([] is right)
export async function check(list = null) {
    register();
    const res = await fetch(`/__lab/${BASELINE_FILE}`, { cache: 'reload' });
    if (!res.ok) throw new Error(`No ${BASELINE_FILE} yet: takeBaseline() and saveBaseline() first`);
    const baseline = await res.json();
    const all = list || Object.keys(baseline.scenes);
    const now = await fire.fingerprints(all, baseline.seconds);
    return all.filter(n => now[n] !== baseline.scenes[n]);
}

// The fingerprints now, to compare by hand (on another device, say)
export async function fingerprints(list = names(), seconds = SECONDS) {
    return fire.fingerprints(list, seconds);
}

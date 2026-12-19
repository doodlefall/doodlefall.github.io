// Stage 2's check (docs/material-framework.md, "Stage 2: state"): Rewind, saves and Retry made from the field
// declarations in js/matter/state.js must do exactly what the hand-written lists did. The game doesn't load this
// module: import it from the console of a started page served by dev/serve.py, with the old code beside it:
//     git archive a4b55a2 js vendor levels | tar -x -C dev/lab/state-old       (once; dev/lab/ is not in git)
//     const sc = await import('/js/dev/statecheck.js');
//     sc.lists()                       // [] is right: the generated lists against the old ones, written out below
//     await sc.check()                 // [] is right: every scene, old code and new side by side (or check(names))
//     await sc.saves()                 // [] is right: every level file and a few old forms of save, loaded and saved
// check() builds each scene in both copies of the game (the new one is the page's own; the old one is the code at
// a4b55a2, imported from dev/lab/state-old/ with the start-up calls its main.js would make), steps them in turns
// and at each checkpoint compares:
//   - everything the bodies hold (every customMeta key and value, the body's own numbers, its cells), the joints,
//     the module sets Rewind deals with, the gas, the step count;
//   - the newest Rewind snapshot, read field by field (the new layout is the declarations', the old one is below);
//   - a save of the scene (serializeScene and serializeParts), as text: byte for byte;
//   - the world after restoring the snapshot of half a second ago, and 60 steps after that;
//   - at the end, the world after Retry (a level's retryChallenge, or resetMaterialState as Retry calls it) and 60
//     steps on, and after the save is loaded again (deserializeScene) and saved again.
// Each difference is a line of text naming the scene, the moment, the body and the field.
import { CARRIED_ON_LOAD, FINGERPRINT, MOTION, NEVER_SAVED, RUNTIME_KEYS, CELL_PLANES, rewindGroup, retryOf, reviver } from '../matter/state.js';

let OLD_ROOT = '/dev/lab/state-old/js/';
let NEW_ROOT = '/js/';
let OLD_LAYOUT = 'old'; // (how the old copy's Rewind snapshot is laid out: a4b55a2's, or the declarations')

// Two copies of the code under dev/lab/<name>/ against each other instead (the committed code and a change, say),
// before anything else is run: sc.compareCopies('/dev/lab/ref/js/', '/dev/lab/new/js/'), then check() and saves().
// Both copies are only imported, so both get the same start-up calls; both snapshots are read in the new layout.
export function compareCopies(oldRoot, newRoot) {
    if (sides) throw new Error('compareCopies() must come before the first check in this page');
    OLD_ROOT = oldRoot;
    NEW_ROOT = newRoot;
    OLD_LAYOUT = 'new';
}
const SEED = 20240229;
const STOPPED_CLOCK = -1e12;
const FIRST_ID = 1e6; // (both copies number their bodies from here for each scene, so ids can be compared)

// ---- The old lists, as they were written at a4b55a2 ---------------------------------------------------------------
export const OLD = {
    // physics/materials.js RUNTIME_MATERIAL_KEYS (with the three push() calls after it)
    runtime: ['heat', 'burning', 'burnLeft', 'burnTotal', 'cook', 'fireStrength', 'fireSize', 'core', 'fuse',
        'iceMelt', 'wet', 'smother', 'cool', 'near', 'pooled', 'shrunk', 'crumbled', 'ashDue', 'charDue', 'ashLife', 'ashRide', 'fade', 'lift', 'lean', 'litX', 'litY', 'litTick', 'faceChar', 'cutFrom', 'blackened', 'slagDue', 'shocked', 'popAt',
        'glassMelt', 'meltDue', 'soft', 'chill', 'moltenNear', 'meltTouch',
        'hottest', 'hot', 'flame', 'doused', 'spent', 'flare', 'set', 'softFrom', 'tarDue', 'tarFrom', 'etchRough'],
    // scene/serialize.js serializeBody: the other keys it deletes
    neverSaved: ['chimeLit', 'depth', 'slot', 'fireThick', 'fireThickOf', 'crackFlash', 'nextFractureAt', 'nextBiteAt', 'gen', 'consumed', 'wasConsumed'],
    // scene/serialize.js addParts: the keys carried over to a body a factory made, in this order
    carried: ['note', 'levelLocked', 'isHero', 'isGate', 'acidProof', 'hazard', 'fragile', 'obsidian', 'terrain', 'scenery', 'leaf', 'tuned', 'chime', 'chimeOrder', 'remains', 'magnet', 'fan', 'dispenser'],
    // js/dev/firelab.js fingerprint, after the six moving numbers
    fingerprint: [['heat', 'number'], ['burning', 'flag'], ['burnLeft', 'number'], ['wet', 'number']],
    // toys/rewind.js: the six numbers a body, as float32
    motion: ['x', 'y', 'angle', 'vx', 'vy', 'spin'],
    // physics/materials.js materialSnapshot: SNAP_KEYS = 15, in this order (burning from the set burning, shrunk || 1)
    material: ['heat', 'burning', 'burnLeft', 'fuse', 'iceMelt', 'wet', 'cook', 'burnTotal', 'fireStrength', 'fireSize', 'core', 'shrunk', 'crumbled', 'ashDue', 'charDue'],
    // physics/fuels.js snapshot: SNAP_FIELDS = 12, and the fields that put a drop in it
    fuel: ['heat', 'burning', 'burnLeft', 'burnTotal', 'cook', 'wet', 'fireStrength', 'spent', 'flare', 'set', 'cool', 'acidEaten'],
    fuelLists: ['heat', 'burning', 'wet', 'cook', 'spent', 'set', 'cool', 'acidEaten'],
    // physics/acid.js acidSnapshot: an eaten thing [b, melt, shrunk, blackened, slagDue, pits, shape]; a drop [d, spent, strength]
    eaten: ['melt', 'shrunk', 'blackened', 'slagDue', 'pits', 'etchShape'],
    acid: ['spent', 'strength'],
    // physics/glassworks.js glassSnapshot: [b, glassMelt, meltDue] (a molten drop: [b, heat, 0])
    melting: ['glassMelt', 'meltDue'],
    // toys/dispensers.js dispenserSnapshot: [b, remaining, carry]
    dispenser: ['remaining', 'carry'],
    // physics/grid.js gridSnapshot: [b, g, heat, fuel if burnt, state if burnt, wet, eaten, owed]
    cells: ['heat', 'fuel', 'state', 'wet', 'eaten', 'owed'],
    // physics/materials.js resetMaterialState (shrunk: the body scaled back, then 1)
    retryMaterial: { crumbled: 0, ashDue: 0, charDue: 0, heat: 0, burning: false, burnLeft: 0, burnTotal: 0, cook: 0, fireStrength: 0, fireSize: 0, core: 0, fuse: 0, iceMelt: 0, wet: 0, smother: 0, cool: 0, pooled: false, shocked: 0 },
    // physics/fuels.js clearDrop
    retryFuel: { heat: 0, burning: false, burnLeft: 0, burnTotal: 0, cook: 0, wet: 0, fireStrength: 0, fireSize: 0, spent: false, flare: 0, set: false, cool: 0, acidEaten: 0, acidOn: 0, acidHot: 0 },
    // physics/fuels.js reset, every body (softFrom: grip put back, then null)
    retryFuelBody: { soft: 0, tarDue: 0, tarFrom: 0 },
    // physics/acid.js resetAcid
    retryEaten: { melt: 0, blackened: 0, slagDue: 0 },
    retryAcid: { spent: 0, strength: 1 },
    // physics/glassworks.js resetGlass: only where set already
    retryMelting: { glassMelt: 0, meltDue: 0 },
    // toys/rewind.js, materials.js restore and challenge.js retryChallenge, on a body brought back
    revive: { consumed: false, melt: 0 },
    // challenge.js
    retryChime: { chimeLit: false }
};

// A wooden rope's fire, on the joint (js/matter/state.js, where 'joint'; docs/pulleys.md section 7): what Rewind keeps,
// in this order, and what Retry puts back where a rope has it
export const ROPE = {
    keys: ['ropeCook', 'ropeLit', 'ropeLitAt', 'ropeLo', 'ropeHi', 'ropeBurnt'],
    retry: { ropeCook: 0, ropeLit: false, ropeLitAt: 0, ropeLo: 0, ropeHi: 0, ropeBurnt: 0 }
};

// What a reset function sets, found by running it on an empty object (always) and on one where every key reads 7
// (whereSet: also what it sets only where a key is set already)
function setsOf(fn) {
    const always = {};
    fn(always);
    const whereSet = {};
    fn(new Proxy(whereSet, { get: (t, k) => (k in t ? t[k] : 7) }));
    return { always, whereSet };
}

function sameSet(a, b, what, out) {
    const A = new Set(a);
    const B = new Set(b);
    for (const k of A) if (!B.has(k)) out.push(`${what}: ${k} was in the old list, not in the new`);
    for (const k of B) if (!A.has(k)) out.push(`${what}: ${k} is in the new list, not in the old`);
}

function sameOrder(a, b, what, out) {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${what}: ${JSON.stringify(a)} was, now ${JSON.stringify(b)}`);
}

function sameValues(old, fn, what, out, { onlyWhereSet = [] } = {}) {
    const { always, whereSet } = setsOf(fn);
    const want = { ...old };
    for (const k of onlyWhereSet) delete want[k];
    sameOrder(Object.keys(want).sort(), Object.keys(always).sort(), `${what} (keys set always)`, out);
    for (const k of Object.keys(want)) if (!Object.is(want[k], always[k])) out.push(`${what}: ${k} = ${always[k]}, was ${want[k]}`);
    for (const k of onlyWhereSet) {
        if (k in always) out.push(`${what}: ${k} is set always, was only where set`);
        if (!Object.is(whereSet[k], old[k])) out.push(`${what}: ${k} where set = ${whereSet[k]}, was ${old[k]}`);
    }
}

// The generated lists against the old ones. [] is right.
export function lists() {
    const out = [];
    sameSet(OLD.runtime, RUNTIME_KEYS, 'save runtime keys', out);
    sameSet(OLD.neverSaved, NEVER_SAVED, 'keys a save never keeps', out);
    sameOrder(OLD.carried, CARRIED_ON_LOAD, 'keys carried on load', out);
    sameOrder(OLD.fingerprint, FINGERPRINT, 'fire lab fingerprint', out);
    sameOrder(OLD.motion, MOTION, 'Rewind motion', out);
    const hooks = { material: ['burning', 'shrunk'], eaten: ['shrunk', 'pits', 'etchShape'] };
    for (const g of ['material', 'fuel', 'eaten', 'acid', 'melting', 'dispenser']) {
        sameSet(OLD[g], [...rewindGroup(g).keys, ...(hooks[g] || [])], `Rewind group ${g}`, out);
    }
    // (the fuel group's listing fields: lists() true where any is set)
    const fuel = rewindGroup('fuel');
    const lists = fuel.keys.filter(k => fuel.lists({ [k]: k === 'burning' || k === 'spent' || k === 'set' ? true : 1 }));
    sameSet(OLD.fuelLists, lists, 'fuel snapshot: what puts a drop in it', out);
    if (fuel.lists({})) out.push('fuel snapshot: a drop with nothing set is kept');
    sameSet(OLD.cells, [...CELL_PLANES.always, ...CELL_PLANES.ifBurnt.map(([k]) => k), ...CELL_PLANES.ifThere, ...CELL_PLANES.perGrid], 'cell planes kept', out);
    sameValues(OLD.retryMaterial, retryOf('material'), 'Retry, material', out);
    sameValues(OLD.retryFuel, retryOf('fuel'), 'Retry, fuel drops', out);
    sameValues(OLD.retryFuelBody, retryOf('fuelBody'), 'Retry, rubber', out);
    sameValues(OLD.retryEaten, retryOf('eaten'), 'Retry, eaten', out);
    sameValues(OLD.retryAcid, retryOf('acid'), 'Retry, acid drops', out);
    sameValues(OLD.retryMelting, retryOf('melting'), 'Retry, melting', out, { onlyWhereSet: ['glassMelt', 'meltDue'] });
    sameValues(OLD.revive, reviver(), 'brought back', out);
    sameValues(OLD.retryChime, retryOf('chime'), 'Retry, chimes', out);
    // A wooden rope's fire (pulleys' stage 4) is the first state kept on a joint: its group as written in the plan,
    // and none of it in a body's lists (a body list that took a joint field would show above as a key not in the old)
    sameOrder(ROPE.keys, rewindGroup('rope').keys, 'Rewind group rope', out);
    sameValues(ROPE.retry, retryOf('rope'), 'Retry, rope', out, { onlyWhereSet: Object.keys(ROPE.retry) });
    for (const k of ROPE.keys) {
        for (const g of ['material', 'fuel', 'eaten', 'acid', 'melting', 'dispenser']) if (rewindGroup(g).keys.includes(k)) out.push(`Rewind group ${g} has the rope's ${k}`);
        if (RUNTIME_KEYS.includes(k) || NEVER_SAVED.includes(k) || CARRIED_ON_LOAD.includes(k)) out.push(`a body's save list has the rope's ${k}`);
    }
    return out;
}

// ---- The two copies of the game --------------------------------------------------------------------------------------
const MODULES = {
    engine: 'core/engine.js', state: 'core/state.js', loop: 'loop.js', rewind: 'toys/rewind.js', serialize: 'scene/serialize.js',
    editing: 'scene/editing.js', simulation: 'scene/simulation.js', materials: 'physics/materials.js', gas: 'physics/gas.js',
    random: 'physics/random.js', fire: 'dev/firelab.js', holes: 'dev/holelab.js', challenge: 'challenges/challenge.js',
    demo: 'scene/demo.js', grid: 'physics/grid.js'
};

let sides = null;
async function loadSides() {
    if (sides) return sides;
    const load = async root => {
        await import(root + 'loop.js'); // (first, as main.js does: the modules import each other in a cycle)
        const m = {};
        for (const [k, p] of Object.entries(MODULES)) m[k] = await import(root + p);
        return m;
    };
    const fresh = await load(NEW_ROOT);
    const old = await load(OLD_ROOT);
    // A copy is only imported: make the start-up calls its main.js would have
    const startUp = async (root, side) => {
        (await import(root + 'matter/registry.js')).initMatter();
        side.materials.initMaterials();
        (await import(root + 'toys/holes/features.js')).initHoles();
        (await import(root + 'physics/collisions.js')).initCollisions();
        side.gas.initGas((await import(root + 'toys/bomb.js')).blast);
        (await import(root + 'physics/fuels.js')).initFuels();
        // (electricity came after a4b55a2: a copy that has it gets its start-up call)
        if (OLD_LAYOUT === 'new') (await import(root + 'physics/electricity.js')).initElectricity();
        side.state.state.mode = 'sandbox';
    };
    await startUp(OLD_ROOT, old);
    if (NEW_ROOT !== '/js/') await startUp(NEW_ROOT, fresh);
    await fresh.fire.scenes();
    await old.fire.scenes();
    sides = { new: fresh, old };
    return sides;
}

function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const pause = () => new Promise(done => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => done();
    channel.port2.postMessage(0);
});

// Runs fn(side) for each copy in turn, each with its own Math.random stream
let rand = null;
function both(fn) {
    const was = Math.random;
    const out = {};
    try {
        for (const k of ['new', 'old']) {
            Math.random = rand[k];
            out[k] = fn(sides[k], k);
        }
    } finally {
        Math.random = was;
    }
    return out;
}

async function bothAsync(fn) {
    const was = Math.random;
    const out = {};
    try {
        for (const k of ['new', 'old']) {
            Math.random = rand[k];
            out[k] = await fn(sides[k], k);
        }
    } finally {
        Math.random = was;
    }
    return out;
}

// ---- Noting everything ---------------------------------------------------------------------------------------------
function hashNumbers(list) {
    const values = Float64Array.from(list, Number);
    const bytes = new Uint8Array(values.buffer);
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
    return `#${list.length}:${(h >>> 0).toString(16)}`;
}

// A value as text that can be compared: bodies and joints by id, typed arrays by a hash
function plain(v, depth = 0) {
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    const t = typeof v;
    if (t === 'number') return Object.is(v, -0) ? '-0' : String(v);
    if (t === 'boolean' || t === 'string') return JSON.stringify(v);
    if (t === 'function') return 'function';
    if (ArrayBuffer.isView(v)) return `${v.constructor.name}${hashNumbers(v)}`;
    if (depth > 6) return '...';
    if (Array.isArray(v)) return `[${v.map(x => plain(x, depth + 1)).join(',')}]`;
    if (t === 'object') {
        if (typeof v.id === 'number' && (v.parts || v.bodyA !== undefined)) return `<${v.parts ? 'body' : 'joint'} ${v.id}>`;
        return `{${Object.keys(v).map(k => `${k}:${plain(v[k], depth + 1)}`).join(',')}}`;
    }
    return String(v);
}

const UNSAVED = new Set([...OLD.runtime, ...OLD.neverSaved]);

function noteBody(b) {
    const out = {
        id: b.id, x: b.position.x, y: b.position.y, angle: b.angle, vx: b.velocity.x, vy: b.velocity.y, spin: b.angularVelocity,
        isStatic: b.isStatic, area: b.area, mass: b.mass, density: b.density, friction: b.friction, frictionStatic: b.frictionStatic,
        restitution: b.restitution, frictionAir: b.frictionAir, timeScale: b.timeScale, sleeping: b.isSleeping,
        parts: b.parts.length, corners: hashNumbers(b.parts.flatMap(p => p.vertices.flatMap(v => [v.x, v.y]))),
        group: b.collisionFilter ? b.collisionFilter.group : 0
    };
    const m = b.customMeta;
    if (m) {
        // (the order of the keys a save writes is compared too: it writes them in it. Not that of the keys it leaves
        // out: a restore or a Retry creates those in the order of its own list, which the old lists didn't agree on
        // among themselves, and nothing else reads them in order)
        out['meta.@order'] = Object.keys(m).filter(k => !UNSAVED.has(k)).join(' ');
        for (const k of Object.keys(m)) if (k !== 'slot') out[`meta.${k}`] = plain(m[k]);
    }
    if (b._grid) for (const k of Object.keys(b._grid)) out[`cells.${k}`] = plain(b._grid[k]);
    return out;
}

function note(side) {
    const { Composite, world } = side.engine;
    const { state } = side.state;
    const bodies = Composite.allBodies(world).map(noteBody);
    const joints = Composite.allConstraints(world).map(c => ({ id: c.id, a: c.bodyA ? c.bodyA.id : 0, b: c.bodyB ? c.bodyB.id : 0, length: c.length, stiffness: c.stiffness, damping: c.damping, meta: plain(c.customMeta) }));
    const w = {
        stepCounter: state.stepCounter, history: state.history.length, burning: side.materials.burningBodies().size,
        burningDrops: side.materials.burningDrops().size, gas: plain(side.gas.gasTotals()), holes: state.attractors.length,
        grids: side.grid.activeGrids().size, challenge: state.challenge ? plain({ steps: state.challenge.steps, solved: state.challenge.solved, result: state.challenge.result }) : 'none'
    };
    return { bodies, joints, world: w };
}

function compareNotes(a, b, where, out) {
    const max = 12;
    const before = out.length;
    const add = s => { if (out.length - before < max) out.push(`${where}: ${s}`); };
    for (const k of Object.keys(a.world)) if (!Object.is(a.world[k], b.world[k])) add(`world.${k} ${b.world[k]} (old) against ${a.world[k]} (new)`);
    if (a.bodies.length !== b.bodies.length) add(`${b.bodies.length} bodies (old) against ${a.bodies.length} (new)`);
    for (let i = 0; i < Math.min(a.bodies.length, b.bodies.length); i++) {
        const x = a.bodies[i];
        const y = b.bodies[i];
        for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
            if (!Object.is(x[k], y[k])) add(`body ${i} (${y['meta.material'] || y['meta.fluidKind'] || 'thing'}) ${k}: ${y[k]} (old) against ${x[k]} (new)`);
        }
    }
    if (a.joints.length !== b.joints.length) add(`${b.joints.length} joints (old) against ${a.joints.length} (new)`);
    for (let i = 0; i < Math.min(a.joints.length, b.joints.length); i++) {
        for (const k of Object.keys(a.joints[i])) if (!Object.is(a.joints[i][k], b.joints[i][k])) add(`joint ${i} ${k}: ${b.joints[i][k]} (old) against ${a.joints[i][k]} (new)`);
    }
    if (out.length - before >= max) out.push(`${where}: ...and more`);
}

// ---- Reading a snapshot field by field -----------------------------------------------------------------------------
// { group: { body id: { field: value } } }, from either layout
function readSnapshot(snap, layout) {
    const out = {};
    const put = (group, b, field, v) => {
        const g = out[group] || (out[group] = {});
        (g[b.id] || (g[b.id] = {}))[field] = plain(v);
    };
    out.motion = `${snap.bodies.map(b => b.id).join(' ')} ${plain(snap.data)}`;
    for (const k of ['blast', 'wells', 'fixed', 'gas']) out[k] = plain(snap[k]);
    const mat = snap.mat;
    if (mat) {
        out.letGo = mat.letGo;
        if (layout === 'old') {
            mat.bodies.forEach((b, k) => OLD.material.forEach((f, j) => put('material', b, f, mat.values[k * 15 + j])));
            mat.lava.forEach((b, d) => put(b.customMeta.fluidKind === 'ash' ? 'ash' : 'lava', b, b.customMeta.fluidKind === 'ash' ? 'ashLife' : 'cool', mat.left[d]));
            (mat.glass || []).forEach(([b, x, owed]) => {
                if (b.customMeta.fluidKind === 'moltenGlass' || b.customMeta.fluidKind === 'molten') put('molten', b, 'heat', x);
                else { put('melting', b, 'glassMelt', x); put('melting', b, 'meltDue', owed); }
            });
            if (mat.fuel) mat.fuel.list.forEach((b, i) => OLD.fuel.forEach((f, j) => put('fuel', b, f, mat.fuel.data[i * 12 + j])));
            if (mat.grids) for (let i = 0; i < mat.grids.length; i += 8) OLD.cells.forEach((f, j) => put('cells', mat.grids[i], f, mat.grids[i + 2 + j]));
        } else {
            const g = rewindGroup('material');
            mat.bodies.forEach((b, k) => {
                // (since stage 5 only rows that hold something are kept: rowOf -1 is zeros, shrunk 1)
                const at = j => (!mat.rowOf ? mat.values[k * mat.row + j] : mat.rowOf[k] >= 0 ? mat.values[mat.rowOf[k] * mat.row + j] : j === mat.row - 1 ? 1 : 0);
                g.keys.forEach((f, j) => put('material', b, f, at(j)));
                put('material', b, 'burning', at(g.size));
                put('material', b, 'shrunk', at(g.size + 1));
            });
            mat.lava.forEach((b, d) => {
                const ash = b.customMeta.fluidKind === 'ash';
                const grp = rewindGroup(ash ? 'ash' : 'lava');
                grp.keys.forEach((f, j) => put(ash ? 'ash' : 'lava', b, f, mat.left[d * mat.dropRow + j]));
            });
            const melting = rewindGroup('melting');
            (mat.glass || []).forEach(([b, v]) => {
                if (b.customMeta.fluidKind === 'moltenGlass' || b.customMeta.fluidKind === 'molten') put('molten', b, 'heat', v[0]);
                else melting.keys.forEach((f, j) => put('melting', b, f, v[j]));
            });
            const fuel = rewindGroup('fuel');
            if (mat.fuel) mat.fuel.list.forEach((b, i) => fuel.keys.forEach((f, j) => put('fuel', b, f, mat.fuel.data[i * mat.fuel.row + j])));
            const planes = [...CELL_PLANES.always, ...CELL_PLANES.ifBurnt.map(([k]) => k), ...CELL_PLANES.ifThere, ...CELL_PLANES.perGrid];
            const row = 2 + planes.length;
            if (mat.grids) for (let i = 0; i < mat.grids.length; i += row) planes.forEach((f, j) => put('cells', mat.grids[i], f, mat.grids[i + 2 + j]));
            // A wooden rope's fire, by joint id (pulleys' stage 4: only a scene with a wooden rope alight has it)
            const rope = rewindGroup('rope');
            if (mat.ropes) mat.ropes.ropes.forEach((c, k) => rope.keys.forEach((f, j) => put('rope', c, f, mat.ropes.values[k * rope.size + j])));
        }
    }
    if (snap.acid) {
        for (const row of snap.acid) {
            const b = row[0];
            if (layout === 'old') {
                if (row.length === 3) OLD.acid.forEach((f, j) => put('acid', b, f, row[1 + j]));
                else OLD.eaten.forEach((f, j) => put('eaten', b, f, row[1 + j]));
            } else if (row.length === 2) {
                rewindGroup('acid').keys.forEach((f, j) => put('acid', b, f, row[1][j]));
            } else {
                rewindGroup('eaten').keys.forEach((f, j) => put('eaten', b, f, row[1][j]));
                put('eaten', b, 'shrunk', row[2]);
                put('eaten', b, 'pits', row[3]);
                put('eaten', b, 'etchShape', row[4]);
            }
        }
    }
    if (snap.dispensers) {
        for (const row of snap.dispensers) {
            if (layout === 'old') OLD.dispenser.forEach((f, j) => put('dispenser', row[0], f, row[1 + j]));
            else rewindGroup('dispenser').keys.forEach((f, j) => put('dispenser', row[0], f, row[1][j]));
        }
    }
    return out;
}

function compareSnapshots(a, b, where, out) {
    const before = out.length;
    const walk = (x, y, path) => {
        if (out.length - before > 12) return;
        if (typeof x !== 'object' || x === null || typeof y !== 'object' || y === null) {
            if (!Object.is(x, y)) out.push(`${where}: snapshot ${path}: ${y} (old) against ${x} (new)`);
            return;
        }
        for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${path}.${k}`);
    };
    walk(a, b, '');
}

// ---- Scenes ----------------------------------------------------------------------------------------------------------
function compareNow(where, out) {
    const n = both(s => note(s));
    compareNotes(n.new, n.old, where, out);
}

function saveText(side) {
    const { Composite, world } = side.engine;
    return JSON.stringify(side.serialize.serializeScene()) + '\n' + JSON.stringify(side.serialize.serializeParts(Composite.allBodies(world)));
}

function checkpoint(name, at, step, out) {
    const where = `${name} @${at}`;
    compareNow(where, out);
    const snaps = both((s, k) => readSnapshot(s.state.state.history[s.state.state.history.length - 1] || { bodies: [], data: [] }, k === 'old' ? OLD_LAYOUT : 'new'));
    compareSnapshots(snaps.new, snaps.old, where, out);
    const saved = both(s => saveText(s));
    if (saved.new !== saved.old) out.push(`${where}: the save differs (${saved.old.length} characters old, ${saved.new.length} new; first at ${[...saved.new].findIndex((c, i) => c !== saved.old[i])})`);
    // Back half a second, as the Rewind bar does, then on
    both(s => {
        const h = s.state.state.history;
        if (h.length > 0) s.rewind.restoreRewindSnapshot(Math.max(0, h.length - 16));
    });
    compareNow(`${where} restored`, out);
    both(s => step(s, 60));
    compareNow(`${where} restored, 60 steps on`, out);
}

function endOfScene(name, step, out) {
    const where = `${name} end`;
    // Retry: a level's own, or what it calls for every body
    both(s => {
        if (s.state.state.challenge) s.challenge.retryChallenge();
        else s.materials.resetMaterialState(s.engine.Composite.allBodies(s.engine.world));
    });
    compareNow(`${where} after Retry`, out);
    both(s => step(s, 60));
    compareNow(`${where} after Retry, 60 steps on`, out);
    // Saved, loaded again and saved again
    const saved = both(s => JSON.stringify(s.serialize.serializeScene()));
    if (saved.new !== saved.old) out.push(`${where}: the save differs`);
    both(s => {
        s.engine.setNextId(FIRST_ID);
        s.serialize.deserializeScene(JSON.parse(saved.new));
    });
    compareNow(`${where} loaded`, out);
    const again = both(s => JSON.stringify(s.serialize.serializeScene()));
    if (again.new !== again.old) out.push(`${where}: the save of the loaded scene differs`);
    // (a save that doesn't come back as it was is noted, not counted, where the old code does the same: notes)
    if ((again.new !== saved.new) !== (again.old !== saved.old)) out.push(`${where}: loaded and saved again, the save comes back as it was in one copy and not in the other`);
    else if (again.new !== saved.new) notes.push(`${where}: loaded and saved again, the save is not the one it was loaded from (old code the same)`);
}

const FIRE_AT = [2, 6]; // seconds after a fire scene's last event
const HOLE_AT = [2, 5]; // seconds into a hole lab scene or a level

async function fireScene(name, out) {
    const built = await bothAsync(async s => {
        s.engine.setNextId(FIRST_ID);
        return s.fire.build(name);
    });
    const last = built.new.events.reduce((t, e) => Math.max(t, parseFloat(e)), 0);
    const step = (s, n) => s.fire.step(n);
    let steps = 0;
    compareNow(`${name} built`, out);
    for (const after of FIRE_AT) {
        const target = 2 * Math.round(((last + after) * 60) / 2);
        both(s => step(s, target - steps));
        steps = target + 60;
        checkpoint(name, `${target / 60}s`, step, out);
    }
    endOfScene(name, step, out);
}

function holeScene(name, out) {
    both(s => {
        s.random.seedPhysicsRandom(null);
        s.holes.buildScene(name);
    });
    const step = (s, n) => { for (let i = 0; i < n; i++) s.loop.physicsStep(); };
    compareNow(`${name} built`, out);
    let steps = 0;
    for (const at of HOLE_AT) {
        both(s => step(s, at * 60 - steps));
        steps = at * 60 + 60;
        checkpoint(name, `${at}s`, step, out);
    }
    endOfScene(name, step, out);
}

// Runs fn with the page put back afterwards: saved game and settings, Math.random, the clock, the menu's scene
async function keeping(fn) {
    await loadSides();
    const s = sides.new;
    s.holes.gameStarted();
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    const was = { paused: s.state.state.menuPaused, floor: s.state.state.floorEnabled, random: Math.random, demo: s.demo.menuDemoRunning() };
    if (was.demo) s.demo.stopMenuDemo();
    s.state.state.menuPaused = true;
    performance.now = () => STOPPED_CLOCK;
    rand = { new: seeded(SEED), old: seeded(SEED) };
    try {
        return await fn();
    } finally {
        delete performance.now;
        Math.random = was.random;
        for (const k of ['new', 'old']) {
            const side = sides[k];
            side.fire.done();
            if (side.state.state.challenge) side.challenge.exitChallenge();
            side.editing.clearCanvas(true);
            side.state.state.gravityDir = 'down';
            side.simulation.setGravityState(false, true);
        }
        s.state.state.floorEnabled = was.floor;
        localStorage.clear();
        Object.keys(kept).forEach(k => localStorage.setItem(k, kept[k]));
        s.state.state.menuPaused = was.paused;
        if (was.demo) s.demo.startMenuDemo();
    }
}

export const status = { scene: null, done: 0, of: 0 };
// What check() and saves() saw that is the same in both copies but worth knowing (not counted as a difference)
export const notes = [];

// Every fire lab scene, hole lab scene and level (or those named; part/parts to split a long run). [] is right.
export async function check(names = null, { part = 0, parts = 1 } = {}) {
    await loadSides();
    const all = names || [...(await sides.new.fire.scenes()), ...sides.new.holes.sceneNames(), ...sides.new.holes.levelNames()];
    const mine = all.filter((_, i) => i % parts === part);
    const out = [...lists()];
    notes.length = 0;
    status.of = mine.length;
    status.done = 0;
    await keeping(async () => {
        for (const name of mine) {
            status.scene = name;
            try {
                rand = { new: seeded(SEED), old: seeded(SEED) };
                if (name.includes(':')) holeScene(name, out);
                else await fireScene(name, out);
            } catch (e) {
                out.push(`${name}: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
            }
            status.done++;
            await pause();
        }
    });
    status.scene = null;
    return out;
}

// Every level file in levels/ loaded as a save (as it is, as a save from before exact grip and weight, and as one
// from before the world frame), saved again and compared, old code against new. [] is right.
export async function saves() {
    await loadSides();
    const out = [...lists()];
    notes.length = 0;
    const names = await levelFileNames();
    await keeping(async () => {
        for (const file of names) {
            const data = await (await fetch(`/levels/${file}`, { cache: 'reload' })).json();
            const forms = {
                asIs: data,
                notExact: { ...data, exact: undefined },
                screenFrame: { ...data, frame: undefined }
            };
            for (const [form, d] of Object.entries(forms)) {
                const where = `${file} (${form})`;
                both(s => {
                    s.engine.setNextId(FIRST_ID);
                    s.state.state.stepCounter = 0; // (a load doesn't set it: the page's own game has counted on)
                    s.serialize.deserializeScene(structuredClone(d));
                });
                compareNow(`${where} loaded`, out);
                const saved = both(s => saveText(s));
                if (saved.new !== saved.old) out.push(`${where}: the save differs`);
                if (form === 'asIs') {
                    const strip = x => JSON.stringify(JSON.parse(x.split('\n')[0]).bodies);
                    const file = JSON.stringify(data.bodies);
                    const back = { new: strip(saved.new) === file, old: strip(saved.old) === file };
                    if (back.new !== back.old) out.push(`${where}: saved again, it comes back as the file in one copy and not the other`);
                    else if (!back.new) notes.push(`${where}: saved again, its bodies are not the file's (old code the same)`);
                }
                await pause();
            }
        }
    });
    return out;
}

// Every file in levels/, from the server's listing of the folder (dev/serve.py lists folders as a plain server does)
async function levelFileNames() {
    const page = await (await fetch('/levels/', { cache: 'reload' })).text();
    const names = [...page.matchAll(/href="([^"/]+\.json)"/g)].map(m => decodeURIComponent(m[1]));
    if (names.length === 0) throw new Error('No listing of levels/');
    return names;
}

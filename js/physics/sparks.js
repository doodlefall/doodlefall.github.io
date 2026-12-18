// Sparks (docs/fire-and-materials.md, stage 5): glowing bits of burning stuff that fly from a fire. They come from
// two places and fly and land the same way:
// - A fire big enough throws embers up from the top of its flames: more for a bigger fire, by the square root of how
//   much of it burns (heat.js gatherFires), none from a small one (a candle, a twig, a lone block). They rise in the
//   fire's plume (heat.js plumeAt), which is taller and stronger for a bigger fire, so its embers go higher and fly
//   longer; they drift on the air, fall once they are out of the hot air, and cool as they fly.
// - Burning coal pops now and then and throws a spark (materials.js calls spit for it).
// A spark flies until it hits something, a ceiling or the floor included, or until it has cooled too far to glow.
// Landing on fuel it heats that spot (materials.js sparkLands; fuels.js for drops of fuel): paper, gunpowder and oil
// light from one spark, charcoal and thin dry wood from a hot one or several, thick wood, coal and rubber barely
// notice, wet things never light. Landing on anything else, it goes out.
// render/sparks.js draws them. Everything that moves them or decides what lights draws on physicsRandom, so the fire
// lab's scenes repeat; while no fire is big enough to throw them, none is drawn.
import { playBurst } from '../audio/audio.js';
import { engine } from '../core/engine.js';
import { state } from '../core/state.js';
import { DT, FIRE_CELL, fireCellAbove, lastFireCells, upward } from './heat.js';
import { sparkLands, sparkOnDrop } from './materials.js';
import { pointInBody } from './queries.js';
import { physicsRandom } from './random.js';
import { BUDGETS } from '../matter/products.js';

const TICK = 2; // physics steps a materials tick stands for (materials.js)
const STEP_S = 1 / 60;
const SPARKS_MOST = BUDGETS.sparks; // in the air at once, from all fires and coal: past this, a fire throws none until some land

// ---- From a fire's plume -------------------------------------------------------------------------------------
const SPARKS_FROM = 1500; // px² burning: a smaller fire throws none (a 40 px crate burning hard is about this)
const SPARK_RATE = 1 / 4; // sparks a second for each px the square root of a fire's size is past that: 4 a second from
// a fire of 3,000 px² (a 6x5 heap of 20 px blocks burning hard), 30 from a burning pile of 30,000 (the cap holds it).
// Only the top of a fire throws them (the cells of it with no fire above), by its share of the fire: a little fewer.
const OWED_MOST = 3; // sparks owed at most (a fire that flares up doesn't throw a burst of them at once)
const LAUNCH = 1.6; // px a step: how fast an ember leaves the top of the flames, from half this to one and a half times
const SPARK_HOT = 1; // an ember is a little hotter than the fire it came from (EMBER_HOT times), up to about 1,000 °C
const EMBER_HOT = 1.2;
// ---- From coal --------------------------------------------------------------------------------------------------
const SPIT_RATE = 0.12; // pops a second from a lump of coal burning in the open (fewer as it smoulders)
const SPIT_HEAT = 0.9; // a spark coal spits is about 900 °C...
const SPIT_GLOWS = [0.8, 1.3]; // ...and tiny: it glows for about a second
// ---- Flying ---------------------------------------------------------------------------------------------------
const LIFT = 3; // px a step: how fast the plume's hot air rises where it is strongest (slower higher up: plumeAt)
const DRAG_LEAST = 0.85; // share of its speed against the air an ember keeps a step: it falls at 1.6 to 3.2 px a step
const DRAG_MOST = 0.92; // (95 to 190 px a second: an ember is light, its air drag soon matches its weight)
const DRIFT = 1.5; // px a step at most: how fast the plume's churning air carries it across, a way of its own...
const STILL = 0.35; // ...and this share of that out of the plume, in the still air around a fire
const SPREAD = 1.2; // px a step: the plume throws what it carries out from its middle (heat.js plumeAt's side)
const GLOWS = [2, 5]; // s an ember glows on, burning, from the least to the most (by the random number it gets)...
const COOLS = 8; // ...while its heat over the room's falls slowly, by e (2.7 times) in this long...
const DIES = 0.7; // ...then it is burnt out and keeps this share of its heat a tick, dark in a few tenths of a second
const DARK = 0.3; // it goes out below this (300 °C)
const CLEAR = 10; // ticks a fresh spark is leaving its fire: it flies through burning things. An ember a fire threw is
// in its flames that long: what it hits meanwhile it doesn't heat (it goes out there), as the fire's own flames and
// plume heat that already (materials.js)

const sparks = []; // { x, y, vx, vy (px a step), heat, age, glows (ticks: how long it burns on), ember (a fire threw it,
// not coal), drag, drift, x0, y0
// (where it was thrown), top (the highest it has been above that, px), xs, ys (where it was after each step of the tick) }
let owed = 0; // sparks the fires owe, a share of one carried from tick to tick
const rates = []; // by cell (lastFireCells): sparks a second from it

// What the fire lab reads (dev/firelab.js): sparks thrown (fromFires of them by fires, the rest by coal), landed on
// something, landed on fuel, lit what they landed on, the most in the air at once, and how high and far one got from
// where it was thrown (px, the most). log, when the lab sets it to an array: each spark's end, [x0, y0, x, y, heat,
// ticks, how (2: it lit what it landed on, 1: landed on fuel, 0: on anything else, -1: went out in the air)]
export const sparkStats = { thrown: 0, fromFires: 0, landed: 0, onFuel: 0, lit: 0, most: 0, highest: 0, farthest: 0, log: null };

// The fire lab can stop the fires throwing sparks (coal still pops), to see what a fire does without them
let throwing = true;
export function fireSparks(on) {
    throwing = on;
    if (!on) owed = 0;
}

export function allSparks() {
    return sparks;
}

export function clearSparks() {
    sparks.length = 0;
    owed = 0;
}

// glows: [least, most] seconds it burns on
function make(x, y, vx, vy, heat, glows) {
    const s = { x, y, vx, vy, heat, age: 0, glows: 0, ember: false, drag: 0, drift: 0, x0: x, y0: y, top: 0, xs: new Float64Array(TICK), ys: new Float64Array(TICK) };
    s.glows = (glows[0] + (glows[1] - glows[0]) * physicsRandom()) / DT;
    s.drag = DRAG_LEAST + (DRAG_MOST - DRAG_LEAST) * physicsRandom();
    s.drift = (physicsRandom() - 0.5) * 2 * DRIFT;
    sparks.push(s);
    sparkStats.thrown++;
    if (sparks.length > sparkStats.most) sparkStats.most = sparks.length;
    return s;
}

// How many sparks a second a fire this big throws (px² burning)
function rateOf(size) {
    return size > SPARKS_FROM ? (Math.sqrt(size) - Math.sqrt(SPARKS_FROM)) * SPARK_RATE : 0;
}

// The fires throw what they owe, each from the top of its flames: from the cells of fire with none above them, each by
// how much burns in it
function throwFromFires(up) {
    const cells = lastFireCells();
    if (!up || cells.length === 0) {
        owed = 0;
        return;
    }
    let total = 0;
    rates.length = cells.length;
    for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        rates[i] = 0;
        if (c.fire <= SPARKS_FROM || !(c.size > 0) || fireCellAbove(c, up)) continue;
        rates[i] = (rateOf(c.fire) * c.size) / c.fire;
        total += rates[i];
    }
    if (total <= 0) {
        owed = 0;
        return;
    }
    owed = Math.min(OWED_MOST, owed + total * DT);
    while (owed >= 1) {
        owed -= 1;
        if (sparks.length >= SPARKS_MOST) continue;
        let pick = physicsRandom() * total;
        let i = 0;
        let last = -1; // (the last cell that throws any: rounding can't pick past it)
        for (; i < cells.length; i++) {
            if (rates[i] <= 0) continue;
            last = i;
            if (pick <= rates[i]) break;
            pick -= rates[i];
        }
        fromCell(cells[i < cells.length ? i : last], up);
    }
}

// An ember from the top of a cell of fire, somewhere across it
function fromCell(c, up) {
    const across = physicsRandom();
    let x, y;
    if (up.vertical) {
        x = c.x0 + (c.x1 - c.x0) * across;
        y = up.up < 0 ? c.y0 : c.y1;
    } else {
        y = c.y0 + (c.y1 - c.y0) * across;
        x = up.up < 0 ? c.x0 : c.x1;
    }
    const ux = up.vertical ? 0 : up.up;
    const uy = up.vertical ? up.up : 0;
    const speed = LAUNCH * (0.5 + physicsRandom());
    const side = (physicsRandom() - 0.5) * LAUNCH;
    const heat = Math.min(SPARK_HOT, c.heat * EMBER_HOT) * (0.85 + 0.15 * physicsRandom());
    make(x, y, ux * speed - uy * side, uy * speed + ux * side, heat, GLOWS).ember = true;
    sparkStats.fromFires++;
}

// A burning lump of coal, each tick: now and then it pops and throws a spark from its top
export function spit(b, meta) {
    if (physicsRandom() >= SPIT_RATE * DT * (meta.fireStrength || 0) || sparks.length >= SPARKS_MOST) return;
    const up = upward();
    const ux = up ? (up.vertical ? 0 : up.up) : 0;
    const uy = up ? (up.vertical ? up.up : 0) : -1;
    const bb = b.bounds;
    const half = (Math.abs(uy) * (bb.max.y - bb.min.y) + Math.abs(ux) * (bb.max.x - bb.min.x)) / 2;
    const side = (physicsRandom() - 0.5) * 2 * half * 0.7;
    const x = b.position.x + ux * half - uy * side;
    const y = b.position.y + uy * half + ux * side;
    const speed = 1.6 + 2.6 * physicsRandom();
    const turn = (physicsRandom() - 0.5) * 1.8;
    const c = Math.cos(turn), s = Math.sin(turn);
    make(x, y, (ux * c - uy * s) * speed, (ux * s + uy * c) * speed, SPIT_HEAT, SPIT_GLOWS);
    meta.popAt = state.stepCounter; // (its cracks flare: render/char.js)
    playBurst('pop');
}

// Burning char that crumbles (materials.js shatter, burning.js crumbleChar) throws a burst of sparks from (x, y): up
// and out, as from a poked fire
export function sparkBurst(x, y, count) {
    const up = upward();
    const ux = up ? (up.vertical ? 0 : up.up) : 0;
    const uy = up ? (up.vertical ? up.up : 0) : -1;
    for (let i = 0; i < count && sparks.length < SPARKS_MOST; i++) {
        const speed = 1.5 + 3 * physicsRandom();
        const turn = (physicsRandom() - 0.5) * 2.2;
        const c = Math.cos(turn), s = Math.sin(turn);
        make(x, y, (ux * c - uy * s) * speed, (ux * s + uy * c) * speed, SPIT_HEAT, GLOWS);
    }
}

// ---- Each tick (materials.js, at the tick's end) -----------------------------------------------------------------
// The fires throw sparks; sparks fly, cool and land. plume(x, y): how strongly a fire's hot air rises there, 0 to 1
// (materials.js, heat.js plumeAt); up: heat.js upward()
export function stepSparks(all, up, plume) {
    if (throwing) throwFromFires(up);
    if (sparks.length === 0) return;
    fly(up, plume);
    land(all);
}

// The plume is the same all over a cell of fire (heat.js plumeAt): it is looked up once a tick for each cell sparks are
// in, [strength, side] (side: which way across the plume its middle lies)
const side = { side: 0 };
const plumes = new Map();

function plumeIn(x, y, plume) {
    const key = Math.floor(x / FIRE_CELL) * 100003 + Math.floor(y / FIRE_CELL);
    let p = plumes.get(key);
    if (!p) {
        p = [plume(x, y, side), side.side];
        plumes.set(key, p);
    }
    return p;
}

function fly(up, plume) {
    plumes.clear();
    const g = engine.gravity;
    const ga = g.scale * 1000 * 1000 * STEP_S * STEP_S; // (px a step² for gravity 1)
    const gx = g.x * ga;
    const gy = g.y * ga;
    const ux = up ? (up.vertical ? 0 : up.up) : 0;
    const uy = up ? (up.vertical ? up.up : 0) : 0;
    const cool = Math.exp(-DT / COOLS);
    for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        // The air it rides: up the plume, and across with its drift
        const here = up ? plumeIn(s.x, s.y, plume) : null;
        const p = here ? here[0] : 0;
        const rise = LIFT * p;
        const drift = p > 0 ? s.drift : s.drift * STILL;
        const out = p > 0 ? -here[1] * SPREAD : 0;
        const ax = ux * rise - uy * drift + (uy ? out : 0);
        const ay = uy * rise + ux * drift + (ux ? out : 0);
        for (let k = 0; k < TICK; k++) {
            s.vx = ax + (s.vx + gx - ax) * s.drag;
            s.vy = ay + (s.vy + gy - ay) * s.drag;
            s.x += s.vx;
            s.y += s.vy;
            s.xs[k] = s.x;
            s.ys[k] = s.y;
        }
        s.heat *= s.age < s.glows ? cool : DIES;
        s.age++;
        const high = (s.x - s.x0) * ux + (s.y - s.y0) * uy;
        if (high > s.top) s.top = high;
    }
}

// ---- Landing --------------------------------------------------------------------------------------------------
// Each spark stops in the first thing that holds one of the points it passed this tick. The sparks are filed in a grid
// by where they flew this tick; each body is looked at once, against the sparks in the cells its bounds cover.
const CELL = 32; // px
const WIDE = 24; // a body over more cells than this is tested against every spark
const grid = new Map();
const hitBy = []; // by spark: the body it stopped in, and at which of the tick's steps
const hitAt = [];
const keyOf = (cx, cy) => (cx + 4096) * 8192 + (cy + 4096);

function land(all) {
    grid.clear();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        hitBy[i] = null;
        hitAt[i] = TICK;
        let sx0 = s.xs[0], sx1 = s.xs[0], sy0 = s.ys[0], sy1 = s.ys[0];
        for (let k = 1; k < TICK; k++) {
            if (s.xs[k] < sx0) sx0 = s.xs[k];
            if (s.xs[k] > sx1) sx1 = s.xs[k];
            if (s.ys[k] < sy0) sy0 = s.ys[k];
            if (s.ys[k] > sy1) sy1 = s.ys[k];
        }
        if (sx0 < x0) x0 = sx0;
        if (sx1 > x1) x1 = sx1;
        if (sy0 < y0) y0 = sy0;
        if (sy1 > y1) y1 = sy1;
        for (let cx = Math.floor(sx0 / CELL); cx <= Math.floor(sx1 / CELL); cx++) {
            for (let cy = Math.floor(sy0 / CELL); cy <= Math.floor(sy1 / CELL); cy++) {
                const key = keyOf(cx, cy);
                const cell = grid.get(key);
                if (cell) cell.push(i);
                else grid.set(key, [i]);
            }
        }
    }
    for (let n = 0; n < all.length; n++) {
        const b = all[n];
        const meta = b.customMeta;
        if (!meta || meta.consumed || b.isSensor) continue;
        const bb = b.bounds;
        if (bb.max.x < x0 || bb.min.x > x1 || bb.max.y < y0 || bb.min.y > y1) continue;
        const cx0 = Math.floor(bb.min.x / CELL), cx1 = Math.floor(bb.max.x / CELL);
        const cy0 = Math.floor(bb.min.y / CELL), cy1 = Math.floor(bb.max.y / CELL);
        if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > WIDE) {
            for (let i = 0; i < sparks.length; i++) test(b, meta, i);
            continue;
        }
        for (let cx = cx0; cx <= cx1; cx++) {
            for (let cy = cy0; cy <= cy1; cy++) {
                const cell = grid.get(keyOf(cx, cy));
                if (!cell) continue;
                for (let j = 0; j < cell.length; j++) test(b, meta, cell[j]);
            }
        }
    }
    let keep = 0;
    for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        const b = hitBy[i];
        if (b) {
            s.x = s.xs[hitAt[i]];
            s.y = s.ys[hitAt[i]];
            landOn(b, s);
            continue;
        }
        if (s.heat >= DARK) sparks[keep++] = s;
        else noteFlight(s, -1);
    }
    sparks.length = keep;
}

// Does spark i stop in b this tick, earlier than in what it was found in so far?
function test(b, meta, i) {
    const s = sparks[i];
    if (meta.burning && s.age <= CLEAR) return;
    const bb = b.bounds;
    for (let k = 0; k < hitAt[i]; k++) {
        const x = s.xs[k], y = s.ys[k];
        if (x < bb.min.x || x > bb.max.x || y < bb.min.y || y > bb.max.y) continue;
        if (pointInBody(b, { x, y })) {
            hitBy[i] = b;
            hitAt[i] = k;
            return;
        }
    }
}

// A spark lands on b: on fuel, it heats the spot; on anything else, it goes out
function landOn(b, s) {
    sparkStats.landed++;
    const meta = b.customMeta;
    let lit = null;
    if (s.ember && s.age <= CLEAR) lit = null; // (still in its fire's flames)
    else if (meta.fuel) lit = sparkOnDrop(b, s.heat);
    else if (meta.material && !meta.burning) lit = sparkLands(b, s.heat, { x: s.x, y: s.y });
    if (lit !== null) sparkStats.onFuel++;
    if (lit) sparkStats.lit++;
    noteFlight(s, lit === null ? 0 : lit ? 2 : 1);
}

function noteFlight(s, how) {
    if (sparkStats.log) sparkStats.log.push([Math.round(s.x0), Math.round(s.y0), Math.round(s.x), Math.round(s.y), Math.round(s.heat * 100) / 100, s.age, how]);
    if (s.top > sparkStats.highest) sparkStats.highest = s.top;
    const far = Math.hypot(s.x - s.x0, s.y - s.y0);
    if (far > sparkStats.farthest) sparkStats.farthest = far;
}

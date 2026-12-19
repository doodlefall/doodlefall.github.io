// Stage 1's checks of the particle liquid (docs/particle-liquids.md), each a measure with a bar. check() returns
// the ones that fail ([] when all pass); report() returns every measure. The ones with Box2D bodies (the floating
// boxes, the piston, the speed with bodies) need bodies.js and run in the browser; the rest run under Node too:
//     const c = await import('/js/dev/liquidlab/checks.js');  await c.check()      // [] is right
//     console.table(await c.report())
//     node dev/liquidlab-node.mjs check
import { box } from './solver.js';
import { WORLD, FLOOR, worldBoxes } from './scenes.js';
import { QUALITY, ready } from './lab.js';
import { WasmLiquid } from './wasm.js';

const R = 5.8;   // the particle radius that fills to the depth of the game's drops of radius 4.2
const G = 0.1188;

export function liquid(opts = {}) {
    return new WasmLiquid({ radius: R, ...QUALITY, ...opts });
}

// Static shapes: world boxes [cx, cy, w, h, angle] as polygons fixed in the world
const polys = boxes => boxes.map(b => ({ type: 'polygon', body: -1, points: box(...b) }));

// The share of a pool's drops in the lower half of the height they fill, as "x% more below than above"
export function squeezeOf(l) {
    const e = l.extent(), mid = (e.top + e.bottom) / 2;
    let below = 0;
    for (let i = 0; i < l.n; i++) if (l.y[i] > mid) below++;
    return (below / (l.n - below) - 1) * 100;
}

// A deep pool settled: its lower half may hold at most 8% more drops than its upper, on average over its last 100 steps
export function squeeze(count = 10000, steps = 1500) {
    const l = liquid();
    const x0 = 100, x1 = 1500;
    l.setShapeList(polys([...worldBoxes(), [x0 - 8, 900 - 440, 16, 880, 0], [x1 + 8, 900 - 440, 16, 880, 0]]));
    l.fill(x0, 0, x1, FLOOR, 0, l.D * 0.83, null, count);
    // Settled, then the mean of 10 looks 10 steps apart: a deep pool still moves a little
    for (let i = 0; i < steps - 100; i++) l.step();
    let more = 0;
    for (let k = 0; k < 10; k++) { for (let i = 0; i < 10; i++) l.step(); more += squeezeOf(l) / 10; }
    return { check: `squeeze, ${count} drops`, value: round(more, 1), bar: '<= 8 (% more below)', pass: more <= 8 };
}

// Dam break: a column settled behind a gate, the gate taken away. No drop may rise above the column's settled top.
export function damBreak({ settle = 600, steps = 900, count = 2000 } = {}) {
    const l = liquid();
    const walls = [...worldBoxes(), [100 - 8, 900 - 350, 16, 700, 0], [1500 + 8, 900 - 350, 16, 700, 0]];
    l.setShapeList(polys([...walls, [400 + 4, 900 - 350, 8, 700, 0]]));
    l.fill(100, 0, 400, FLOOR, 0, l.D * 0.83, null, count);
    for (let i = 0; i < settle; i++) l.step();
    let top = Infinity;
    for (let i = 0; i < l.n; i++) top = Math.min(top, l.y[i]);
    l.setShapeList(polys(walls));
    let highest = Infinity, stepsOver = 0, front = -1;
    for (let s = 0; s < steps; s++) {
        l.step();
        let h = Infinity, far = 0;
        for (let i = 0; i < l.n; i++) { if (l.y[i] < h) h = l.y[i]; if (l.x[i] > 1400) far++; }
        if (front < 0 && far >= 10) front = s;
        if (h < top) stepsOver++;
        highest = Math.min(highest, h);
    }
    const over = top - highest;
    return { check: 'dam break: spray above the start', value: round(over, 1), bar: '<= 0 px', pass: over <= 0, start: round(top, 1), stepsOver, frontAtFarWall: front };
}

// A closed tank on a static body: the pushes on its walls and floor, summed over 120 settled steps, against the
// water's weight
export function tankWeight({ count = 1500, settle = 900, steps = 120, dropMass = 1 } = {}) {
    const l = liquid({ dropMass });
    const cx = 800, floorY = 860, w = 500, h = 400;
    // A U of three boxes on body 0, in its own frame (the body is at the tank's floor centre, unturned)
    const parts = [[0, 8, w + 32, 16], [-w / 2 - 8, -h / 2, 16, h + 32], [w / 2 + 8, -h / 2, 16, h + 32]];
    l.setShapeList(parts.map(p => ({ type: 'polygon', body: 0, points: box(...p, 0) })));
    const input = l.bodyInput();
    input.set([cx, floorY, 1, 0, 0, 0, 0, cx, floorY, 0, 0], 0);
    l.setBodies(1);
    l.fill(cx - w / 2, floorY - h, cx + w / 2, floorY, 0, l.D * 0.83, null, count);
    for (let i = 0; i < settle; i++) { l.setBodies(1); l.step(); }
    let sx = 0, sy = 0;
    const imp = l.impulses();
    for (let i = 0; i < steps; i++) { l.setBodies(1); l.step(); sx += imp[0]; sy += imp[1]; }
    const weight = l.n * dropMass * G * steps;
    const off = (sy / weight - 1) * 100;
    return { check: 'tank: pushes against the weight', value: round(off, 2), bar: 'within 2 %', pass: Math.abs(off) <= 2, sideways: round(sx / weight * 100, 2) };
}

// A jet at top speed against a 3 px wall, for `steps`: no drop may end up on the wall's far side. The walls reach
// 1,500 px above the floor, higher than any splash goes, so only a drop through the wall counts.
export function wallJet({ steps = 10000, rate = 2, most = 1500 } = {}) {
    const l = liquid();
    const wallX = 900;
    l.setShapeList(polys([...worldBoxes(), [wallX + 1.5, 150, 3, 1500, 0], [100 - 8, 150, 16, 1500, 0]]));
    const critical = l.D * l.iterations;
    let crossed = 0, made = 0, seed = 7;
    const rand = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    for (let s = 0; s < steps; s++) {
        // Fired straight at the wall at top speed; when the tank is full, the oldest drops go and new ones come
        for (let k = 0; k < rate && l.n < most; k++, made++) l.add(700 + rand() * 20, 300 + rand() * 500, critical * 0.98, (rand() - 0.5) * 2, 0);
        l.step();
        for (let i = 0; i < l.n; i++) if (l.x[i] > wallX + 3) crossed++;
        if (l.n >= most && s % 200 === 0) l.clear();
    }
    return { check: `jet at a 3 px wall, ${steps} steps`, value: crossed, bar: '0 drops across', pass: crossed === 0, made };
}

const round = (v, p = 2) => Math.round(v * 10 ** p) / 10 ** p;

// The water's surface between x0 and x1: the mean of the highest drop's centre in each column 2 diameters wide,
// leaving out columns that hold none and those within `skip(x)`
function surfaceTop(l, x0, x1, skip = () => false) {
    const w = l.D * 2, cols = Math.ceil((x1 - x0) / w), top = new Array(cols).fill(Infinity);
    for (let i = 0; i < l.n; i++) {
        const c = Math.floor((l.x[i] - x0) / w);
        if (c >= 0 && c < cols && l.y[i] < top[c]) top[c] = l.y[i];
    }
    let sum = 0, k = 0;
    top.forEach((t, c) => { if (t < Infinity && !skip(x0 + (c + 0.5) * w)) { sum += t; k++; } });
    return sum / k;
}

// The area a drop of water takes up at rest (bodies.js's DROP_AREA): a pool settled between walls 1,000 px apart,
// its depth from the floor to its top row of drops' centres plus half a drop's spacing (sqrt of the area)
export function calibrate({ count = 2500, steps = 1500 } = {}) {
    const l = liquid();
    const x0 = 300, x1 = 1300, W = x1 - x0;
    l.setShapeList(polys([...worldBoxes(), [x0 - 8, 900 - 200, 16, 400, 0], [x1 + 8, 900 - 200, 16, 400, 0]]));
    l.fill(x0, 0, x1, FLOOR, 0, l.D * 0.83, null, count);
    for (let i = 0; i < steps; i++) l.step();
    const top = surfaceTop(l, x0 + 40, x1 - 40), N = l.n, H = FLOOR - top;
    // N u² = W (H + u / 2), u = sqrt(area)
    const u = (W / 2 + Math.sqrt((W * W) / 4 + 4 * N * W * H)) / (2 * N);
    return { check: 'area of a drop at rest (px²)', value: round(u * u, 1), bar: 'bodies.js DROP_AREA', pass: true, top: round(top, 1) };
}

const boxCorners = (s, w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([px, py]) => [s.x + s.c * px - s.s * py, s.y + s.s * px + s.c * py]);

// The area of a convex polygon below the line y = level (y grows downward)
function areaBelow(pts, level) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], ina = a[1] >= level, inb = b[1] >= level;
        if (ina) out.push(a);
        if (ina !== inb) { const t = (level - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, level]); }
    }
    let area = 0;
    for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length]; area += a[0] * b[1] - b[0] * a[1]; }
    return Math.abs(area) / 2;
}

// Box2D's checks: bodies.js loads Box2D (in the browser)
async function bodiesModule() { return import('./bodies.js'); }

// Boxes on a pool, settled: each rests at the depth its weight predicts, within 10%. scene 'float' sets them down
// upright on the water, 'crate' drops them in from above. The prediction takes the water's density from
// calibrate() in the same settings: a drop's mass over the area it really takes up at rest.
export async function floating({ scene = 'float', settle = 1500, steps = 120 } = {}) {
    const { buildBodies } = await bodiesModule();
    const area = calibrate().value;
    const c = await buildBodies(scene);
    for (let i = 0; i < settle; i++) c.tick();
    const rows = [];
    // Archimedes: the area of each box below the water's surface line against the area of water its mass is
    const sums = c.bodies.map(() => ({ under: 0, turn: 0, y: 0 }));
    const u = Math.sqrt(area), density = c.liquid.dropMass / area;
    for (let k = 0; k < steps; k++) {
        c.tick();
        const surface = surfaceTop(c.liquid, 300, 1300, x => c.bodies.some((_, j) => Math.abs(x - c.state(j).x) < c.bodies[j].w)) - u / 2;
        c.bodies.forEach((b, i) => {
            const s = c.state(i);
            sums[i].under += areaBelow(boxCorners(s, b.w, b.h), surface);
            sums[i].turn += Math.atan2(s.s, s.c);
            sums[i].y += s.y;
        });
    }
    c.bodies.forEach((b, i) => {
        const under = sums[i].under / steps, predicted = b.mass / density, off = (under / predicted - 1) * 100;
        rows.push({ check: `${scene === 'float' ? 'set down' : 'dropped in'}: box ${b.w}x${b.h}, density ${round(b.mass / (b.w * b.h), 2)}: area under water off by`, value: round(off, 1), bar: 'within 10 %',
            pass: Math.abs(off) <= 10, depth: round(under / b.w, 1), predicted: round(predicted / b.w, 1), turned: round(sums[i].turn / steps, 3), y: round(sums[i].y / steps, 1) });
    });
    c.free();
    return rows;
}

// The piston going up and down in its cylinder for `steps`: no drop may get above it inside the cylinder
export async function piston({ steps = 10000 } = {}) {
    const { buildBodies } = await bodiesModule();
    const c = await buildBodies('piston');
    let crossed = 0, worst = 0;
    const l = c.liquid;
    for (let k = 0; k < steps; k++) {
        c.tick();
        const top = c.state(c.piston).y - 10;
        let above = 0;
        for (let i = 0; i < l.n; i++) if (l.x[i] > 700 && l.x[i] < 900 && l.y[i] < top && l.y[i] > 200) above++;
        crossed += above;
        worst = Math.max(worst, above);
    }
    c.free();
    return { check: `piston, ${steps} steps: drops above it`, value: crossed, bar: '0', pass: crossed === 0, most: worst, drops: l.n };
}

// A step with bodies against stage 0's: the 'all' scene's liquid step and coupling (not Box2D's own step) against
// stage 0's solver on a pool of as many drops, timed in turns. msSettings is the settings in use (QUALITY) on that
// pool without bodies, so msWithBodies - msSettings is what the bodies cost.
export async function couplingSpeed({ settle = 300, rounds = 4, chunk = 60 } = {}) {
    const { buildBodies } = await bodiesModule();
    const c = await buildBodies('all');
    for (let i = 0; i < settle; i++) c.tick();
    const pool = opts => {
        const l = new WasmLiquid({ radius: R, ...opts });
        l.setShapeList(polys([...worldBoxes(), [100 - 8, 900 - 225, 16, 450, 0], [1500 + 8, 900 - 225, 16, 450, 0]]));
        l.fill(100, 0, 1500, FLOOR, 0, l.D * 0.83, null, c.liquid.n);
        for (let i = 0; i < settle; i++) l.step();
        return l;
    };
    const plain = pool({}), used = pool(QUALITY);   // stage 0's settings, and the ones in use
    let b = 0, q = 0;
    const timed = l => { const t = performance.now(); for (let i = 0; i < chunk; i++) l.step(); return performance.now() - t; };
    c.timing.liquid = c.timing.coupling = c.timing.box2d = 0;
    for (let r = 0; r < rounds; r++) {
        for (let i = 0; i < chunk; i++) c.tick();
        b += timed(plain);
        q += timed(used);
    }
    const a = c.timing.liquid + c.timing.coupling;
    const steps = rounds * chunk, ratio = a / b;
    c.free();
    return { check: 'a step with bodies against stage 0\'s', value: round(ratio, 2), bar: '<= 1.5 times', pass: ratio <= 1.5,
        msWithBodies: round(a / steps, 3), msSettings: round(q / steps, 3), msStage0: round(b / steps, 3), msBox2D: round(c.timing.box2d / steps, 3),
        drops: plain.n, bodies: c.bodies.length };
}

// The checks that need no Box2D, and those that do
export const LIQUID_CHECKS = [() => squeeze(10000), () => squeeze(5000), () => squeeze(1500), () => damBreak(), () => tankWeight(), () => wallJet()];
export const BODY_CHECKS = [() => floating(), () => floating({ scene: 'crate' }), piston, couplingSpeed];

export async function report(checks = typeof window === 'undefined' ? LIQUID_CHECKS : [...LIQUID_CHECKS, ...BODY_CHECKS]) {
    await ready();
    const out = [];
    for (const c of checks) {
        const r = await c();
        out.push(...(Array.isArray(r) ? r : [r]));
    }
    return out;
}

export async function check(checks) {
    return (await report(checks)).filter(r => !r.pass);
}

export { WORLD };

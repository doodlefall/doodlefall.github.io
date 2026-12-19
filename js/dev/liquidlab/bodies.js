// The liquid lab's bodies (docs/particle-liquids.md, stage 1): real Box2D v3 bodies (vendor/box2d3-wasm, an
// instance of its own, not the game's world) coupled with the WebAssembly particle liquid. Each tick:
//   1. Box2D steps;
//   2. every body's pose and speeds go to the liquid (its cosine and sine as Box2D holds them);
//   3. the liquid steps against where the bodies ended up, its shapes moving with them through the step;
//   4. the impulses the drops gave each body go back to Box2D, which feels them on its next step.
// Units are the game's: px, and steps of 1/60 s, with Box2D told 40 px is a metre. Water's density is 1 (mass a
// px²), so a body of density 0.5 floats half under; a drop's mass is the area a drop takes up at rest.
// The page is /dev/liquidbodies.html; checks.js measures floating and the piston with it.
import { box } from './solver.js';
import { FLOOR, WORLD } from './scenes.js';
import { QUALITY, ready } from './lab.js';
import { WasmLiquid, BODY_IN } from './wasm.js';

export const RADIUS = 5.8;
export const GRAVITY = 0.1188;            // px a step², the game's
export const DROP_AREA = 61.2;            // px² a drop of water takes up at rest with the settings in use (checks.js: calibrate())
const PER_SECOND = 60;

let box2d = null;
export async function loadBox2D() {
    if (!box2d) {
        box2d = await (await import('../../../vendor/box2d3-wasm/entry-compat.mjs')).default();
        box2d.b2SetLengthUnitsPerMeter(40);
    }
    await ready();
    return box2d;
}

export class Coupled {
    // opts: the liquid's own (radius, iterations, QUALITY's settings...), and density of water (1)
    constructor(opts = {}) {
        if (!box2d) throw new Error('Call loadBox2D() first');
        const B = this.B = box2d;
        const wd = B.b2DefaultWorldDef();
        const g = new B.b2Vec2(0, GRAVITY * PER_SECOND * PER_SECOND);
        wd.gravity = g; g.delete();
        wd.enableSleep = false;
        this.world = B.b2CreateWorld(wd);
        wd.delete();
        this.water = opts.water ?? 1;
        this.liquid = new WasmLiquid({ radius: RADIUS, ...QUALITY, dropMass: DROP_AREA * this.water, ...opts });
        this.shapes = [];        // the liquid's shape list
        this.bodies = [];        // the liquid's bodies: { id, kinematic, w, h, r, kind }
        this.statics = [];       // { cx, cy, w, h, angle } for the picture
        this.scratch = B.b2Scratch_GetPointer();
        this.pages = -1;
        this.steps = 0;
        this.timing = { box2d: 0, coupling: 0, liquid: 0 };
        this.onTick = null;      // (coupled) => void, before Box2D steps: drives kinematic bodies
    }

    heap() {
        const B = this.B, pages = B.b2Heap_GetPageCount();
        if (pages !== this.pages) { this.pages = pages; B.b2Heap_RefreshViews(); this.f64 = new Float64Array(B.HEAPU8.buffer); }
        return this.f64;
    }

    makeBody(type, x, y, angle = 0) {
        const B = this.B, bd = B.b2DefaultBodyDef();
        bd.type = type;
        const p = new B.b2Vec2(x, y); bd.position = p; p.delete();
        const r = B.b2MakeRot(angle); bd.rotation = r; r.delete();
        bd.enableSleep = false;
        const id = B.b2CreateBody(this.world, bd);
        bd.delete();
        return id;
    }

    shapeDef(density, friction = 0.6) {
        const sd = this.B.b2DefaultShapeDef();
        sd.density = density;
        const m = sd.material; m.friction = friction; m.restitution = 0; sd.material = m;
        return sd;
    }

    // A fixed box: in Box2D and, as a shape fixed in the world, in the liquid
    staticBox(cx, cy, w, h, angle = 0) {
        const B = this.B, id = this.makeBody(B.b2BodyType.b2_staticBody, cx, cy, angle);
        const sd = this.shapeDef(1), poly = B.b2MakeBox(w / 2, h / 2);
        B.b2CreatePolygonShape(id, sd, poly);
        poly.delete(); sd.delete();
        this.shapes.push({ type: 'polygon', body: -1, points: box(cx, cy, w, h, angle) });
        this.statics.push({ cx, cy, w, h, angle });
        return id;
    }

    // A moving box (density relative to water's 1), or a kinematic one moved by setting its speed: its index
    box(cx, cy, w, h, { density = 0.5, angle = 0, kinematic = false, friction = 0.6, kind = 'box' } = {}) {
        const B = this.B;
        const id = this.makeBody(kinematic ? B.b2BodyType.b2_kinematicBody : B.b2BodyType.b2_dynamicBody, cx, cy, angle);
        const sd = this.shapeDef(density * this.water, friction), poly = B.b2MakeBox(w / 2, h / 2);
        B.b2CreatePolygonShape(id, sd, poly);
        poly.delete(); sd.delete();
        const index = this.bodies.length;
        this.bodies.push({ id, kinematic, w, h, kind });
        this.shapes.push({ type: 'polygon', body: index, points: box(0, 0, w, h, 0) });
        return index;
    }

    circle(cx, cy, r, { density = 0.5, friction = 0.6, kind = 'ball' } = {}) {
        const B = this.B, id = this.makeBody(B.b2BodyType.b2_dynamicBody, cx, cy, 0);
        const sd = this.shapeDef(density * this.water, friction), c = new B.b2Circle(), zero = new B.b2Vec2(0, 0);
        c.center = zero; c.radius = r;
        B.b2CreateCircleShape(id, sd, c);
        c.delete(); zero.delete(); sd.delete();
        const index = this.bodies.length;
        this.bodies.push({ id, kinematic: false, r, kind });
        this.shapes.push({ type: 'circle', body: index, x: 0, y: 0, r });
        return index;
    }

    // Joints between bodies a and b (indices; -1 for a fixed anchor in the world at the point)
    frame(x, y) {
        const B = this.B, t = new B.b2Transform(), p = new B.b2Vec2(x, y), q = B.b2MakeRot(0);
        t.p = p; t.q = q; p.delete(); q.delete();
        return t;
    }

    local(index, x, y) {
        if (index < 0) return { x, y };
        const s = this.state(index);
        const dx = x - s.x, dy = y - s.y;
        return { x: s.c * dx + s.s * dy, y: -s.s * dx + s.c * dy };
    }

    bodyId(index) {
        if (index >= 0) return this.bodies[index].id;
        if (!this.anchor) this.anchor = this.makeBody(this.B.b2BodyType.b2_staticBody, 0, 0, 0);
        return this.anchor;
    }

    // A hinge at world point (x, y)
    pin(a, b, x, y) {
        const B = this.B, def = B.b2DefaultRevoluteJointDef(), base = def.base;
        base.bodyIdA = this.bodyId(a); base.bodyIdB = this.bodyId(b);
        const la = this.local(a, x, y), lb = this.local(b, x, y);
        const fa = this.frame(la.x, la.y), fb = this.frame(lb.x, lb.y);
        base.localFrameA = fa; base.localFrameB = fb; fa.delete(); fb.delete();
        B.b2CreateRevoluteJoint(this.world, def);
        def.delete();
    }

    // A spring between the centres of a and b (hertz, damping ratio), at its present length
    spring(a, b, hertz = 4, dampingRatio = 0.5) {
        const B = this.B, def = B.b2DefaultDistanceJointDef(), base = def.base;
        base.bodyIdA = this.bodyId(a); base.bodyIdB = this.bodyId(b);
        const fa = this.frame(0, 0), fb = this.frame(0, 0);
        base.localFrameA = fa; base.localFrameB = fb; fa.delete(); fb.delete();
        const sa = this.state(a), sb = this.state(b);
        def.length = Math.hypot(sb.x - sa.x, sb.y - sa.y);
        def.enableSpring = true; def.hertz = hertz; def.dampingRatio = dampingRatio;
        B.b2CreateDistanceJoint(this.world, def);
        def.delete();
    }

    // Lets the water settle among the fixed boxes, before any body goes in (a block of drops starts more crowded
    // than water at rest, and spreads)
    settle(steps = 600) {
        this.liquid.setShapeList(this.shapes);
        this.liquid.setBodies(0);
        this.liquid.w.lq_place_shapes();
        for (let i = 0; i < steps; i++) this.liquid.step();
    }

    // The water's surface between x0 and x1: the mean of the highest drop's centre in each column 20 px wide
    waterTop(x0, x1) {
        const l = this.liquid, cols = Math.ceil((x1 - x0) / 20), top = new Array(cols).fill(Infinity);
        for (let i = 0; i < l.n; i++) {
            const c = Math.floor((l.x[i] - x0) / 20);
            if (c >= 0 && c < cols && l.y[i] < top[c]) top[c] = l.y[i];
        }
        const t = top.filter(v => v < Infinity);
        return t.reduce((a, v) => a + v, 0) / t.length;
    }

    // Once every body and box is in: the liquid takes the shapes
    finishShapes() {
        this.liquid.setShapeList(this.shapes);
        this.passBodies();
        this.liquid.w.lq_place_shapes();
    }

    // Rows of drops of water from the bottom up, at the spacing they rest at
    fill(x0, y0, x1, y1, count, kind = 0) {
        return this.liquid.fill(x0, y0, x1, y1, kind, Math.sqrt(DROP_AREA), null, count);
    }

    // A body's pose and speeds as Box2D has them now (px, px a step, radians a step)
    state(index) {
        const B = this.B, f64 = this.heap(), k = this.scratch >> 3;
        B.b2Body_GetStateInto(this.bodies[index].id, this.scratch);
        const h = this.heap();   // (a call may grow the heap)
        return { x: h[k], y: h[k + 1], c: h[k + 2], s: h[k + 3], vx: h[k + 4] / PER_SECOND, vy: h[k + 5] / PER_SECOND, w: h[k + 6] / PER_SECOND, f64 };
    }

    passBodies() {
        const B = this.B, input = this.liquid.bodyInput();
        for (let i = 0; i < this.bodies.length; i++) {
            const b = this.bodies[i], s = this.state(i), o = i * BODY_IN;
            // The bodies here have their centre of mass at their origin (boxes and circles about their centre)
            input[o] = s.x; input[o + 1] = s.y; input[o + 2] = s.c; input[o + 3] = s.s;
            input[o + 4] = s.vx; input[o + 5] = s.vy; input[o + 6] = s.w; input[o + 7] = s.x; input[o + 8] = s.y;
            if (b.invMass === undefined) {
                const m = b.kinematic ? 0 : B.b2Body_GetMass(b.id), I = b.kinematic ? 0 : B.b2Body_GetRotationalInertia(b.id);
                b.invMass = m > 0 ? 1 / m : 0; b.invI = I > 0 ? 1 / I : 0; b.mass = m;
            }
            input[o + 9] = b.invMass; input[o + 10] = b.invI;
        }
        this.liquid.setBodies(this.bodies.length);
    }

    tick() {
        const B = this.B;
        if (this.onTick) this.onTick(this);
        let t = performance.now();
        B.b2World_Step(this.world, 1 / PER_SECOND, 4);
        let t2 = performance.now();
        this.timing.box2d += t2 - t;
        this.passBodies();
        t = performance.now();
        this.timing.coupling += t - t2;
        this.liquid.step();
        t2 = performance.now();
        this.timing.liquid += t2 - t;
        const imp = this.liquid.impulses();
        for (let i = 0; i < this.bodies.length; i++) {
            const b = this.bodies[i];
            if (b.kinematic) continue;
            const jx = imp[i * 3], jy = imp[i * 3 + 1], ja = imp[i * 3 + 2];
            if (jx !== 0 || jy !== 0) B.b2Body_ApplyLinearImpulseToCenterXY(b.id, jx * PER_SECOND, jy * PER_SECOND, true);
            if (ja !== 0) B.b2Body_ApplyAngularImpulse(b.id, ja * PER_SECOND, true);
        }
        this.timing.coupling += performance.now() - t2;
        this.steps++;
    }

    // Sets a kinematic body's speed (px a step)
    drive(index, vx, vy, w = 0) {
        const id = this.bodies[index].id;
        this.B.b2Body_SetLinearVelocityXY(id, vx * PER_SECOND, vy * PER_SECOND);
        this.B.b2Body_SetAngularVelocity(id, w * PER_SECOND);
    }

    free() { this.B.b2DestroyWorld(this.world); }
}

// ---- Scenes for the page and the checks -------------------------------------------------------------------------

// The world's floor and walls, and a tank between x0 and x1 with walls `height` tall
function tank(c, x0, x1, height) {
    c.staticBox(WORLD.w / 2, FLOOR + 40, WORLD.w + 200, 80);
    c.staticBox(-40, WORLD.h / 2 - 200, 80, WORLD.h + 800);
    c.staticBox(WORLD.w + 40, WORLD.h / 2 - 200, 80, WORLD.h + 800);
    c.staticBox(x0 - 8, FLOOR - height / 2, 16, height);
    c.staticBox(x1 + 8, FLOOR - height / 2, 16, height);
}

function rope(c, x, y, links, size = 14) {
    let prev = -1;
    for (let k = 0; k < links; k++) {
        const i = c.box(x, y + size * (k + 0.5), 6, size, { density: 1.5, kind: 'rope' });
        c.pin(prev, i, x, y + size * k);
        prev = i;
    }
}

function jelly(c, x, y, n = 5, gap = 18, density = 0.8) {
    const ids = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ids.push(c.circle(x + i * gap, y + j * gap, gap * 0.45, { density, kind: 'jelly' }));
    const at = (i, j) => ids[j * n + i];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        if (i + 1 < n) c.spring(at(i, j), at(i + 1, j), 6, 0.4);
        if (j + 1 < n) c.spring(at(i, j), at(i, j + 1), 6, 0.4);
        if (i + 1 < n && j + 1 < n) { c.spring(at(i, j), at(i + 1, j + 1), 6, 0.4); c.spring(at(i + 1, j), at(i, j + 1), 6, 0.4); }
    }
}

export const BODY_SCENES = {
    // A crate of half water's density dropped into a pool, beside one a quarter as dense
    crate: c => {
        tank(c, 300, 1300, 400);
        c.fill(300, 0, 1300, FLOOR, 2500);
        c.settle();
        c.box(600, 350, 200, 120, { density: 0.5 });
        c.box(1000, 380, 120, 80, { density: 0.25 });
    },
    // For checks.js's floating(): the same boxes set down upright just above the settled water
    float: c => {
        tank(c, 300, 1300, 400);
        c.fill(300, 0, 1300, FLOOR, 2500);
        c.settle();
        const top = c.waterTop(340, 1260) - 4;
        c.box(600, top - 60, 200, 120, { density: 0.5 });
        c.box(1050, top - 40, 120, 80, { density: 0.25 });
    },
    // A long plank let fall tilted
    plank: c => {
        tank(c, 300, 1300, 400);
        c.fill(300, 0, 1300, FLOOR, 2500);
        c.settle();
        c.box(800, 400, 500, 24, { density: 0.6, angle: 0.25 });
    },
    // A heavy ball and a light one dropped in from high up
    ball: c => {
        tank(c, 300, 1300, 400);
        c.fill(300, 0, 1300, FLOOR, 2500);
        c.settle();
        c.circle(600, 150, 45, { density: 2 });
        c.circle(1000, 250, 45, { density: 0.3 });
    },
    // A piston going up and down in a cylinder open at the bottom, standing in a tank
    piston: c => {
        tank(c, 300, 1300, 500);
        c.staticBox(700 - 8, 500, 16, 600);     // the cylinder's walls, from y 200 to 800
        c.staticBox(900 + 8, 500, 16, 600);
        c.fill(300, 0, 1300, FLOOR, 3000);
        c.settle();
        const p = c.box(800, 450, 214, 20, { kinematic: true, kind: 'piston' });
        c.piston = p;
        // From y 450 down to 780 and back, a sine of 150 steps: at most about 7 px a step
        c.onTick = cc => {
            const t = cc.steps + 1, y = 615 - 165 * Math.cos((2 * Math.PI * t) / 150), now = cc.state(p).y;
            cc.drive(p, 0, y - now);
        };
    },
    // A rope of hinged links hanging into the pool from a fixed point
    rope: c => {
        tank(c, 300, 1300, 400);
        c.fill(300, 0, 1300, FLOOR, 2500);
        c.settle();
        rope(c, 500, 300, 30);
    },
    // A jelly: circles held together by springs
    jelly: c => {
        tank(c, 300, 1300, 400);
        c.fill(300, 0, 1300, FLOOR, 2500);
        c.settle();
        jelly(c, 700, 300, 5, 20, 0.8);
    },
    // Everything at once
    all: c => {
        tank(c, 100, 1500, 450);
        c.fill(100, 0, 1500, FLOOR, 4500);
        c.settle();
        c.box(300, 350, 160, 100, { density: 0.5 });
        c.box(800, 300, 400, 20, { density: 0.6, angle: 0.2 });
        c.circle(1200, 150, 40, { density: 2 });
        c.circle(1350, 250, 35, { density: 0.3 });
        rope(c, 550, 250, 25);
        jelly(c, 950, 280, 4, 20, 0.8);
    }
};

export async function buildBodies(name, opts = {}) {
    await loadBox2D();
    const make = BODY_SCENES[name];
    if (!make) throw new Error(`No such scene: ${name}. There are: ${Object.keys(BODY_SCENES).join(', ')}`);
    const c = new Coupled(opts);
    make(c);
    c.finishShapes();
    return c;
}

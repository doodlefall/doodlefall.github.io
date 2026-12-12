// Side-by-side stress test: Matter.js (what the app runs on), Rapier and Box2D v3, same scenes, same units.
// Open dev/engines.html over localhost. From the console: await lab.measure() (all scenes) or
// await lab.measure(['pile']); lab.show('heavy', 300) steps a scene without frames and draws it.
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier2d-compat@0.21.0/dist/rapier.mjs';
import Box2DFactory from 'https://cdn.jsdelivr.net/npm/box2d3-wasm@7.0.1/build/dist/es/entry-compat.mjs';

const G = 10;              // m/s²
const HZ = 60, DT = 1 / HZ;
const FRICTION = 0.6;
const PX = 40;             // Matter works in pixels: 1 m = 40 px, close to the app's own scale

// Solver settings, all at the engines' defaults; lab.config changes them for the next reset or measure.
// contactHertz is how stiff Box2D's and Rapier's soft contacts are: under a heavy load they settle at a depth
// that falls with its square. Box2D caps it at a quarter of the substep rate (60 Hz with 4 substeps).
const config = { box2dSubsteps: 4, rapierIterations: 4, contactHertz: 30, rapierAxleMass: 0.05 };

function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ---------------------------------------------------------------- scenes (metres, y up)

const ground = (w = 80) => ({ shape: 'box', x: 0, y: -0.5, w, h: 1, static: true });
const dynamicIdx = specs => specs.map((s, i) => (s.static ? -1 : i)).filter(i => i >= 0);
const speedAt = (st, i) => Math.hypot(st[i * 5 + 3], st[i * 5 + 4]);
const meanSpeed = (specs, st) => {
    const d = dynamicIdx(specs);
    return d.reduce((sum, i) => sum + speedAt(st, i), 0) / d.length;
};

// ---- joints
// A scene's specs array may carry specs.joints:
//   { type: 'pin', a, b, x, y }   a hinge between bodies a and b at world point (x, y)
//   { type: 'wheel', a, b, x, y, hz, zeta, travel, speed, torque }   b is a wheel on body a: sprung along a's
//     local y axis (hz, damping ratio zeta, ±travel m), driven at speed rad/s (negative rolls right) by a motor
//     of at most torque N·m
// Bodies with the same `group` never collide with each other.

// A world point in a body's own frame, from its spec (the pose it is built in)
function toLocal(spec, x, y) {
    const c = Math.cos(spec.a ?? 0), s = Math.sin(spec.a ?? 0), dx = x - spec.x, dy = y - spec.y;
    return [c * dx + s * dy, -s * dx + c * dy];
}
function toWorld(st, i, l) {
    const k = i * 5, c = Math.cos(st[k + 2]), s = Math.sin(st[k + 2]);
    return [st[k] + c * l[0] - s * l[1], st[k + 1] + s * l[0] + c * l[1]];
}
const specMass = s => (s.shape === 'box' ? s.w * s.h : Math.PI * s.r * s.r) * (s.density ?? 1);
// Each joint's anchor in both bodies' frames
const jointLocals = specs => (specs.joints ?? []).map(j => ({ la: toLocal(specs[j.a], j.x, j.y), lb: toLocal(specs[j.b], j.x, j.y) }));
// How far apart a pin's two anchors are (0 for a perfect joint)
function pinGap(st, j, l) {
    const p = toWorld(st, j.a, l.la), q = toWorld(st, j.b, l.lb);
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
}
// How far a wheel has slid off its axle sideways, along the car (0 for a perfect wheel joint)
function wheelSlip(st, j, l) {
    const p = toWorld(st, j.a, l.la), q = toWorld(st, j.b, l.lb), a = st[j.a * 5 + 2];
    return Math.abs((q[0] - p[0]) * Math.cos(a) + (q[1] - p[1]) * Math.sin(a));
}
function maxPinGap(specs, st, locals) {
    let worst = 0;
    specs.joints.forEach((j, n) => { if (j.type === 'pin') worst = Math.max(worst, pinGap(st, j, locals[n])); });
    return worst;
}

// A rope bridge: planks pinned end to end between two posts, with a heavy crate dropped on the middle
function bridge() {
    const plank = { w: 0.5, h: 0.15 }, n = 32, post = 7.5, y = 6;
    const plankMass = plank.w * plank.h, ratio = 100;
    return {
        name: `Rope bridge with a heavy crate (${ratio} : 1)`,
        about: `32 planks (16 m) pinned end to end, hanging slack between two posts 15 m apart; a crate ${ratio}× a plank's mass lands in the middle. A good joint solver keeps every pin together: the red marks show pins pulled apart.`,
        steps: 600, sample: 5,
        view: { x: 0, y: 3.5, w: 20 },
        build() {
            // The pins lie on a circular arc through both posts, one plank length apart: find the angle each plank
            // turns through (theta) so that n of them span the gap
            const ratioOf = t => Math.sin(n * t / 2) / Math.sin(t / 2);
            let lo = 1e-6, hi = 2 * Math.PI / n;
            for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (ratioOf(mid) > 2 * post / plank.w) lo = mid; else hi = mid; }
            const theta = (lo + hi) / 2, R = plank.w / (2 * Math.sin(theta / 2)), cy = y + R * Math.cos(n * theta / 2);
            const pin = i => { const al = -n * theta / 2 + i * theta; return [R * Math.sin(al), cy - R * Math.cos(al)]; };
            const s = [ground(),
                { shape: 'box', x: -post - 0.25, y, w: 0.5, h: 0.5, static: true },
                { shape: 'box', x: post + 0.25, y, w: 0.5, h: 0.5, static: true }];
            s.joints = [];
            for (let i = 0; i < n; i++) {
                const p = pin(i), q = pin(i + 1);
                s.push({ shape: 'box', x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, w: plank.w, h: plank.h, a: Math.atan2(q[1] - p[1], q[0] - p[0]), group: 1, tag: i === n / 2 ? 'mid' : 'link' });
                s.joints.push({ type: 'pin', a: i === 0 ? 1 : s.length - 2, b: s.length - 1, x: p[0], y: p[1] });
            }
            const last = pin(n);
            s.joints.push({ type: 'pin', a: s.length - 1, b: 2, x: last[0], y: last[1] });
            s.push({ shape: 'box', x: 0, y: pin(n / 2)[1] + 1.5, w: 1, h: 1, density: ratio * plankMass, tag: 'load' });
            return s;
        },
        start: specs => ({ locals: jointLocals(specs), worst: 0 }),
        sampleFn(acc, specs, st) { acc.worst = Math.max(acc.worst, maxPinGap(specs, st, acc.locals)); },
        judge(specs, s0, s1, acc) {
            const mid = specs.findIndex(s => s.tag === 'mid');
            const sag = s0[mid * 5 + 1] - s1[mid * 5 + 1];
            const end = maxPinGap(specs, s1, acc.locals);
            const load = specs.findIndex(s => s.tag === 'load');
            const held = s1[load * 5 + 1] > 1;
            return [
                { label: 'worst pin gap', value: (acc.worst * 100).toFixed(1) + ' cm', good: acc.worst < 0.02 },
                { label: 'pin gap at end', value: (end * 100).toFixed(1) + ' cm', good: end < 0.01 },
                { label: 'extra sag under the crate', value: (sag * 100).toFixed(0) + ' cm', good: held },
                { label: 'crate still on the bridge', value: held ? 'yes' : 'no', good: held },
            ];
        },
    };
}

// A chain hanging from a pin, released sideways with a heavy ball on its end
function chain() {
    const n = 40, len = 0.25, top = 12, ratio = 100;
    const linkMass = len * 0.08, ballR = 0.4;
    return {
        name: `Swinging chain with a heavy ball (${ratio} : 1)`,
        about: `40 light links released level from a pin, with a ball ${ratio}× a link's mass on the end. Iterative solvers let long chains with a heavy end stretch like rubber; the red marks show pins pulled apart.`,
        steps: 600, sample: 2,
        view: { x: 0, y: 6, w: 26 },
        build() {
            const s = [ground(), { shape: 'box', x: 0, y: top, w: 0.3, h: 0.3, static: true }];
            s.joints = [];
            for (let i = 0; i < n; i++) {
                s.push({ shape: 'box', x: len * (i + 0.5), y: top, w: len, h: 0.08, group: 3 });
                s.joints.push({ type: 'pin', a: i === 0 ? 1 : s.length - 2, b: s.length - 1, x: len * i, y: top });
            }
            s.push({ shape: 'circle', x: len * n + ballR, y: top, r: ballR, density: ratio * linkMass / (Math.PI * ballR * ballR), group: 3, tag: 'load' });
            s.joints.push({ type: 'pin', a: s.length - 2, b: s.length - 1, x: len * n, y: top });
            return s;
        },
        start: specs => ({ locals: jointLocals(specs), worst: 0, longest: 0 }),
        sampleFn(acc, specs, st) {
            acc.worst = Math.max(acc.worst, maxPinGap(specs, st, acc.locals));
            const b = specs.length - 1;
            acc.longest = Math.max(acc.longest, Math.hypot(st[b * 5], st[b * 5 + 1] - top));
        },
        judge(specs, s0, s1, acc) {
            const nominal = len * n + ballR;
            const stretch = acc.longest / nominal - 1;
            return [
                { label: 'worst pin gap', value: (acc.worst * 100).toFixed(1) + ' cm', good: acc.worst < 0.02 },
                { label: 'chain stretched by', value: (stretch * 100).toFixed(1) + ' %', good: stretch < 0.01 },
            ];
        },
    };
}

// A car with sprung, motor-driven wheels over hills and rocks
function car() {
    const hill = x => (x < 6 ? 0 : 1.1 * Math.sin(0.28 * (x - 6)) + 0.45 * Math.sin(0.9 * (x - 6) + 1) * Math.min(1, (x - 6) / 10));
    const wheelR = 0.4, axleX = 0.85, axleY = -0.5;
    return {
        name: 'Car over hills and rocks',
        about: 'A 2.4 m car on two sprung wheels driven by motors (Box2D: wheel joint; Rapier: a sliding axle plus a hinge, as it has no wheel joint; Matter: the app\'s springy pin, with the wheel spin set every step as the app does). It drives 10 s at up to 6 m/s over hills and rocks; the camera follows each car. Faster (speed -20 in car()) is more of a coin toss: whether a car flips then depends on how one jump lands, in every engine.',
        steps: 600, sample: 2,
        view: { x: 0, y: 2.5, w: 22, follow: 'chassis' },
        build() {
            const s = [];
            for (let x = -10; x < 140; x += 1) {
                const y0 = hill(x), y1 = hill(x + 1), ang = Math.atan2(y1 - y0, 1), len = Math.hypot(1, y1 - y0);
                s.push({ shape: 'box', x: x + 0.5 + Math.sin(ang) * 0.15, y: (y0 + y1) / 2 - Math.cos(ang) * 0.15, w: len + 0.02, h: 0.3, a: ang, static: true });
            }
            for (const x of [22, 41, 63, 88]) s.push({ shape: 'box', x, y: hill(x) + 0.1, w: 0.5, h: 0.3, a: Math.atan2(hill(x + 0.5) - hill(x - 0.5), 1), static: true });
            const cy = hill(0) + wheelR - axleY + 0.05;
            const chassis = s.push({ shape: 'box', x: 0, y: cy, w: 2.4, h: 0.5, density: 2, group: 2, tag: 'chassis' }) - 1;
            s.joints = [];
            for (const dx of [-axleX, axleX]) {
                const w = s.push({ shape: 'circle', x: dx, y: cy + axleY, r: wheelR, density: 1, friction: 1, group: 2, tag: 'wheel' }) - 1;
                s.joints.push({ type: 'wheel', a: chassis, b: w, x: dx, y: cy + axleY, hz: 4, zeta: 0.7, travel: 0.25, speed: -15, torque: 15 });
            }
            return s;
        },
        start: specs => ({ locals: jointLocals(specs), flipped: false, slip: 0 }),
        sampleFn(acc, specs, st) {
            const c = specs.findIndex(s => s.tag === 'chassis');
            if (Math.abs(st[c * 5 + 2]) > 1.75) acc.flipped = true;
            specs.joints.forEach((j, n) => { acc.slip = Math.max(acc.slip, wheelSlip(st, j, acc.locals[n])); });
        },
        judge(specs, s0, s1, acc) {
            const c = specs.findIndex(s => s.tag === 'chassis');
            const dist = s1[c * 5] - s0[c * 5];
            return [
                { label: 'distance driven', value: dist.toFixed(1) + ' m', good: dist > 40 },
                { label: 'flipped over', value: acc.flipped ? 'yes' : 'no', good: !acc.flipped },
                { label: 'worst wheel wobble on its axle', value: (acc.slip * 100).toFixed(1) + ' cm', good: acc.slip < 0.02 },
            ];
        },
    };
}

// A slab resting on two columns of six 0.25 kg boxes; ratio is the slab's mass over one box's
function heavyOnLight(ratio) {
    const slabArea = 6.5, boxMass = 0.25;
    return {
        name: `Heavy on light (${ratio} : 1)`,
        about: `A ${(ratio * boxMass).toFixed(0)} kg slab resting on two columns of six 0.25 kg boxes. Weak solvers let the slab sink into the boxes, crush the columns or squeeze them out.`,
        steps: 600,
        view: { x: 0, y: 3, w: 12 },
        build() {
            const s = [ground()];
            for (const cx of [-2.5, 2.5]) {
                for (let i = 0; i < 6; i++) s.push({ shape: 'box', x: cx, y: 0.25 + i * 0.5, w: 0.5, h: 0.5, tag: 'light' });
            }
            s.push({ shape: 'box', x: 0, y: 3.5, w: slabArea, h: 1, density: ratio * boxMass / slabArea, tag: 'slab' });
            return s;
        },
        judge(specs, s0, s1) {
            const slab = specs.findIndex(s => s.tag === 'slab');
            const sink = s0[slab * 5 + 1] - s1[slab * 5 + 1];
            const tilt = Math.abs(s1[slab * 5 + 2]) * 180 / Math.PI;
            const squeezed = specs.filter((s, i) => s.tag === 'light' && Math.abs(s1[i * 5] - s0[i * 5]) > 0.1).length;
            return [
                { label: 'slab sank', value: (sink * 100).toFixed(1) + ' cm', good: sink < 0.03 },
                { label: 'slab tilt', value: tilt.toFixed(1) + '°', good: tilt < 1 },
                { label: 'boxes pushed out', value: squeezed, good: squeezed === 0 },
            ];
        },
    };
}

const SCENES = {
    pyramid: {
        name: 'Pyramid, 20 rows (210 boxes)',
        about: 'A 20-row pyramid of 1 m boxes left alone for 10 s. A good solver keeps it standing perfectly still: the top box should not move.',
        steps: 600,
        view: { x: 0, y: 10, w: 28 },
        build() {
            const s = [ground()];
            const rows = 20;
            for (let r = 0; r < rows; r++) {
                const n = rows - r;
                for (let i = 0; i < n; i++) {
                    s.push({ shape: 'box', x: (i - (n - 1) / 2), y: 0.5 + r, w: 1, h: 1, tag: r === rows - 1 ? 'top' : '' });
                }
            }
            return s;
        },
        judge(specs, s0, s1) {
            const top = specs.findIndex(s => s.tag === 'top');
            const drift = Math.hypot(s1[top * 5] - s0[top * 5], s1[top * 5 + 1] - s0[top * 5 + 1]);
            const moved = dynamicIdx(specs).filter(i => Math.hypot(s1[i * 5] - s0[i * 5], s1[i * 5 + 1] - s0[i * 5 + 1]) > 0.25).length;
            const rest = meanSpeed(specs, s1);
            return [
                { label: 'top box drift', value: drift.toFixed(3) + ' m', good: drift < 0.05 },
                { label: 'boxes moved >25 cm', value: moved, good: moved === 0 },
                { label: 'mean speed at end', value: rest.toFixed(3) + ' m/s', good: rest < 0.02 },
            ];
        },
    },

    heavy100: heavyOnLight(100),
    heavy: heavyOnLight(2600),

    bullets: {
        name: 'Bullets vs a 10 cm wall',
        about: '30 small balls fired at a static wall 10 cm thick, from 20 m/s (bottom) to 194 m/s (top). Without continuous collision fast balls pass straight through. Rapier and Box2D get their bullet / CCD flag on the balls; Matter has none.',
        steps: 120,
        view: { x: 18, y: 6, w: 20 },
        build() {
            const s = [ground(120), { shape: 'box', x: 20, y: 6, w: 0.1, h: 12, static: true, tag: 'wall' }];
            for (let i = 0; i < 30; i++) {
                s.push({ shape: 'circle', x: 10, y: 1.5 + i * 0.33, r: 0.1, vx: 20 + i * 6, vy: 0, bullet: true, tag: 'ball' });
            }
            return s;
        },
        judge(specs, s0, s1) {
            const through = specs.map((s, i) => (s.tag === 'ball' && s1[i * 5] > 20.15 ? s.vx : 0)).filter(v => v > 0);
            return [
                { label: 'balls through the wall', value: `${through.length} / 30`, good: through.length === 0 },
                { label: 'slowest one through', value: through.length ? Math.min(...through) + ' m/s' : '–', good: !through.length },
            ];
        },
    },

    pile: {
        name: 'Big pile (1200 boxes and balls)',
        about: '1200 boxes and balls dropped into a 20 m wide bin and left to settle for 10 s. This is the speed test; a settled pile should also be still.',
        steps: 600,
        view: { x: 0, y: 14, w: 38 },
        build() {
            const rnd = seeded(7);
            const s = [ground(40),
                { shape: 'box', x: -10.25, y: 15, w: 0.5, h: 30, static: true },
                { shape: 'box', x: 10.25, y: 15, w: 0.5, h: 30, static: true }];
            for (let row = 0; row < 40; row++) {
                for (let col = 0; col < 30; col++) {
                    const x = -9.3 + col * 0.64 + (rnd() - 0.5) * 0.05, y = 1 + row * 0.64;
                    s.push((row + col) % 2
                        ? { shape: 'circle', x, y, r: 0.25 }
                        : { shape: 'box', x, y, w: 0.5, h: 0.5, a: rnd() * Math.PI });
                }
            }
            return s;
        },
        judge(specs, s0, s1) {
            const escaped = dynamicIdx(specs).filter(i => Math.abs(s1[i * 5]) > 10 || s1[i * 5 + 1] < 0).length;
            const rest = meanSpeed(specs, s1);
            return [
                { label: 'mean speed at end', value: rest.toFixed(3) + ' m/s', good: rest < 0.05 },
                { label: 'escaped the bin', value: escaped, good: escaped === 0 },
            ];
        },
    },

    bridge: bridge(),
    chain: chain(),
    car: car(),
};

// ---------------------------------------------------------------- engines
// Each one builds the specs and offers step(), read(out) filling [x, y, angle, vx, vy] per body, free().

function makeMatter(specs) {
    const { Engine, Bodies, Body, Composite } = Matter;
    // The app's settings: 10 position / 8 velocity passes, no sleeping (js/core/engine.js). Stock Matter 0.19,
    // without the app's patches in js/core/matter-patches.js.
    const engine = Engine.create({ positionIterations: 10, velocityIterations: 8, constraintIterations: 4, enableSleeping: false });
    engine.gravity.scale = 0.00045;
    engine.gravity.y = (G * PX / 1e6) / engine.gravity.scale;
    const bodies = specs.map(s => {
        const o = {
            isStatic: !!s.static, friction: s.friction ?? FRICTION, frictionAir: 0, restitution: 0,
            density: 0.001 * (s.density ?? 1), angle: -(s.a ?? 0),
        };
        if (s.group) o.collisionFilter = { group: -s.group };
        const b = s.shape === 'box'
            ? Bodies.rectangle(s.x * PX, -s.y * PX, s.w * PX, s.h * PX, o)
            : Bodies.circle(s.x * PX, -s.y * PX, s.r * PX, o);
        if (s.vx || s.vy) Body.setVelocity(b, { x: (s.vx ?? 0) * PX / HZ, y: -(s.vy ?? 0) * PX / HZ });
        return b;
    });
    Composite.add(engine.world, bodies);
    // Matter has only one joint: a constraint between two points. Pins use the app's settings (js/tools/joints.js),
    // wheels its "Springy" axle (js/tools/car.js); it has no motors, so like the app this sets each wheel's spin
    // every step.
    const offset = (s, x, y) => ({ x: (x - s.x) * PX, y: -(y - s.y) * PX });
    const motors = [];
    for (const j of specs.joints ?? []) {
        const wheel = j.type === 'wheel';
        Composite.add(engine.world, Matter.Constraint.create({
            bodyA: bodies[j.a], pointA: offset(specs[j.a], j.x, j.y),
            bodyB: bodies[j.b], pointB: offset(specs[j.b], j.x, j.y),
            length: 0, stiffness: wheel ? 0.016 : 0.95, damping: wheel ? 0.08 : 0.05,
        }));
        if (wheel) motors.push({ base: bodies[j.a], wheel: bodies[j.b], spin: -j.speed / HZ });
    }
    return {
        step() {
            for (const m of motors) Body.setAngularVelocity(m.wheel, m.base.angularVelocity + m.spin);
            Engine.update(engine, 1000 / HZ);
        },
        read(out) {
            for (let i = 0; i < bodies.length; i++) {
                const b = bodies[i], k = i * 5;
                out[k] = b.position.x / PX; out[k + 1] = -b.position.y / PX; out[k + 2] = -b.angle;
                out[k + 3] = b.velocity.x * HZ / PX; out[k + 4] = -b.velocity.y * HZ / PX;
            }
        },
        free() { Composite.clear(engine.world, false); Engine.clear(engine); },
    };
}

function makeRapier(specs) {
    const world = new RAPIER.World({ x: 0, y: -G });
    world.timestep = DT;
    world.numSolverIterations = config.rapierIterations;
    world.integrationParameters.contact_natural_frequency = config.contactHertz;
    const bodies = specs.map(s => {
        const d = (s.static ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic().setCanSleep(false))
            .setTranslation(s.x, s.y).setRotation(s.a ?? 0);
        if (s.vx || s.vy) d.setLinvel(s.vx ?? 0, s.vy ?? 0);
        if (s.bullet) d.setCcdEnabled(true);
        const body = world.createRigidBody(d);
        const c = (s.shape === 'box' ? RAPIER.ColliderDesc.cuboid(s.w / 2, s.h / 2) : RAPIER.ColliderDesc.ball(s.r))
            .setDensity(s.density ?? 1).setFriction(s.friction ?? FRICTION).setRestitution(0);
        // Collision groups: 16 membership bits over 16 filter bits; a group's bodies leave their own bit out
        if (s.group) c.setCollisionGroups(((1 << s.group) << 16) | (0xffff & ~(1 << s.group)));
        world.createCollider(c, body);
        return body;
    });
    for (const j of specs.joints ?? []) {
        const la = toLocal(specs[j.a], j.x, j.y), lb = toLocal(specs[j.b], j.x, j.y);
        const v = l => ({ x: l[0], y: l[1] });
        if (j.type === 'pin') {
            world.createImpulseJoint(RAPIER.JointData.revolute(v(la), v(lb)), bodies[j.a], bodies[j.b], true).setContactsEnabled(false);
            continue;
        }
        // Rapier has no wheel joint: a light axle slides on the body along its y axis, held by a spring (a position
        // motor), and the wheel turns on the axle, driven by a velocity motor
        const axle = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setTranslation(j.x, j.y)
            .setRotation(specs[j.a].a ?? 0).setAdditionalMassProperties(config.rapierAxleMass, { x: 0, y: 0 }, config.rapierAxleMass * 0.02));
        // Motors in plain forces: Rapier's default scales them by the mass they move, here the light axle. The
        // spring gets Box2D's meaning of hz: the frequency of the body and the wheel bouncing against each other.
        const w = 2 * Math.PI * j.hz, ma = specMass(specs[j.a]), mb = specMass(specs[j.b]), m = ma * mb / (ma + mb);
        const slide = world.createImpulseJoint(RAPIER.JointData.prismatic(v(la), { x: 0, y: 0 }, { x: 0, y: 1 }), bodies[j.a], axle, true);
        slide.setLimits(-j.travel, j.travel);
        slide.configureMotorModel(RAPIER.MotorModel.ForceBased);
        slide.configureMotorPosition(0, m * w * w, 2 * j.zeta * m * w);
        slide.setContactsEnabled(false);
        const hinge = world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0 }, v(lb)), axle, bodies[j.b], true);
        hinge.configureMotorModel(RAPIER.MotorModel.ForceBased);
        hinge.configureMotorVelocity(j.speed, 10);
        hinge.setMotorMaxForce(j.torque);
        hinge.setContactsEnabled(false);
    }
    return {
        step: () => world.step(),
        read(out) {
            for (let i = 0; i < bodies.length; i++) {
                const b = bodies[i], t = b.translation(), v = b.linvel(), k = i * 5;
                out[k] = t.x; out[k + 1] = t.y; out[k + 2] = b.rotation(); out[k + 3] = v.x; out[k + 4] = v.y;
            }
        },
        free() { world.free(); },
    };
}

let box2d;
function makeBox2D(specs) {
    const B = box2d;
    const wd = B.b2DefaultWorldDef();
    const g = new B.b2Vec2(0, -G);
    wd.gravity = g; g.delete();
    wd.enableSleep = false;
    wd.contactHertz = config.contactHertz;
    const world = B.b2CreateWorld(wd);
    wd.delete();
    B.b2World_EnableProfiling(world, false);
    const zero = new B.b2Vec2(0, 0);
    const ids = specs.map(s => {
        const bd = B.b2DefaultBodyDef();
        bd.type = s.static ? B.b2BodyType.b2_staticBody : B.b2BodyType.b2_dynamicBody;
        const p = new B.b2Vec2(s.x, s.y); bd.position = p; p.delete();
        const r = B.b2MakeRot(s.a ?? 0); bd.rotation = r; r.delete();
        if (s.vx || s.vy) { const v = new B.b2Vec2(s.vx ?? 0, s.vy ?? 0); bd.linearVelocity = v; v.delete(); }
        bd.isBullet = !!s.bullet;
        bd.enableSleep = false;
        const id = B.b2CreateBody(world, bd);
        bd.delete();
        const sd = B.b2DefaultShapeDef();
        sd.density = s.density ?? 1;
        const m = sd.material;
        m.friction = s.friction ?? FRICTION; m.restitution = 0;
        sd.material = m;
        if (s.group) { const f = sd.filter; f.groupIndex = -s.group; sd.filter = f; }
        if (s.shape === 'box') {
            const poly = B.b2MakeBox(s.w / 2, s.h / 2);
            B.b2CreatePolygonShape(id, sd, poly);
            poly.delete();
        } else {
            const c = new B.b2Circle();
            c.center = zero; c.radius = s.r;
            B.b2CreateCircleShape(id, sd, c);
            c.delete();
        }
        sd.delete();
        return id;
    });
    zero.delete();
    // Joint frames: a transform per body; a wheel joint's axis is the x axis of body A's frame, turned to its y axis
    const frame = (l, angle) => {
        const t = new B.b2Transform(), p = new B.b2Vec2(l[0], l[1]), q = B.b2MakeRot(angle);
        t.p = p; t.q = q; p.delete(); q.delete();
        return t;
    };
    for (const j of specs.joints ?? []) {
        const wheel = j.type === 'wheel';
        const def = wheel ? B.b2DefaultWheelJointDef() : B.b2DefaultRevoluteJointDef();
        const base = def.base;
        base.bodyIdA = ids[j.a]; base.bodyIdB = ids[j.b];
        const fa = frame(toLocal(specs[j.a], j.x, j.y), wheel ? Math.PI / 2 : 0);
        const fb = frame(toLocal(specs[j.b], j.x, j.y), wheel ? Math.PI / 2 : 0);
        base.localFrameA = fa; base.localFrameB = fb;
        fa.delete(); fb.delete();
        if (wheel) {
            def.enableSpring = true; def.hertz = j.hz; def.dampingRatio = j.zeta;
            def.enableLimit = true; def.lowerTranslation = -j.travel; def.upperTranslation = j.travel;
            def.enableMotor = true; def.motorSpeed = j.speed; def.maxMotorTorque = j.torque;
            B.b2CreateWheelJoint(world, def);
        } else {
            B.b2CreateRevoluteJoint(world, def);
        }
        def.delete();
    }
    const scratch = B.b2Scratch_GetPointer(), k0 = scratch >> 3;
    let pages = -1, f64;
    return {
        step: () => B.b2World_Step(world, DT, config.box2dSubsteps),
        read(out) {
            const pg = B.b2Heap_GetPageCount();
            if (pg !== pages) { pages = pg; B.b2Heap_RefreshViews(); f64 = new Float64Array(B.HEAPU8.buffer); }
            for (let i = 0; i < ids.length; i++) {
                B.b2Body_GetStateInto(ids[i], scratch);   // [x, y, cos, sin, vx, vy, w, awake]
                const k = i * 5;
                out[k] = f64[k0]; out[k + 1] = f64[k0 + 1]; out[k + 2] = Math.atan2(f64[k0 + 3], f64[k0 + 2]);
                out[k + 3] = f64[k0 + 4]; out[k + 4] = f64[k0 + 5];
            }
        },
        free() { B.b2DestroyWorld(world); },
    };
}

const ENGINES = [
    { key: 'matter', name: 'Matter.js 0.19', make: makeMatter, ok: true },
    { key: 'rapier', name: 'Rapier 0.21', make: makeRapier, ok: false },
    { key: 'box2d', name: 'Box2D v3 (wasm 7.0.1)', make: makeBox2D, ok: false },
];

// ---------------------------------------------------------------- running and measuring

function stats(times) {
    const sorted = [...times].sort((a, b) => a - b);
    return {
        avg: times.reduce((a, b) => a + b, 0) / times.length,
        p95: sorted[Math.floor(sorted.length * 0.95)],
        max: sorted[sorted.length - 1],
    };
}

function runHeadless(sceneKey, engine, steps) {
    const scene = SCENES[sceneKey];
    const specs = scene.build();
    const sim = engine.make(specs);
    const s0 = new Float64Array(specs.length * 5), s1 = new Float64Array(specs.length * 5);
    sim.read(s0);
    // performance.now() only ticks every 0.1 ms on a page that isn't cross-origin isolated: the per-step times
    // are only good for the spikes of the heavier scenes.
    // Scenes with a sampleFn also look at the bodies every `sample` steps (joints that stretch only mid-swing);
    // that reading isn't timed.
    const times = new Float64Array(steps);
    const acc = scene.start ? scene.start(specs) : null;
    let total = 0;
    for (let i = 0; i < steps; i++) {
        const t = performance.now();
        sim.step();
        const dt = performance.now() - t;
        times[i] = dt;
        total += dt;
        if (acc && (i + 1) % scene.sample === 0) { sim.read(s1); scene.sampleFn(acc, specs, s1); }
    }
    sim.read(s1);
    sim.free();
    // Each step's time is rounded to 0.1 ms, but rounding both ends of thousands of steps averages out
    return { ...stats(times), avg: total / steps, results: scene.judge(specs, s0, s1, acc) };
}

async function measure(sceneKeys = Object.keys(SCENES)) {
    pause();
    const rows = [];
    for (const key of sceneKeys) {
        for (const e of ENGINES.filter(e => e.ok)) {
            setStatus(`measuring ${SCENES[key].name} in ${e.name}…`);
            await new Promise(r => setTimeout(r, 0));
            runHeadless(key, e, 60);   // warm-up, not counted
            rows.push({ scene: key, engine: e.name, ...runHeadless(key, e, SCENES[key].steps) });
        }
    }
    renderTable(rows);
    setStatus(`measured ${rows.length} runs`);
    return rows.map(r => ({
        scene: r.scene, engine: r.engine, 'avg ms': +r.avg.toFixed(3), 'p95 ms': +r.p95.toFixed(3),
        ...Object.fromEntries(r.results.map(x => [x.label, x.value])),
    }));
}

function renderTable(rows) {
    const t = document.getElementById('results');
    const most = Math.max(...rows.map(r => r.results.length));
    let html = `<tr><th>Scene</th><th>Engine</th><th>avg step</th><th>p95 step</th>${'<th></th>'.repeat(most)}</tr>`;
    for (const r of rows) {
        html += `<tr><td>${SCENES[r.scene].name}</td><td>${r.engine}</td><td>${r.avg.toFixed(2)} ms</td><td>${r.p95.toFixed(2)} ms</td>`;
        html += r.results.map(x => `<td class="${x.good ? 'good' : 'bad'}">${x.label}: <b>${x.value}</b></td>`).join('');
        html += '<td></td>'.repeat(most - r.results.length) + '</tr>';
    }
    t.innerHTML = html;
    t.hidden = false;
}

// ---------------------------------------------------------------- live view

const ui = {
    scene: document.getElementById('scene'),
    status: document.getElementById('status'),
    about: document.getElementById('about'),
    play: document.getElementById('play'),
    panels: document.getElementById('panels'),
};
const setStatus = text => { ui.status.textContent = text; };

let live = null, playing = true, raf = 0;

function buildPanels() {
    ui.panels.innerHTML = '';
    for (const e of ENGINES) {
        const div = document.createElement('div');
        div.className = 'panel';
        div.innerHTML = `<h2>${e.name}<span></span></h2><canvas></canvas>`;
        ui.panels.appendChild(div);
        e.canvas = div.querySelector('canvas');
        e.label = div.querySelector('span');
        if (!e.ok) e.label.textContent = e.error ? 'failed to load' : 'loading…';
    }
}

function reset() {
    if (live) live.sims.forEach(s => s && s.sim.free());
    const key = ui.scene.value, scene = SCENES[key];
    ui.about.textContent = scene.about;
    const specs = scene.build();
    live = {
        key, scene, specs, step: 0, locals: jointLocals(specs),
        sims: ENGINES.map(e => e.ok ? { e, sim: e.make(specs), state: new Float64Array(specs.length * 5), ms: 0 } : null),
    };
    for (const s of live.sims) if (s) s.sim.read(s.state);
    draw();
}

function advance(n) {
    for (const s of live.sims) {
        if (!s) continue;
        for (let i = 0; i < n; i++) {
            const t = performance.now();
            s.sim.step();
            const dt = performance.now() - t;
            s.ms = s.ms ? s.ms * 0.95 + dt * 0.05 : dt;
        }
        s.sim.read(s.state);
    }
    live.step += n;
}

function draw() {
    const { specs, scene } = live;
    for (const s of live.sims) {
        if (!s) continue;
        const c = s.e.canvas, dpr = devicePixelRatio || 1;
        const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        const ctx = c.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#14171d';
        ctx.fillRect(0, 0, w, h);
        const k = w / scene.view.w;
        const followed = scene.view.follow ? specs.findIndex(sp => sp.tag === scene.view.follow) : -1;
        const vx = followed >= 0 ? s.state[followed * 5] : scene.view.x;
        const vy = followed >= 0 ? s.state[followed * 5 + 1] + scene.view.y - specs[followed].y : scene.view.y;
        ctx.setTransform(k, 0, 0, -k, w / 2 - vx * k, h / 2 + vy * k);
        ctx.lineWidth = 1 / k;
        for (let i = 0; i < specs.length; i++) {
            const sp = specs[i], o = i * 5;
            ctx.save();
            ctx.translate(s.state[o], s.state[o + 1]);
            ctx.rotate(s.state[o + 2]);
            ctx.fillStyle = sp.static ? '#3a4150'
                : sp.tag === 'top' ? '#f2c14e' : sp.tag === 'slab' || sp.tag === 'load' ? '#e07a5f'
                : sp.tag === 'ball' ? '#7fd1f0' : sp.tag === 'chassis' ? '#c084fc' : sp.tag === 'wheel' ? '#2a2f3a'
                : sp.shape === 'circle' ? '#6cc59a' : '#5b8def';
            ctx.strokeStyle = sp.tag === 'wheel' ? '#8b93a3' : '#0f1115';
            if (sp.shape === 'box') {
                ctx.fillRect(-sp.w / 2, -sp.h / 2, sp.w, sp.h);
                if (!sp.static) ctx.strokeRect(-sp.w / 2, -sp.h / 2, sp.w, sp.h);
            } else {
                ctx.beginPath();
                ctx.arc(0, 0, sp.r, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sp.r, 0); ctx.stroke();
            }
            ctx.restore();
        }
        // Pins: a dot, and a red line between the two anchors when they've come more than 2 cm apart
        (specs.joints ?? []).forEach((j, n) => {
            if (j.type !== 'pin') return;
            const p = toWorld(s.state, j.a, live.locals[n].la), q = toWorld(s.state, j.b, live.locals[n].lb);
            const gap = Math.hypot(p[0] - q[0], p[1] - q[1]);
            ctx.fillStyle = '#d7dbe3';
            ctx.fillRect(p[0] - 1.5 / k, p[1] - 1.5 / k, 3 / k, 3 / k);
            if (gap > 0.02) {
                ctx.strokeStyle = '#f07a6e'; ctx.lineWidth = 3 / k;
                ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
                ctx.lineWidth = 1 / k;
            }
        });
        s.e.label.textContent = `${s.ms.toFixed(2)} ms / step`;
    }
    setStatus(`step ${live.step} (${(live.step / HZ).toFixed(1)} s)`);
}

function frame() {
    raf = 0;
    if (!playing) return;
    advance(1);
    draw();
    raf = requestAnimationFrame(frame);
}
function play() { playing = true; ui.play.textContent = 'Pause'; if (!raf) raf = requestAnimationFrame(frame); }
function pause() { playing = false; ui.play.textContent = 'Play'; if (raf) cancelAnimationFrame(raf); raf = 0; }

// ---------------------------------------------------------------- start

for (const [key, s] of Object.entries(SCENES)) ui.scene.add(new Option(s.name, key));
buildPanels();

const loads = await Promise.allSettled([
    RAPIER.init().then(() => { ENGINES[1].ok = true; }),
    Box2DFactory().then(m => { box2d = m; ENGINES[2].ok = true; }),
]);
loads.forEach((l, i) => {
    if (l.status === 'rejected') { ENGINES[i + 1].error = l.reason; console.error(`${ENGINES[i + 1].name} failed to load`, l.reason); }
});
buildPanels();

ui.scene.onchange = () => { reset(); play(); };
document.getElementById('reset').onclick = () => { reset(); play(); };
ui.play.onclick = () => (playing ? pause() : play());
document.getElementById('step').onclick = () => { pause(); advance(60); draw(); };
document.getElementById('measure').onclick = () => measure();
addEventListener('resize', () => live && draw());
for (const key of Object.keys(config)) {
    const input = document.getElementById(`cfg-${key}`);
    if (!input) continue;   // console only (lab.config)
    input.onchange = ev => {
        const v = Number(ev.target.value);
        if (v > 0) { config[key] = v; reset(); play(); }
    };
}

window.lab = {
    measure,
    show(key, steps = 0) { pause(); ui.scene.value = key; reset(); if (steps) advance(steps); draw(); },
    config, SCENES, ENGINES,
};

reset();
play();

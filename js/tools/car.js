// The Car tool: ready-made cars with motorised wheels, driven with the keyboard (or always driving).
// A car is a compound body, wheels pinned to it, and optional extras (a booster, a trailer, a plow, balloons).
// Every part carries customMeta.car (the car's id) and they share one collision group, so they never hit
// each other.
import { Body, Composite, Constraint, REALISTIC_AIR_FRICTION, REALISTIC_DENSITY, usingBox2D, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
import { eachContact } from '../physics/contacts.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { polygonCentre, sortClockwise } from '../physics/geometry.js';
import { MATERIALS, applyMaterial } from '../physics/materials.js';
import { brakeJoint, letJointTurn, turnJoint } from '../physics/motors.js';
import { localToWorld } from '../physics/queries.js';

// Outlines are in "forward" coordinates: x along the car (front is +x) as a fraction of its length,
// y in px, down positive, the underside at 0. axles: x fractions, rear first. drop: how far below the
// underside a wheel's centre sits, as a fraction of its radius (more: higher clearance).
export const CAR_TYPES = {
    racer: {
        label: 'Racer', emoji: '🏎️', length: 120, color: '#ef4444', wheels: [14, 12], axles: [-0.33, 0.33], drop: 0.35,
        suspension: 'stiff', engine: 7,
        parts: [
            [[-0.5, -14], [0.5, -7], [0.5, 0], [-0.5, 0]],
            [[-0.3, -12.5], [0.12, -9.5], [0, -21], [-0.22, -22]],
            [[-0.5, -14], [-0.44, -14], [-0.46, -24], [-0.52, -24]],
            [[-0.58, -27], [-0.4, -27], [-0.4, -23], [-0.58, -23]]
        ],
        windows: [1], light: [0.47, -5]
    },
    buggy: {
        label: 'Buggy', emoji: '🚙', length: 90, color: '#f97316', wheels: [17, 17], axles: [-0.34, 0.34], drop: 0.6,
        suspension: 'springy', engine: 5.5,
        parts: [
            [[-0.5, -12], [0.5, -10], [0.42, 0], [-0.44, 0]],
            [[-0.32, -12], [0.22, -11], [0.12, -32], [-0.28, -32]]
        ],
        cage: 1, light: [0.46, -7]
    },
    monster: {
        label: 'Monster', emoji: '🛻', length: 100, color: '#22c55e', wheels: [28, 28], axles: [-0.36, 0.36], drop: 0.85,
        suspension: 'bouncy', engine: 4.5,
        parts: [
            [[-0.5, -18], [0.05, -18], [0.05, 0], [-0.5, 0]],
            [[0.05, -16], [0.5, -14], [0.5, 0], [0.05, 0]],
            [[0.05, -34], [0.28, -34], [0.4, -16], [0.05, -16]]
        ],
        windows: [2], light: [0.48, -9]
    },
    bus: {
        label: 'Bus', emoji: '🚌', length: 170, color: '#facc15', wheels: [15, 15], axles: [-0.36, -0.2, 0.34], drop: 0.35,
        suspension: 'stiff', engine: 3.5,
        parts: [
            [[-0.5, -50], [0.46, -50], [0.5, -42], [0.5, 0], [-0.5, 0]]
        ],
        windowRow: { from: -0.44, to: 0.42, count: 6, top: -44, bottom: -30 }, light: [0.48, -8]
    },
    rover: {
        label: 'Rover', emoji: '🛰️', length: 130, color: '#e2e8f0', wheels: [13, 13], axles: [-0.38, 0, 0.38], drop: 0.75,
        suspension: 'springy', engine: 3,
        parts: [
            [[-0.5, -10], [0.5, -10], [0.5, 0], [-0.5, 0]],
            [[-0.04, -10], [0.32, -10], [0.27, -26], [-0.01, -26]],
            [[-0.46, -15], [-0.12, -15], [-0.12, -10], [-0.46, -10]]
        ],
        windows: [1], light: [0.48, -5], antenna: [-0.3, -15]
    },
    rocket: {
        label: 'Rocket', emoji: '🚀', length: 120, color: '#8b5cf6', wheels: [12, 12], axles: [-0.33, 0.33], drop: 0.35,
        suspension: 'stiff', engine: 6, booster: true,
        parts: [
            [[-0.5, -16], [0.5, -6], [0.5, 0], [-0.5, 0]],
            [[-0.12, -11], [0.2, -8], [0.12, -17], [-0.06, -18]],
            [[-0.5, -16], [-0.36, -14.6], [-0.48, -30], [-0.55, -30]]
        ],
        windows: [1], light: [0.47, -4]
    }
};
export const CAR_TYPE_NAMES = Object.keys(CAR_TYPES);

// Axle joints: how firmly the wheel is held (stiffness) and how quickly a bounce dies down (damping).
// The solver runs joints 4 times a step, so even small stiffness holds firm: Springy gives a few px on a
// landing, Bouncy about twice that. Stiff stays under 1: heavy wheels on a 0.9 joint fling the car away.
export const SUSPENSIONS = {
    stiff: { label: 'Stiff', stiffness: 0.6, damping: 0.05 },
    springy: { label: 'Springy', stiffness: 0.016, damping: 0.08 },
    bouncy: { label: 'Bouncy', stiffness: 0.007, damping: 0.02 }
};

// What the wheels are made of. grippy is no material: plain black tyres that hold the road.
export const TYRES = {
    grippy: { label: 'Grippy', emoji: '⚫', hint: 'Black tyres that hold the road.' },
    rubber: { label: 'Rubber', emoji: '🟣', material: 'rubber', hint: 'Bouncy and grippy.' },
    metal: { label: 'Metal', emoji: '🔩', material: 'metal', hint: 'Heavy, slips a little.' },
    ice: { label: 'Ice', emoji: '🧊', material: 'ice', hint: 'Slides everywhere: drift!' },
    wood: { label: 'Wood', emoji: '🪵', material: 'wood', hint: 'Light, and it burns.' }
};

const TYRE_COLOR = '#27272a';
const SLIPPERY_TYRE_GRIP = 0.3; // under Box2D (makeWheel)
const MIN_STRETCH = 0.7; // a dragged car may be this much shorter or longer than the type's own length
const MAX_STRETCH = 1.8;

// The options a type starts with (the panel's sliders and toggles reset to these when a type is picked)
export function carDefaults(type) {
    const t = CAR_TYPES[type] || CAR_TYPES.racer;
    return {
        type: CAR_TYPES[type] ? type : 'racer',
        rear: t.wheels[0],
        front: t.wheels[1],
        suspension: t.suspension,
        engine: t.engine,
        drive: 'keys',
        tyre: 'grippy',
        booster: !!t.booster,
        trailer: false,
        plow: false,
        balloons: false
    };
}

// ---- Layout -------------------------------------------------------------------------------------
function centroid(poly) {
    return polygonCentre(poly);
}

// The top of a set of polygons at x, or null where none of them is
function topAt(polys, x) {
    let best = null;
    polys.forEach(poly => {
        for (let i = 0; i < poly.length; i++) {
            const p = poly[i];
            const q = poly[(i + 1) % poly.length];
            if ((p.x <= x && q.x >= x) || (q.x <= x && p.x >= x)) {
                const y = p.x === q.x ? Math.min(p.y, q.y) : p.y + ((x - p.x) / (q.x - p.x)) * (q.y - p.y);
                if (best === null || y < best) best = y;
            }
        }
    });
    return best;
}

function shrink(poly, k) {
    const c = centroid(poly);
    return poly.map(p => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }));
}

function rect(x0, y0, x1, y1) {
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
}

// Where everything of a car goes, in world coordinates, without making any bodies (the preview uses it).
// at: the centre of the car (wheels included); facing: 1 drives right, -1 left; length: the body's length.
export function carLayout(opts, at, facing = 1, length = null) {
    const t = CAR_TYPES[opts.type] || CAR_TYPES.racer;
    const L = Math.max(t.length * MIN_STRETCH, Math.min(t.length * MAX_STRETCH, length || t.length));
    const P = ([fx, y]) => ({ x: fx * L, y });

    // Forward frame first: front is +x, the underside at y = 0
    const parts = t.parts.map(poly => poly.map(P));
    const bottom = 0;
    const top = Math.min(...parts.flat().map(p => p.y));
    const wheels = t.axles.map((fx, i) => {
        const last = i === t.axles.length - 1;
        const r = i === 0 ? opts.rear : last ? opts.front : (opts.rear + opts.front) / 2;
        return { x: fx * L, y: bottom + t.drop * r, r, role: i === 0 ? 'rear' : last ? 'front' : 'mid' };
    });
    const front = wheels[wheels.length - 1];
    const ground = Math.max(...wheels.map(w => w.y + w.r));

    const windows = [];
    (t.windows || []).forEach(i => windows.push(shrink(parts[i], 0.66)));
    if (t.windowRow) {
        const w = t.windowRow;
        const step = ((w.to - w.from) * L) / w.count;
        for (let k = 0; k < w.count; k++) {
            const x0 = w.from * L + k * step;
            windows.push(rect(x0 + 2, w.top, x0 + step - 2, w.bottom));
        }
    }
    const cage = t.cage !== undefined ? parts[t.cage] : null;

    // Extras that are part of the body
    if (opts.plow) {
        const fx = Math.max(L / 2, front.x + front.r + 3);
        if (fx > L / 2) parts.push(rect(L / 2 - 4, bottom - 10, fx, bottom - 4));
        parts.push([
            { x: fx - 6, y: bottom - 16 }, { x: fx + 4, y: bottom - 16 },
            { x: fx + 20, y: ground - 4 }, { x: fx - 6, y: ground - 4 }
        ]);
    }

    const look = {
        light: P(t.light),
        exhaust: { x: -L / 2, y: bottom - 4 },
        booster: { x: -L / 2 + 3, y: (bottom + top) / 2 + 2 },
        antenna: t.antenna ? P(t.antenna) : null
    };
    const hitch = { x: -L / 2 - 10, y: bottom - 5 };
    const ties = [-0.26, 0.18].map(fx => ({ x: fx * L, y: topAt(parts, fx * L) ?? top }));

    // The trailer: a cart with one wheel, its tongue pinned at the hitch
    let trailer = null;
    if (opts.trailer) {
        const tl = Math.max(56, L * 0.5);
        const tr = Math.max(10, opts.rear * 0.8);
        const frontX = hitch.x - 12;
        // Its wheel stands on the same ground as the car's; a tongue reaches up (or down) to the hitch
        const wheelY = ground - tr;
        const tb = wheelY - 0.45 * tr;
        const cart = rect(frontX - tl, tb - 22, frontX, tb);
        const from = { x: frontX - 4, y: tb - 6 };
        const len = Math.hypot(hitch.x + 2 - from.x, hitch.y - from.y);
        const nx = -(hitch.y - from.y) / len * 2;
        const ny = (hitch.x + 2 - from.x) / len * 2;
        const tongue = [
            { x: from.x + nx, y: from.y + ny }, { x: hitch.x + 2 + nx, y: hitch.y + ny },
            { x: hitch.x + 2 - nx, y: hitch.y - ny }, { x: from.x - nx, y: from.y - ny }
        ];
        trailer = {
            parts: [cart, tongue],
            wheel: { x: frontX - tl / 2, y: wheelY, r: tr, role: 'trailer' },
            // A soft second link above the hitch keeps the cart from folding under the car
            brace: [{ x: -L / 2, y: bottom - 14 }, { x: frontX, y: tb - 20 }]
        };
    }

    // Centre the car (not its trailer) on at, then turn it to face the right way
    const xs = [...parts.flat().map(p => p.x), ...wheels.flatMap(w => [w.x - w.r, w.x + w.r])];
    const ys = [...parts.flat().map(p => p.y), ...wheels.map(w => w.y + w.r)];
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const W = p => ({ x: at.x + facing * (p.x - cx), y: at.y + (p.y - cy) });
    const WP = poly => poly.map(W);
    const WC = w => ({ ...W(w), r: w.r, role: w.role });

    return {
        type: opts.type,
        facing,
        length: L,
        color: t.color,
        parts: parts.map(WP),
        wheels: wheels.map(WC),
        windows: windows.map(WP),
        cage: cage ? WP(cage) : null,
        light: W(look.light),
        exhaust: W(look.exhaust),
        booster: W(look.booster),
        antenna: look.antenna ? W(look.antenna) : null,
        hitch: W(hitch),
        ties: ties.map(W),
        trailer: trailer && { parts: trailer.parts.map(WP), wheel: WC(trailer.wheel), brace: trailer.brace.map(W) }
    };
}

// ---- Building -----------------------------------------------------------------------------------
function solid(polys, color) {
    const opts = {
        friction: 0.5,
        frictionStatic: 0.7,
        restitution: 0.1,
        frictionAir: state.gravityEnabled ? REALISTIC_AIR_FRICTION : 0.14,
        slop: 0.06
    };
    // Matter's contact test expects every part wound the same way round
    const parts = polys.map(p => {
        const vs = sortClockwise(p.map(v => ({ x: v.x, y: v.y })));
        return Body.create({ ...opts, position: centroid(vs), vertices: vs });
    });
    const body = parts.length === 1 ? parts[0] : Body.create({ ...opts, parts });
    Body.setDensity(body, REALISTIC_DENSITY);
    body.customMeta = { color };
    return body;
}

function makeWheel(w, opts, car, rim) {
    const wheel = createPrimitiveShape('circle', w.x, w.y, w.r * 2, w.r * 2, TYRE_COLOR, false);
    const tyre = TYRES[opts.tyre] || TYRES.grippy;
    if (tyre.material) {
        applyMaterial(wheel, tyre.material);
        // Under Matter slippery tyres held the road by its static friction (the higher of the two) until they
        // spun, then slid. Box2D has one friction, the lower of the two: a grip of their own keeps them
        // driving, with their wheels spinning, and still slippery on ice.
        if (usingBox2D && wheel.friction < SLIPPERY_TYRE_GRIP) wheel.friction = SLIPPERY_TYRE_GRIP;
    } else {
        wheel.friction = 1;
        wheel.frictionStatic = 1.6;
        wheel.restitution = 0.2;
    }
    Object.assign(wheel.customMeta, { car, carWheel: true, rim });
    return wheel;
}

function toLocal(body, p) {
    return { x: p.x - body.position.x, y: p.y - body.position.y };
}

function axle(body, wheel, susp, meta) {
    return Constraint.create({
        bodyA: body,
        pointA: toLocal(body, wheel.position),
        bodyB: wheel,
        pointB: { x: 0, y: 0 },
        length: 0,
        stiffness: susp.stiffness,
        damping: susp.damping,
        customMeta: { jointType: 'pin', color: '#10b981', axle: true, ...meta }
    });
}

function localPoly(body, poly) {
    return poly.map(p => toLocal(body, p));
}

// Make a car: returns { bodies, constraints, thrusters } (nothing is added to the world yet)
export function buildCar(opts, at, facing = 1, length = null) {
    const lay = carLayout(opts, at, facing, length);
    const id = Math.floor(Math.random() * 1e9);
    const group = state.nextCollisionGroup--;
    const susp = SUSPENSIONS[opts.suspension] || SUSPENSIONS.stiff;
    const plainColor = lay.color;

    const body = solid(lay.parts, plainColor);
    if (state.material && MATERIALS[state.material]) applyMaterial(body, state.material);
    const bodyColor = body.customMeta.color;
    body.customMeta.car = id;
    body.customMeta.carLook = {
        type: opts.type,
        facing,
        windows: lay.windows.map(w => localPoly(body, w)),
        cage: lay.cage ? localPoly(body, lay.cage) : null,
        light: toLocal(body, lay.light),
        exhaust: toLocal(body, lay.exhaust),
        antenna: lay.antenna ? toLocal(body, lay.antenna) : null
    };

    const bodies = [body];
    const constraints = [];
    const thrusters = [];
    const drive = opts.drive === 'auto' ? 'auto' : 'keys';
    const speed = Math.max(1, Math.min(10, opts.engine || 5));
    const rim = state.material ? '#e4e4e7' : plainColor;

    const wheels = lay.wheels.map(w => makeWheel(w, opts, id, rim));
    // A heavy body (the bus) would sit on its soft springs: firm them up as much heavier as it is
    const heavy = body.mass / wheels.reduce((sum, w) => sum + w.mass, 0);
    const held = susp === SUSPENSIONS.stiff ? susp : { ...susp, stiffness: susp.stiffness * Math.max(1, heavy / 1.3) };
    wheels.forEach(wheel => {
        bodies.push(wheel);
        constraints.push(axle(body, wheel, held, {
            car: id, motorEnabled: true, drive, motorSpeed: drive === 'auto' ? speed * facing : speed
        }));
    });

    if (opts.booster) {
        thrusters.push({
            body,
            localPos: toLocal(body, lay.booster),
            localDir: { x: facing, y: 0 }, // the way it pushes; the flame comes out the other end
            power: 2.2,
            autoFire: false,
            color: '#f97316'
        });
    }

    if (lay.trailer) {
        const cart = solid(lay.trailer.parts, bodyColor);
        if (body.customMeta.material) applyMaterial(cart, body.customMeta.material);
        cart.customMeta.car = id;
        cart.customMeta.carLook = { type: 'trailer', facing, windows: [], light: null, exhaust: null };
        const wheel = makeWheel(lay.trailer.wheel, opts, id, rim);
        bodies.push(cart, wheel);
        constraints.push(axle(cart, wheel, SUSPENSIONS.stiff, { car: id }));
        constraints.push(Constraint.create({
            bodyA: body,
            pointA: toLocal(body, lay.hitch),
            bodyB: cart,
            pointB: toLocal(cart, lay.hitch),
            length: 0,
            stiffness: 0.5, // 0.9 shakes a car on soft springs to pieces
            customMeta: { jointType: 'pin', color: '#a1a1aa', car: id, hitch: true }
        }));
        const [onCar, onCart] = lay.trailer.brace;
        constraints.push(Constraint.create({
            bodyA: body,
            pointA: toLocal(body, onCar),
            bodyB: cart,
            pointB: toLocal(cart, onCart),
            length: Math.hypot(onCart.x - onCar.x, onCart.y - onCar.y),
            stiffness: 0.02,
            damping: 0.05,
            customMeta: { jointType: 'spring', car: id, hidden: true }
        }));
    }

    if (opts.balloons) {
        const r = Math.round(Math.max(16, Math.min(30, lay.length * 0.16)));
        lay.ties.forEach(tie => {
            const b = applyMaterial(createPrimitiveShape('circle', tie.x, tie.y - 70, r * 2, r * 2, MATERIALS.balloon.color, false), 'balloon');
            b.customMeta.car = id;
            bodies.push(b);
            constraints.push(Constraint.create({
                bodyA: b,
                pointA: { x: 0, y: r * 0.9 },
                bodyB: body,
                pointB: toLocal(body, tie),
                length: 70 - r * 0.9,
                stiffness: 0.9,
                damping: 0.05,
                customMeta: { jointType: 'rod', color: '#e4e4e7', car: id }
            }));
        });
    }

    bodies.forEach(b => {
        b.collisionFilter.group = group;
        b.parts.forEach(p => { p.collisionFilter.group = group; });
    });
    return { bodies, constraints, thrusters };
}

// ---- Driving ------------------------------------------------------------------------------------
// The motor step hands each car axle here; stepCars then tilts cars in the air and makes dust and exhaust
const carsThisStep = new Map(); // car body -> drive ('keys' | 'auto')
const wheelsThisStep = [];

export function driveCarAxle(c, meta) {
    const base = c.bodyA;
    const wheel = c.bodyB;
    if (!base || !wheel || base.isStatic || wheel.isStatic) return;
    carsThisStep.set(base, meta.drive);
    wheelsThisStep.push(wheel);
    const top = meta.motorSpeed * 0.045;
    if (state.brakeHeld) {
        brakeJoint(c, wheel, base); // lock the wheel to the body
        return;
    }
    if (meta.drive === 'auto') {
        wakeBody(base);
        wakeBody(wheel);
        turnJoint(c, wheel, base, top);
        return;
    }
    const input = state.driveInput;
    if (!input) {
        letJointTurn(c); // no key held: the wheel rolls freely
        return;
    }
    wakeBody(base);
    wakeBody(wheel);
    // Spin the wheel up towards top speed, but never hold it back: a booster or a slope may go faster
    const rel = (wheel.angularVelocity - base.angularVelocity) * input;
    const target = Math.abs(top);
    if (rel >= target) {
        letJointTurn(c);
        return;
    }
    // Under Box2D the motor's torque limits how fast it spins up (box2d/joints.js); a ramp of the target
    // there would only chase the wheel as the road holds it back
    const accel = 0.012 + target * 0.08;
    turnJoint(c, wheel, base, (usingBox2D ? target : Math.min(target, rel + accel)) * input);
}

const TILT = 0.0035;
const MAX_TILT_SPIN = 0.12;

export function stepCars() {
    if (carsThisStep.size === 0) return;
    const input = state.driveInput;

    // Which cars touch something that isn't their own, and which wheels are on the ground
    const touching = new Set();
    const grounded = new Set();
    eachContact((a, b) => {
        const ma = a.customMeta;
        const mb = b.customMeta;
        const ca = ma && ma.car;
        const cb = mb && mb.car;
        if (ca === undefined && cb === undefined) return;
        if (ca === cb) return;
        if (ca !== undefined && !(mb && mb.isFluid)) {
            touching.add(ca);
            if (ma.carWheel) grounded.add(a);
        }
        if (cb !== undefined && !(ma && ma.isFluid)) {
            touching.add(cb);
            if (mb.carWheel) grounded.add(b);
        }
    });

    const room = state.particles.length < 500;
    carsThisStep.forEach((drive, body) => {
        const meta = body.customMeta || {};
        // In the air, A and D turn the car: flips and landings
        if (drive === 'keys' && input && !touching.has(meta.car)) {
            wakeBody(body);
            const spin = Math.max(-MAX_TILT_SPIN, Math.min(MAX_TILT_SPIN, body.angularVelocity + input * TILT));
            Body.setAngularVelocity(body, spin);
        }
        // Exhaust puffs while the engine works
        const look = meta.carLook;
        const working = drive === 'auto' || (input && !state.brakeHeld);
        if (room && working && look && look.exhaust && Math.random() < 0.16) {
            const p = localToWorld(body, look.exhaust);
            const back = -(look.facing || 1);
            const cos = Math.cos(body.angle);
            const sin = Math.sin(body.angle);
            state.particles.push({
                x: p.x, y: p.y,
                vx: back * cos * 0.9 + body.velocity.x * 0.5 + (Math.random() - 0.5) * 0.3,
                vy: back * sin * 0.9 + body.velocity.y * 0.5 - 0.3,
                life: 0.8, decay: 0.022, grow: true, size: 2.4, ga: -0.015,
                color: Math.random() < 0.5 ? '#71717a' : '#a1a1aa'
            });
        }
    });

    // Dust where a wheel spins faster (or slower) than the car rolls
    if (room) {
        wheelsThisStep.forEach(w => {
            if (!grounded.has(w)) return;
            const r = w.circleRadius || 10;
            const slip = w.angularVelocity * r - w.velocity.x;
            if (Math.abs(slip) < 2.5 || Math.random() > 0.4) return;
            state.particles.push({
                x: w.position.x + (Math.random() - 0.5) * r * 0.6,
                y: w.position.y + r - 2,
                vx: -Math.sign(slip) * (0.8 + Math.random() * 1.6),
                vy: -0.5 - Math.random() * 1.1,
                life: 0.75, decay: 0.03, grow: true, size: 2 + r * 0.06, ga: 0.02,
                color: Math.random() < 0.5 ? '#d6d3d1' : '#a8a29e'
            });
        });
    }

    carsThisStep.clear();
    wheelsThisStep.length = 0;
}

// ---- Honk ---------------------------------------------------------------------------------------
export function anyCar() {
    return Composite.allBodies(world).some(b => b.customMeta && b.customMeta.carLook && b.customMeta.carLook.light);
}

// Flash every car's headlight (the sound is played by the caller)
export function flashHeadlights() {
    const until = performance.now() + 350;
    Composite.allBodies(world).forEach(b => {
        const look = b.customMeta && b.customMeta.carLook;
        if (look && look.light) look.flashUntil = until;
    });
}

// Where a press and release put a car: a click drops one facing right; a drag sets which way it faces and
// stretches it from where the drag started to where it ended
export function carPlacement(start, end) {
    const dx = end.x - start.x;
    if (Math.abs(dx) < 14) return { at: start, facing: 1, length: null };
    return { at: { x: start.x + dx / 2, y: start.y }, facing: Math.sign(dx), length: Math.abs(dx) };
}

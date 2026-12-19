// Pulley ropes (docs/pulleys.md, section 2). A rope runs from a tie (a point on a body, or a fixed point) over
// wheels, in order, to a second tie, passing each wheel on a set side. It has no bodies: the game solves it as
// one rule, that its path (straight strands and the arcs round the wheels) is never longer than its length.
// Once a step, before Box2D's step, it gives the bodies it touches one pull (physics/forces.js), sized so that at
// the end of the step the path has stopped growing and a fifth of what it had overshot is taken back, counting what
// the step itself adds to their speed (gravity, the forces already given). It is given as a force, spread over
// Box2D's substeps as gravity is, so a load the rope holds still stays still, and one resting on the floor keeps
// its grip (as a kick it shuffled: docs/pulleys.md, "Stage 0 results"). It only pulls: a slack rope does nothing
// until the step in which it would come taut.
//
// The same on every device to the last bit: only + − × / and Math.sqrt on float64, the ropes in the order given,
// a fixed number of passes. An arc's angle comes from the arctangent written here, a body's turn from the cosine
// and sine Box2D holds for it (body._b2.c, .s).
//
// Stage 0: the lab (js/dev/pulleylab.js) makes the ropes with makeRope and hands them to stepPulleys each step;
// nothing in the game calls this yet.
//
// A rope:  { a, b: ties, wheels: [{ body, side, on }], length }
//   - a tie is { body, lx, ly } (a point on body, in the body's own frame) or { body: null, x, y } (fixed);
//   - side +1: the rope goes round the wheel clockwise as seen on the screen (over the top, moving right),
//     -1 anticlockwise;
//   - on: the body the wheel is pinned to (by its centre), or null. A wheel on a loose body passes its pull to
//     that body at the pin; a wheel that is itself fixed takes none; a loose wheel with nothing (or nothing in
//     the world) under it is pulled itself.
// Its scratch from the last step: C (px its path was longer than its length), lambda (the pull it gave, as an
// impulse in mass·px a step, 0 or below), active (how many of its wheels it touched).
import { addForce } from './forces.js';

export const PASSES = 2; // times every rope is gone over a step, so a second rope on a body sees what the first did
const TAKE_BACK = 0.2; // of what a taut rope has overshot, taken back each step
const STEP_MS2 = (1000 / 60) ** 2; // (forces.js: an impulse in mass·px a step over this is a force for one step)
const PI = Math.PI;
const HALF_PI = PI / 2;
const TWO_PI = 2 * PI;
// A wheel's wrap is read in [WRAP_FROM, WRAP_FROM + 2π): a little below 0 is rounding on a wheel the rope just
// touches, not a wrap of nearly a full turn
const WRAP_FROM = -PI / 4;
// How the pull is sized, a switch for the lab to compare (stage 0 kept ahead). ahead: count what the step will add
// to the speed (gravity, and the forces already given this step), so a hanging load is held where it is rather than
// a little low; a load something else holds up then leaves the rope a few hundredths of a px slack, where the slack
// rule holds it. (Stage 0 also tried the pull as a kick, speed at the start of Box2D's step: docs/pulleys.md,
// "Stage 0 results". It made a resting load creep, and was taken out.)
export const pullAs = { ahead: true };

// ---- Arctangent of our own ------------------------------------------------------------------------------
// atan(t) for |t| <= 1: three halvings (tan(x/2) = t / (1 + √(1 + t²))) bring |t| under 0.0985, then nine terms
// of the series, whose next term is under 1e-20
function atanSmall(t) {
    t = t / (1 + Math.sqrt(1 + t * t));
    t = t / (1 + Math.sqrt(1 + t * t));
    t = t / (1 + Math.sqrt(1 + t * t));
    const x = t * t;
    let p = 1 / 17;
    p = 1 / 15 - x * p;
    p = 1 / 13 - x * p;
    p = 1 / 11 - x * p;
    p = 1 / 9 - x * p;
    p = 1 / 7 - x * p;
    p = 1 / 5 - x * p;
    p = 1 / 3 - x * p;
    p = 1 - x * p;
    return 8 * t * p;
}

// The angle of (x, y), in (−π, π]
export function angleOf(y, x) {
    if (x === 0 && y === 0) return 0;
    const ax = x < 0 ? -x : x;
    const ay = y < 0 ? -y : y;
    if (ay <= ax) {
        const a = atanSmall(y / x);
        if (x > 0) return a;
        return y >= 0 ? a + PI : a - PI;
    }
    const a = atanSmall(x / y);
    return y > 0 ? HALF_PI - a : -HALF_PI - a;
}

// ---- Geometry -------------------------------------------------------------------------------------------
// The strand from a circle (x1, y1), signed radius r1, to another (x2, y2, r2), a point being a circle of
// radius 0. A signed radius is side × radius: the rope leaves the first at c1 − r1·n and meets the second at
// c2 − r2·n, n being the strand's normal (−u.y, u.x) and u its direction. Written into out: ux, uy, nx, ny, len.
// Closer than the radii allow (a tie inside a wheel's rim, wheels that overlap), the strand has no length and
// leaves at the rim along the line of centres.
function strand(x1, y1, r1, x2, y2, r2, out) {
    const dx = x2 - x1, dy = y2 - y1;
    const D = Math.sqrt(dx * dx + dy * dy);
    let ex = 1, ey = 0, a;
    if (D > 1e-9) {
        ex = dx / D;
        ey = dy / D;
        a = (r2 - r1) / D;
    } else {
        a = r2 > r1 ? 1 : r2 < r1 ? -1 : 0;
    }
    if (a > 1) a = 1;
    else if (a < -1) a = -1;
    const b = Math.sqrt(1 - a * a);
    const nx = a * ex - b * ey;
    const ny = a * ey + b * ex;
    out.nx = nx;
    out.ny = ny;
    out.ux = ny;
    out.uy = -nx;
    out.len = D * b;
}

const tmp = { ux: 0, uy: 0, nx: 0, ny: 0, len: 0 };

// Where a tie is in the world now: writes x, y into out; false while its body is out of the world
function tiePoint(tie, out) {
    const body = tie.body;
    if (!body) {
        out.x = tie.x;
        out.y = tie.y;
        return true;
    }
    const rec = body._b2;
    if (!rec) return false;
    out.x = body.position.x + tie.lx * rec.c - tie.ly * rec.s;
    out.y = body.position.y + tie.lx * rec.s + tie.ly * rec.c;
    return true;
}

// The rope's nodes as they stand: [tie a, each wheel, tie b], each { x, y, r (signed radius), wheel (its index
// or -1) }, into nodes (reused); false while one of its bodies is out of the world
function readNodes(rope, nodes) {
    const n = rope.wheels.length + 2;
    while (nodes.length < n) nodes.push({ x: 0, y: 0, r: 0, wheel: -1 });
    nodes.length = n;
    if (!tiePoint(rope.a, nodes[0])) return false;
    nodes[0].r = 0;
    nodes[0].wheel = -1;
    for (let i = 0; i < rope.wheels.length; i++) {
        const w = rope.wheels[i];
        if (!w.body._b2) return false;
        const node = nodes[i + 1];
        node.x = w.body.position.x;
        node.y = w.body.position.y;
        node.r = w.side * w.body.circleRadius;
        node.wheel = i;
    }
    const last = nodes[n - 1];
    if (!tiePoint(rope.b, last)) return false;
    last.r = 0;
    last.wheel = -1;
    return true;
}

// Takes away the wheels the rope doesn't touch: a wheel is left when the straight strand between its two
// neighbours passes it on the side away from the rope's (the rope has lifted off it), the wheel farthest off
// first, until every wheel left is touched. A wheel left is not looked at again in that step. (Lifting off is
// read from the strand's side, not from the wrap's angle, so a rope that has swung far round a wheel it no
// longer touches is not taken to wrap it the other way.) Leaves the touched nodes in nodes.
function dropLifted(nodes) {
    for (let guard = nodes.length; guard > 2; guard--) {
        let worst = -1, most = 0;
        for (let k = 1; k + 1 < nodes.length; k++) {
            const p = nodes[k - 1], q = nodes[k + 1], w = nodes[k];
            strand(p.x, p.y, p.r, q.x, q.y, q.r, tmp);
            // The wheel's centre, measured from the strand along its normal (the strand leaves p at p − p.r·n)
            const h = (w.x - p.x + p.r * tmp.nx) * tmp.nx + (w.y - p.y + p.r * tmp.ny) * tmp.ny;
            const side = w.r < 0 ? -1 : 1;
            const off = side * h - side * w.r; // > 0: the strand passes clear of it, away from the rope's side
            if (off > most) {
                most = off;
                worst = k;
            }
        }
        if (worst < 0) return;
        nodes.splice(worst, 1);
    }
}

// The path through the touched nodes: each strand's direction and length, each wheel's wrap (rad, 0 or more),
// and the whole length. Into path (reused): { strands: [{ ux, uy, nx, ny, len }], wraps: [...], length }
function tracePath(nodes, path) {
    const ns = nodes.length - 1;
    const strands = path.strands;
    while (strands.length < ns) strands.push({ ux: 0, uy: 0, nx: 0, ny: 0, len: 0 });
    strands.length = ns;
    let length = 0;
    for (let k = 0; k < ns; k++) {
        const p = nodes[k], q = nodes[k + 1];
        strand(p.x, p.y, p.r, q.x, q.y, q.r, strands[k]);
        length += strands[k].len;
    }
    path.wraps.length = 0;
    for (let k = 1; k < ns; k++) {
        const a = strands[k - 1], b = strands[k];
        const r = nodes[k].r;
        const side = r < 0 ? -1 : 1;
        let turn = angleOf(side * (a.ux * b.uy - a.uy * b.ux), a.ux * b.ux + a.uy * b.uy);
        if (turn < WRAP_FROM) turn += TWO_PI;
        if (turn < 0) turn = 0;
        path.wraps.push(turn);
        length += side * r * turn;
    }
    path.length = length;
    return path;
}

const scratchNodes = [];
const scratchPath = { strands: [], wraps: [], length: 0 };

// The rope's path now, for drawing and the lab: { length, points: [{ x, y }] (the ties and the tangent points,
// in order along the rope), wheels: [{ index, x, y, r, from, wrap }] (each touched wheel: where the rope meets its
// rim, as an angle in the screen's frame that only drawing may read, and how far round it goes) }, or null while
// one of its bodies is out of the world. Drawing may use Math.atan2 here: it changes nothing that moves.
export function ropePath(rope) {
    const nodes = [];
    if (!readNodes(rope, nodes)) return null;
    dropLifted(nodes);
    const path = tracePath(nodes, { strands: [], wraps: [], length: 0 });
    const points = [{ x: nodes[0].x, y: nodes[0].y }];
    const wheels = [];
    for (let k = 1; k < nodes.length; k++) {
        const s = path.strands[k - 1], p = nodes[k - 1], q = nodes[k];
        if (k > 1) points.push({ x: p.x - p.r * s.nx, y: p.y - p.r * s.ny });
        points.push({ x: q.x - q.r * s.nx, y: q.y - q.r * s.ny });
        if (k < nodes.length - 1) {
            wheels.push({
                index: q.wheel, x: q.x, y: q.y, r: Math.abs(q.r),
                from: Math.atan2(-q.r * s.ny, -q.r * s.nx), wrap: path.wraps[k - 1], side: q.r < 0 ? -1 : 1
            });
        }
    }
    return { length: path.length, points, wheels };
}

// A new rope. a, b: { body, x, y }, a point in the world (body null: a fixed point); wheels: [{ body, side, on }]
// (see the top); length: left out, the path's length now. Its bodies must be in the world.
export function makeRope(a, wheels, b, length = undefined) {
    const tie = t => {
        if (!t.body) return { body: null, x: t.x, y: t.y };
        const rec = t.body._b2;
        if (!rec) throw new Error('makeRope: a tied body is not in the world');
        const dx = t.x - t.body.position.x, dy = t.y - t.body.position.y;
        return { body: t.body, lx: dx * rec.c + dy * rec.s, ly: -dx * rec.s + dy * rec.c };
    };
    const rope = {
        a: tie(a), b: tie(b),
        wheels: wheels.map(w => ({ body: w.body, side: w.side < 0 ? -1 : 1, on: w.on || null })),
        length: 0, C: 0, lambda: 0, active: 0
    };
    if (length === undefined) {
        const now = ropePath(rope);
        if (!now) throw new Error('makeRope: a body of the rope is not in the world');
        length = now.length;
    }
    rope.length = length;
    return rope;
}

// ---- The pull -----------------------------------------------------------------------------------------
// A unit is what one pull moves as one: a loose body with the loose wheels pinned to it (a wheel pinned at its
// centre turns freely, so it moves as a point mass at the pin), or a loose wheel with nothing under it.
// mass, its centre of mass (cx, cy) and spin inertia about it (Box2D's: a quarter of the game's, physics/model/body.js),
// and its speed now (vx, vy at the centre of mass, w), in px a step of the body's own clock (s, body.timeScale).
const units = [];
const unitOf = new Map();
const gravity = { x: 0, y: 0 }; // px a step², for the step being solved

function isLoose(body) {
    return !!body && !body.isStatic && !!body._b2;
}

// The body a wheel's pull goes to: the loose body it is pinned to, itself if loose, or null (fixed)
function ownerOfWheel(w) {
    if (isLoose(w.on)) return w.on;
    return isLoose(w.body) ? w.body : null;
}

function unitFor(owner) {
    let u = unitOf.get(owner);
    if (!u) {
        u = { owner, wheels: [], mass: 0, cx: 0, cy: 0, inertia: 0, s: 1, vx: 0, vy: 0, w: 0, ax: 0, ay: 0, aw: 0 };
        unitOf.set(owner, u);
        units.push(u);
    }
    return u;
}

function settleUnit(u) {
    const P = u.owner;
    const px = P.position.x, py = P.position.y;
    let mass = P.mass, cx = px, cy = py;
    if (u.wheels.length > 0) {
        let mx = P.mass * px, my = P.mass * py;
        for (let i = 0; i < u.wheels.length; i++) {
            const W = u.wheels[i];
            mass += W.mass;
            mx += W.mass * W.position.x;
            my += W.mass * W.position.y;
        }
        cx = mx / mass;
        cy = my / mass;
    }
    let inertia = P.inertia / 4;
    if (inertia !== Infinity) {
        inertia += P.mass * ((px - cx) * (px - cx) + (py - cy) * (py - cy));
        for (let i = 0; i < u.wheels.length; i++) {
            const W = u.wheels[i];
            const dx = W.position.x - cx, dy = W.position.y - cy;
            inertia += W.mass * (dx * dx + dy * dy);
        }
    }
    u.mass = mass;
    u.cx = cx;
    u.cy = cy;
    u.inertia = inertia;
    u.s = P.timeScale;
    // Its speed with what has already been given this step (forces.js: a drag's cut, then the kicks)
    const keep = P._keep === undefined ? 1 : P._keep;
    const vx = P.velocity.x * keep + (P._kickX || 0);
    const vy = P.velocity.y * keep + (P._kickY || 0);
    const w = P.angularVelocity;
    u.vx = vx - w * (cy - py);
    u.vy = vy + w * (cx - px);
    u.w = inertia === Infinity ? 0 : w;
    // What the step itself will add (pullAs.ahead): gravity, and the forces gathered for it (physics/forces.js), as
    // speed at the centre of mass and spin, on the body's own clock
    u.ax = 0;
    u.ay = 0;
    u.aw = 0;
    if (pullAs.ahead) {
        const s = u.s;
        let fx = P.force.x, fy = P.force.y;
        for (let i = 0; i < u.wheels.length; i++) {
            fx += u.wheels[i].force.x;
            fy += u.wheels[i].force.y;
        }
        u.ax = gravity.x * s + (fx * s * STEP_MS2) / mass;
        u.ay = gravity.y * s + (fy * s * STEP_MS2) / mass;
        if (inertia !== Infinity) u.aw = (P.torque * s * STEP_MS2) / inertia;
    }
}

// Per rope, what the step's passes need: its touched nodes' pulls (gx, gy at x, y on body, of unit), and the
// same summed per unit (G, and A: its turn about the unit's centre)
const ropeWork = [];

function prepareRope(rope, work) {
    work.nodes.length = 0;
    work.units.length = 0;
    rope.active = 0;
    if (!readNodes(rope, scratchNodes)) return false;
    dropLifted(scratchNodes);
    const path = tracePath(scratchNodes, scratchPath);
    rope.C = path.length - rope.length;
    rope.active = scratchNodes.length - 2;
    const strands = path.strands;
    const last = scratchNodes.length - 1;
    for (let k = 0; k <= last; k++) {
        const node = scratchNodes[k];
        let gx, gy, owner, body;
        if (k === 0 || k === last) {
            const tie = k === 0 ? rope.a : rope.b;
            if (!isLoose(tie.body)) continue;
            const s = strands[k === 0 ? 0 : last - 1];
            gx = k === 0 ? -s.ux : s.ux;
            gy = k === 0 ? -s.uy : s.uy;
            owner = body = tie.body;
        } else {
            const w = rope.wheels[node.wheel];
            owner = ownerOfWheel(w);
            if (!owner) continue;
            body = w.body;
            gx = strands[k - 1].ux - strands[k].ux;
            gy = strands[k - 1].uy - strands[k].uy;
        }
        const u = unitOf.get(owner);
        work.nodes.push({ unit: u, body, gx, gy, x: node.x, y: node.y });
        let entry = null;
        for (let i = 0; i < work.units.length; i++) if (work.units[i].unit === u) entry = work.units[i];
        if (!entry) {
            entry = { unit: u, G: { x: 0, y: 0 }, A: 0 };
            work.units.push(entry);
        }
        entry.G.x += gx;
        entry.G.y += gy;
        entry.A += (node.x - u.cx) * gy - (node.y - u.cy) * gx;
    }
    return work.units.length > 0;
}

const at = { x: 0, y: 0 };

// Gives impulse d along the rope's pulls: the units' speeds in the solver, and the forces to the bodies. Each node's
// impulse goes to the unit's body at the node (a wheel's through its pin), and then each wheel of the unit takes
// back from that body what moves it with the rest, so the body and its wheels leave at one speed.
function give(work, d) {
    for (let i = 0; i < work.nodes.length; i++) {
        const n = work.nodes[i];
        at.x = n.x;
        at.y = n.y;
        addForce(n.unit.owner, (d * n.gx) / STEP_MS2, (d * n.gy) / STEP_MS2, at);
    }
    for (let i = 0; i < work.units.length; i++) {
        const e = work.units[i];
        const u = e.unit;
        const dvx = (u.s * d * e.G.x) / u.mass;
        const dvy = (u.s * d * e.G.y) / u.mass;
        const dw = u.inertia === Infinity ? 0 : (u.s * d * e.A) / u.inertia;
        u.vx += dvx;
        u.vy += dvy;
        u.w += dw;
        for (let j = 0; j < u.wheels.length; j++) {
            const W = u.wheels[j];
            const rx = W.position.x - u.cx, ry = W.position.y - u.cy;
            // What the wheel takes, as a force for one step (forces.js scales it by the clock again)
            const k = W.mass / (u.s * STEP_MS2);
            const fx = (dvx - dw * ry) * k;
            const fy = (dvy + dw * rx) * k;
            at.x = W.position.x;
            at.y = W.position.y;
            addForce(W, fx, fy);
            addForce(u.owner, -fx, -fy, at);
        }
    }
}

const emptyWork = () => ({ nodes: [], units: [], lambda: 0, live: false });

// One step of every rope in ropes, in that order: call it before Box2D's step. g: the world's gravity as px a step²
// ({ x, y }); passes: times all the ropes are gone over.
export function stepPulleys(ropes, g, passes = PASSES) {
    gravity.x = g.x;
    gravity.y = g.y;
    units.length = 0;
    unitOf.clear();
    // The units: every loose thing a rope pulls, with the loose wheels pinned to it
    for (let r = 0; r < ropes.length; r++) {
        const rope = ropes[r];
        for (let i = 0; i < rope.wheels.length; i++) {
            const w = rope.wheels[i];
            const owner = ownerOfWheel(w);
            if (!owner) continue;
            const u = unitFor(owner);
            if (owner !== w.body && !u.wheels.includes(w.body)) u.wheels.push(w.body);
        }
        if (isLoose(rope.a.body)) unitFor(rope.a.body);
        if (isLoose(rope.b.body)) unitFor(rope.b.body);
    }
    for (let i = 0; i < units.length; i++) settleUnit(units[i]);
    while (ropeWork.length < ropes.length) ropeWork.push(emptyWork());
    for (let r = 0; r < ropes.length; r++) {
        ropes[r].lambda = 0;
        ropeWork[r].lambda = 0;
        ropeWork[r].live = prepareRope(ropes[r], ropeWork[r]);
    }
    for (let pass = 0; pass < passes; pass++) {
        for (let r = 0; r < ropes.length; r++) {
            const work = ropeWork[r];
            if (!work.live) continue;
            const rope = ropes[r];
            let cdot = 0, k = 0;
            for (let i = 0; i < work.units.length; i++) {
                const e = work.units[i];
                const u = e.unit;
                cdot += u.s * (e.G.x * (u.vx + u.ax) + e.G.y * (u.vy + u.ay) + e.A * (u.w + u.aw));
                k += u.s * u.s * ((e.G.x * e.G.x + e.G.y * e.G.y) / u.mass + (u.inertia === Infinity ? 0 : (e.A * e.A) / u.inertia));
            }
            if (!(k > 0)) continue;
            // Taut: stop growing and take back a fifth of the overshoot. Slack: only what would overshoot.
            const bias = rope.C > 0 ? TAKE_BACK * rope.C : rope.C;
            let total = work.lambda - (cdot + bias) / k;
            if (total > 0) total = 0;
            const d = total - work.lambda;
            work.lambda = total;
            rope.lambda = total;
            if (d !== 0) give(work, d);
        }
    }
}

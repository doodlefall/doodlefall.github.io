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
// impulse in mass·px a step, 0 or below), active (how many of its wheels it touched). Optional: limit, the pull (as
// an impulse a step, above 0) past which it snaps (Breakable, stage 3: stepPulleys returns it, and it gives nothing).
// The laser and blasts ask where a rope's path is with ropeCrossing and ropeNearest, which use only + − × / and
// Math.sqrt as the pull does.
import { addForce } from './forces.js';

export const PASSES = 2; // times every rope is gone over a step, so a second rope on a body sees what the first did
const TAKE_BACK = 0.2; // of what a taut rope has overshot, taken back each step...
const TAKE_BACK_MOST = 3; // ...px a step at most: a rope left far too long reels in, it doesn't fling its load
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

// The rope's shape now, as the solver sees it: its touched nodes ([tie a, wheels, tie b], each { x, y, r (signed
// radius), wheel }), its strands ({ ux, uy, nx, ny, len }), each touched wheel's wrap (rad) and its length; null while
// one of its bodies is out of the world. Only + − × / and Math.sqrt (and angleOf): what decides that a rope snaps
// (stage 3: the laser, blasts) reads this, and the level AI replays those on other devices.
function ropeShape(rope) {
    const nodes = [];
    if (!readNodes(rope, nodes)) return null;
    dropLifted(nodes);
    const path = tracePath(nodes, { strands: [], wraps: [], length: 0 });
    return { nodes, strands: path.strands, wraps: path.wraps, length: path.length };
}

// Where strand k of shape leaves its first node and meets its second
function strandEnds(shape, k) {
    const s = shape.strands[k], p = shape.nodes[k], q = shape.nodes[k + 1];
    return { x0: p.x - p.r * s.nx, y0: p.y - p.r * s.ny, x1: q.x - q.r * s.nx, y1: q.y - q.r * s.ny };
}

// How far round touched wheel k of shape (its node k) the point (x, y) on its rim is from where the rope meets it,
// the way the rope goes: in [WRAP_FROM, WRAP_FROM + 2π). The rope's direction where it runs over (x, y) is the
// rim's tangent there, read the way tracePath reads a wrap.
function turnTo(shape, k, x, y) {
    const node = shape.nodes[k];
    const a = shape.strands[k - 1];
    // (the rope at a point X of the rim: X = centre − r·n, n its normal, its direction (n.y, −n.x))
    const nx = (node.x - x) / node.r, ny = (node.y - y) / node.r;
    const ux = ny, uy = -nx;
    const side = node.r < 0 ? -1 : 1;
    let turn = angleOf(side * (a.ux * uy - a.uy * ux), a.ux * ux + a.uy * uy);
    if (turn < WRAP_FROM) turn += TWO_PI;
    return turn;
}

// Where segment p–q first crosses the rope's path (a strand, or the arc round a wheel it touches): { x, y, t (0 to 1
// along p–q), s (px along the rope from tie a) }, or null if it doesn't (or a body of the rope is out of the world).
// Only + − × / and Math.sqrt (and angleOf): the laser's beam decides with it.
export function ropeCrossing(rope, p, q) {
    const shape = ropeShape(rope);
    if (!shape) return null;
    const dx = q.x - p.x, dy = q.y - p.y;
    let best = null;
    let along = 0;
    const keep = (t, x, y, s) => {
        if (!best || t < best.t) best = { x, y, t, s };
    };
    const ns = shape.strands.length;
    for (let k = 0; k < ns; k++) {
        const e = strandEnds(shape, k);
        const rx = e.x1 - e.x0, ry = e.y1 - e.y0;
        const den = dx * ry - dy * rx;
        if (den !== 0) {
            const wx = e.x0 - p.x, wy = e.y0 - p.y;
            const t = (wx * ry - wy * rx) / den; // along p–q
            const u = (wx * dy - wy * dx) / den; // along the strand
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) keep(t, e.x0 + rx * u, e.y0 + ry * u, along + shape.strands[k].len * u);
        }
        along += shape.strands[k].len;
        if (k + 1 >= ns) break;
        // The arc round the wheel at node k + 1: where p–q crosses its rim, if that is on the arc
        const node = shape.nodes[k + 1];
        const R = node.r < 0 ? -node.r : node.r;
        const wrap = shape.wraps[k];
        const fx = p.x - node.x, fy = p.y - node.y;
        const A = dx * dx + dy * dy;
        const B = fx * dx + fy * dy;
        const Cc = fx * fx + fy * fy - R * R;
        const disc = B * B - A * Cc;
        if (A > 0 && disc >= 0 && wrap > 0) {
            const root = Math.sqrt(disc);
            for (const t of [(-B - root) / A, (-B + root) / A]) {
                if (t < 0 || t > 1) continue;
                const x = p.x + dx * t, y = p.y + dy * t;
                const turn = turnTo(shape, k + 1, x, y);
                if (turn >= 0 && turn <= wrap) keep(t, x, y, along + R * turn);
            }
        }
        along += R * wrap;
    }
    return best;
}

// The nearest point of the rope's path (strands and arcs) to point p: { d (px from p), x, y, s (px along the rope from
// tie a) }, or null while a body of the rope is out of the world. Only + − × / and Math.sqrt (and angleOf): a blast
// decides with it.
export function ropeNearest(rope, p) {
    const shape = ropeShape(rope);
    if (!shape) return null;
    let best = null;
    let along = 0;
    const keep = (d, x, y, s) => {
        if (!best || d < best.d) best = { d, x, y, s };
    };
    const ns = shape.strands.length;
    for (let k = 0; k < ns; k++) {
        const e = strandEnds(shape, k);
        const ex = e.x1 - e.x0, ey = e.y1 - e.y0;
        const l2 = ex * ex + ey * ey;
        let u = l2 > 0 ? ((p.x - e.x0) * ex + (p.y - e.y0) * ey) / l2 : 0;
        if (u < 0) u = 0;
        else if (u > 1) u = 1;
        const x = e.x0 + ex * u, y = e.y0 + ey * u;
        const ox = x - p.x, oy = y - p.y;
        keep(Math.sqrt(ox * ox + oy * oy), x, y, along + shape.strands[k].len * u);
        along += shape.strands[k].len;
        if (k + 1 >= ns) break;
        // The arc: the rim's nearest point to p, if the arc runs over it (its ends are the strands' ends, above)
        const node = shape.nodes[k + 1];
        const R = node.r < 0 ? -node.r : node.r;
        const wrap = shape.wraps[k];
        const cx = p.x - node.x, cy = p.y - node.y;
        const D = Math.sqrt(cx * cx + cy * cy);
        if (D > 0 && wrap > 0) {
            const x = node.x + (cx * R) / D, y = node.y + (cy * R) / D;
            const turn = turnTo(shape, k + 1, x, y);
            if (turn >= 0 && turn <= wrap) keep(D > R ? D - R : R - D, x, y, along + R * turn);
        }
        along += R * wrap;
    }
    return best;
}

// ---- Points along the rope (stage 4: fire) ----------------------------------------------------------------
// The cosine and sine of φ (|φ| up to about 2π) with + − × / only: an eighth of it by the series (to the 17th power,
// the next term under 1e-17 for |φ/8| ≤ 0.8), then doubled three times
const trig = { c: 1, s: 0 };
function cosSin(phi) {
    const h = phi / 8;
    const x = h * h;
    // sin h = h (1 − x/(2·3) (1 − x/(4·5) (...)))
    let s = 1;
    s = 1 - (x * s) / (16 * 17);
    s = 1 - (x * s) / (14 * 15);
    s = 1 - (x * s) / (12 * 13);
    s = 1 - (x * s) / (10 * 11);
    s = 1 - (x * s) / (8 * 9);
    s = 1 - (x * s) / (6 * 7);
    s = 1 - (x * s) / (4 * 5);
    s = 1 - (x * s) / (2 * 3);
    s *= h;
    let c = 1;
    c = 1 - (x * c) / (15 * 16);
    c = 1 - (x * c) / (13 * 14);
    c = 1 - (x * c) / (11 * 12);
    c = 1 - (x * c) / (9 * 10);
    c = 1 - (x * c) / (7 * 8);
    c = 1 - (x * c) / (5 * 6);
    c = 1 - (x * c) / (3 * 4);
    c = 1 - (x * c) / (1 * 2);
    for (let k = 0; k < 3; k++) {
        const s2 = 2 * s * c;
        c = c * c - s * s;
        s = s2;
    }
    trig.c = c;
    trig.s = s;
    return trig;
}

// The rope's shape now ({ nodes, strands, wraps, length }: ropeShape), or null while a body of it is out of the world
export function ropeShapeOf(rope) {
    return ropeShape(rope);
}

// The point s px along a shape from tie a, and the rope's direction there, towards tie b: into out { x, y, ux, uy }.
// s is held to [0, length]. Only + − × / and Math.sqrt: fire on a rope (physics/rope-fire.js) decides with it.
export function shapePointAt(shape, s, out) {
    if (s < 0) s = 0;
    let along = 0;
    const ns = shape.strands.length;
    for (let k = 0; k < ns; k++) {
        const st = shape.strands[k];
        const e = strandEnds(shape, k);
        if (s <= along + st.len || k + 1 >= ns) {
            const u = st.len > 0 ? (s - along) / st.len : 0;
            const v = u < 0 ? 0 : u > 1 ? 1 : u;
            out.x = e.x0 + (e.x1 - e.x0) * v;
            out.y = e.y0 + (e.y1 - e.y0) * v;
            out.ux = st.ux;
            out.uy = st.uy;
            return out;
        }
        along += st.len;
        const node = shape.nodes[k + 1];
        const R = node.r < 0 ? -node.r : node.r;
        const arc = R * shape.wraps[k];
        if (s <= along + arc) {
            // From where the rope meets the rim (centre − r·n of strand k), round by s / R the way it goes
            const side = node.r < 0 ? -1 : 1;
            const mx = -node.r * st.nx, my = -node.r * st.ny;
            const t = cosSin((side * (s - along)) / R);
            const rx = mx * t.c - my * t.s, ry = mx * t.s + my * t.c;
            out.x = node.x + rx;
            out.y = node.y + ry;
            // (the rope at X = centre − r·n runs along (n.y, −n.x))
            const nx = -rx / node.r, ny = -ry / node.r;
            out.ux = ny;
            out.uy = -nx;
            return out;
        }
        along += arc;
    }
    out.x = shape.nodes[0].x;
    out.y = shape.nodes[0].y;
    out.ux = 1;
    out.uy = 0;
    return out;
}

// The rope's path now, for drawing and the lab: { length, points: [{ x, y }] (the ties and the tangent points,
// in order along the rope), wheels: [{ index, x, y, r, from, wrap }] (each touched wheel: where the rope meets its
// rim, as an angle in the screen's frame that only drawing may read, and how far round it goes) }, or null while
// one of its bodies is out of the world. Drawing may use Math.atan2 here: it changes nothing that moves.
export function ropePath(rope) {
    const shape = ropeShape(rope);
    if (!shape) return null;
    const nodes = shape.nodes;
    const points = [{ x: nodes[0].x, y: nodes[0].y }];
    const wheels = [];
    for (let k = 1; k < nodes.length; k++) {
        const s = shape.strands[k - 1], p = nodes[k - 1], q = nodes[k];
        if (k > 1) points.push({ x: p.x - p.r * s.nx, y: p.y - p.r * s.ny });
        points.push({ x: q.x - q.r * s.nx, y: q.y - q.r * s.ny });
        if (k < nodes.length - 1) {
            wheels.push({
                index: q.wheel, x: q.x, y: q.y, r: Math.abs(q.r),
                from: Math.atan2(-q.r * s.ny, -q.r * s.nx), wrap: shape.wraps[k - 1], side: q.r < 0 ? -1 : 1
            });
        }
    }
    return { length: shape.length, points, wheels };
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

// The forces the step's pulls give, kept until the ropes are solved and given then, in the order they were made (so
// the bodies' sums are the same to the bit as when each was given at once): a rope that snaps by its own pull is
// solved again without it, and gives nothing. Flat: body, fx, fy, at (or null), x, y.
const owed = [];
const at = { x: 0, y: 0 };

function owe(body, fx, fy, atX, atY, hasAt) {
    owed.push(body, fx, fy, hasAt, atX, atY);
}

function payOwed() {
    for (let i = 0; i < owed.length; i += 6) {
        if (owed[i + 3]) {
            at.x = owed[i + 4];
            at.y = owed[i + 5];
            addForce(owed[i], owed[i + 1], owed[i + 2], at);
        } else {
            addForce(owed[i], owed[i + 1], owed[i + 2]);
        }
    }
    owed.length = 0;
}

// Gives impulse d along the rope's pulls: the units' speeds in the solver, and the forces to the bodies. Each node's
// impulse goes to the unit's body at the node (a wheel's through its pin), and then each wheel of the unit takes
// back from that body what moves it with the rest, so the body and its wheels leave at one speed.
function give(work, d) {
    for (let i = 0; i < work.nodes.length; i++) {
        const n = work.nodes[i];
        owe(n.unit.owner, (d * n.gx) / STEP_MS2, (d * n.gy) / STEP_MS2, n.x, n.y, true);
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
            owe(W, fx, fy, 0, 0, false);
            owe(u.owner, -fx, -fy, W.position.x, W.position.y, true);
        }
    }
}

const emptyWork = () => ({ nodes: [], units: [], lambda: 0, live: false });

// One step of every rope in ropes, in that order: call it before Box2D's step. g: the world's gravity as px a step²
// ({ x, y }); passes: times all the ropes are gone over.
// A rope with a limit (rope.limit > 0, an impulse a step: stage 3's Breakable) whose pull this step comes to more
// than it snaps: the step is solved again without it (and without any other rope that then pulls past its own), so it
// gives nothing. Returns the ropes that snapped, in the order given (empty: the same array each time).
const none = [];
export function stepPulleys(ropes, g, passes = PASSES) {
    owed.length = 0;
    solve(ropes, g, passes);
    let snapped = none;
    let left = ropes;
    for (;;) {
        let over = null;
        for (let r = 0; r < left.length; r++) {
            const rope = left[r];
            if (rope.limit > 0 && -rope.lambda > rope.limit) (over || (over = [])).push(rope);
        }
        if (!over) break;
        snapped = snapped === none ? over : snapped.concat(over);
        left = left.filter(rope => !over.includes(rope));
        owed.length = 0;
        solve(left, g, passes);
    }
    payOwed();
    return snapped;
}

function solve(ropes, g, passes) {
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
            const back = TAKE_BACK * rope.C;
            const bias = rope.C > 0 ? (back > TAKE_BACK_MOST ? TAKE_BACK_MOST : back) : rope.C;
            let total = work.lambda - (cdot + bias) / k;
            if (total > 0) total = 0;
            const d = total - work.lambda;
            work.lambda = total;
            rope.lambda = total;
            if (d !== 0) give(work, d);
        }
    }
}

// Drawing pulleys (docs/pulleys.md, section 6): the rope as straight strands and the arcs round its wheels, from the
// solver's own geometry (physics/pulleys.js ropePath), a slack rope sagging in its lowest strand; and a wheel's look,
// a grooved rim, spokes and a hub, the spokes turned by the rope that runs over it. Drawing writes nothing: how far a
// wheel has turned is worked out from the rope each time it is drawn (physics/pulley-joints.js wheelTurn). A rope that
// snapped (the laser, a blast, its own pull) leaves two ends that fall away and fade (drawSnappedRopes).
import { ctx } from '../core/canvas.js';
import { engine } from '../core/engine.js';
import { pulleyPath, snappedRopes, wheelTurn } from '../physics/pulley-joints.js';
import { ropePath } from '../physics/pulleys.js';

const TAU = Math.PI * 2;
const ROPE = '#e7d9b0';
const BREAKABLE_ROPE = '#fda4af'; // (a Breakable rope: rose, as a Breakable rod is)
const ROPE_EDGE = 'rgba(41,37,36,0.85)';
const SAG_MOST = 160; // px a slack strand hangs at most
const SPOKES = 5;
const SNAP_MS = 1000; // a snapped rope's ends fade out over this...
const SWING_MS = 450; // ...and swing from the way they ran to hanging down over this

// The strand the slack hangs in: the lowest (its middle furthest along gravity), and how it bows: a curve as long as
// the strand and the slack, hanging across it towards gravity's side (or to one side, along a strand gravity runs down)
function sagOf(path, slack) {
    const g = engine.gravity;
    let gx = g.x, gy = g.y;
    const gl = Math.hypot(gx, gy);
    if (gl > 1e-9) {
        gx /= gl;
        gy /= gl;
    } else {
        gx = 0;
        gy = 1;
    }
    const pts = path.points;
    let best = -1, low = -Infinity;
    for (let k = 0; k + 1 < pts.length; k += 2) {
        const m = ((pts[k].x + pts[k + 1].x) / 2) * gx + ((pts[k].y + pts[k + 1].y) / 2) * gy;
        if (m > low) {
            low = m;
            best = k;
        }
    }
    if (best < 0) return null;
    const a = pts[best], b = pts[best + 1];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) return null;
    // A shallow curve of depth d is longer than its chord by about 8d² / 3L
    const depth = Math.min(SAG_MOST, Math.sqrt((3 * L * slack) / 8));
    const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
    let across = nx * gx + ny * gy;
    if (Math.abs(across) < 0.2) across = across < 0 ? -0.2 : 0.2;
    const s = across < 0 ? -1 : 1;
    return { strand: best, cx: (a.x + b.x) / 2 + nx * s * 2 * depth, cy: (a.y + b.y) / 2 + ny * s * 2 * depth };
}

function tracePath(path, sag) {
    const pts = path.points;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 0; k + 1 < pts.length; k += 2) {
        const b = pts[k + 1];
        if (sag && sag.strand === k) ctx.quadraticCurveTo(sag.cx, sag.cy, b.x, b.y);
        else ctx.lineTo(b.x, b.y);
        const w = path.wheels[k / 2];
        if (w) {
            const end = w.from + w.side * w.wrap;
            ctx.arc(w.x, w.y, w.r, w.from, end, w.side < 0);
        }
    }
}

// Rope c (a pulley joint), with its ties
export function drawPulleyRope(c, meta) {
    const path = pulleyPath(c);
    if (!path) return;
    const slack = c.length - path.length;
    const sag = slack > 0.5 ? sagOf(path, slack) : null;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    tracePath(path, sag);
    ctx.strokeStyle = ROPE_EDGE;
    ctx.lineWidth = 4;
    ctx.stroke();
    const cord = meta.color || (meta.breakLoad ? BREAKABLE_ROPE : ROPE);
    ctx.strokeStyle = cord;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // The ties: a knot on a body, a peg in the world
    const pts = path.points;
    for (const [p, body] of [[pts[0], c.bodyA], [pts[pts.length - 1], c.bodyB]]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, body ? 3 : 3.5, 0, TAU);
        ctx.fillStyle = body ? cord : '#64748b';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = ROPE_EDGE;
        ctx.stroke();
    }
    ctx.restore();
}

// ---- A snapped rope's ends ------------------------------------------------------------------------------------
// Each half hangs from its tie, or from the last wheel it still runs over, and swings down from the way it ran when it
// snapped, fading. The tie rides on its body; the part from the tie over the wheels is the solver's own path, and when
// the tied body has pulled more of it over the last wheel than there was, the rope runs off that wheel. Drawing only:
// what it keeps (h.tail, a wheel run off) is in the drawing's own list (physics/pulley-joints.js snappedRopes).

function gravityDir() {
    const g = engine.gravity;
    const gl = Math.hypot(g.x, g.y);
    return gl > 1e-9 ? { x: g.x / gl, y: g.y / gl } : { x: 0, y: 1 };
}

const inWorld = b => !!b && !!b._b2 && !(b.customMeta && b.customMeta.consumed);

function tiePoint(h) {
    if (!h.body) return { x: h.lx, y: h.ly };
    const cs = Math.cos(h.body.angle), sn = Math.sin(h.body.angle);
    return { x: h.body.position.x + h.lx * cs - h.ly * sn, y: h.body.position.y + h.lx * sn + h.ly * cs };
}

// Half h of a snapped rope, e of the way through its swing (0 to 1), into the current path (not stroked)
function traceHalf(h, e, down) {
    if (h.body && !inWorld(h.body)) return false;
    const tie = tiePoint(h);
    // The wheels it still runs over: those still in the world, up to the first that is gone
    let n = 0;
    while (n < h.wheels.length && inWorld(h.wheels[n].body)) n++;
    if (n < h.wheels.length) h.wheels.length = n;
    // It swings from the way it ran to hanging down, the short way round (or h.turn's way, if it ran nearly straight up)
    const from = Math.atan2(h.dy, h.dx);
    let swing = Math.atan2(down.y, down.x) - from;
    while (swing > Math.PI) swing -= TAU;
    while (swing <= -Math.PI) swing += TAU;
    if (Math.abs(swing) > 2.6 && Math.sign(swing) !== h.turn) swing -= Math.sign(swing) * TAU;
    const dir = { x: Math.cos(from + swing * e), y: Math.sin(from + swing * e) };
    const bend = { x: Math.cos(from + swing * e * 0.6), y: Math.sin(from + swing * e * 0.6) };
    for (;;) {
        let pivot = tie, path = null, tail = h.length;
        if (h.wheels.length > 0) {
            const last = h.wheels[h.wheels.length - 1];
            pivot = { x: last.body.position.x + last.x, y: last.body.position.y + last.y };
            const reach = h.tail === undefined ? 0 : h.tail;
            const end = { x: pivot.x + dir.x * Math.max(4, reach), y: pivot.y + dir.y * Math.max(4, reach) };
            path = ropePath({
                a: { body: null, x: tie.x, y: tie.y }, b: { body: null, x: end.x, y: end.y },
                wheels: h.wheels.map(w => ({ body: w.body, side: w.side, on: null })), length: 0
            });
            if (!path) return false;
            const pts = path.points;
            const lastLen = Math.hypot(pts[pts.length - 1].x - pts[pts.length - 2].x, pts[pts.length - 1].y - pts[pts.length - 2].y);
            const draped = path.length - lastLen;
            if (draped >= h.length) {
                // The tied body has pulled all of it over the last wheel: it runs off that wheel
                h.wheels.pop();
                h.tail = undefined;
                continue;
            }
            tail = h.length - draped;
            if (h.tail === undefined) {
                h.tail = tail;
                continue; // (once more, now that the tail's length is known)
            }
            h.tail = tail;
            pivot = pts[pts.length - 2];
        }
        // The draped part: from the tie over the wheels, as the solver's path has it
        ctx.moveTo(tie.x, tie.y);
        if (path) {
            const pts = path.points;
            for (let k = 0; k + 1 < pts.length; k += 2) {
                if (k > 0) ctx.lineTo(pts[k].x, pts[k].y);
                if (k + 2 < pts.length) {
                    ctx.lineTo(pts[k + 1].x, pts[k + 1].y);
                    const w = path.wheels[k / 2];
                    if (w) ctx.arc(w.x, w.y, w.r, w.from, w.from + w.side * w.wrap, w.side < 0);
                }
            }
            ctx.moveTo(pivot.x, pivot.y);
        }
        // The loose tail, swinging down
        const L = Math.min(tail, 600);
        ctx.quadraticCurveTo(pivot.x + bend.x * L * 0.5, pivot.y + bend.y * L * 0.5, pivot.x + dir.x * L * 0.92, pivot.y + dir.y * L * 0.92);
        return true;
    }
}

// The ends of the ropes snapped lately (render/constraints.js, after the ropes)
export function drawSnappedRopes() {
    if (snappedRopes.length === 0) return;
    const now = performance.now();
    const down = gravityDir();
    let keep = 0;
    for (let i = 0; i < snappedRopes.length; i++) {
        const snap = snappedRopes[i];
        const age = now - snap.born;
        if (age >= SNAP_MS || age < 0) continue;
        snappedRopes[keep++] = snap;
        const k = Math.min(1, age / SWING_MS);
        const e = 1 - (1 - k) * (1 - k);
        const fade = 1 - (age / SNAP_MS) * (age / SNAP_MS);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = fade;
        ctx.beginPath();
        const any = traceHalf(snap.a, e, down) | traceHalf(snap.b, e, down);
        if (any) {
            ctx.strokeStyle = ROPE_EDGE;
            ctx.lineWidth = 4;
            ctx.stroke();
            ctx.strokeStyle = snap.color || ROPE;
            ctx.lineWidth = 2.2;
            ctx.stroke();
        }
        ctx.restore();
    }
    snappedRopes.length = keep;
}

// The Pulley tool's rope while it is dragged (tools/pulley.js pulleyPreview): taut over the wheels crossed so far,
// or, before it crosses one, a dashed line from where it was pressed. Faint, as the other tools' ghosts are.
export function drawRopePreview(preview) {
    if (!preview) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (preview.path) {
        tracePath(preview.path, null);
        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = ROPE_EDGE;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = ROPE;
        ctx.lineWidth = 2.2;
        ctx.stroke();
    } else {
        ctx.beginPath();
        ctx.moveTo(preview.from.x, preview.from.y);
        ctx.lineTo(preview.to.x, preview.to.y);
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = 'rgba(231,217,176,0.7)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.arc(preview.from.x, preview.from.y, preview.from.body ? 3 : 3.5, 0, TAU);
    ctx.fillStyle = preview.from.body ? ROPE : '#64748b';
    ctx.fill();
    ctx.restore();
}

// A pulley wheel (customMeta.pulleyWheel): a dark grooved rim, a grey face, spokes turned by the rope and a hub. A
// fixed one has a dashed ring round it, as the game's other fixed toys do.
export function drawPulleyWheel(b) {
    const r = b.circleRadius;
    const turn = b.angle + wheelTurn(b);
    ctx.save();
    ctx.translate(b.position.x, b.position.y);
    // The rim and its groove
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.6, 0, TAU);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    // The face
    const face = Math.max(3, r - 4);
    ctx.beginPath();
    ctx.arc(0, 0, face, 0, TAU);
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    // The spokes
    ctx.rotate(turn);
    const hub = Math.max(2.5, r * 0.28);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.strokeStyle = '#475569';
    ctx.beginPath();
    for (let k = 0; k < SPOKES; k++) {
        const a = (k * TAU) / SPOKES;
        ctx.moveTo(Math.cos(a) * hub, Math.sin(a) * hub);
        ctx.lineTo(Math.cos(a) * (face - 1), Math.sin(a) * (face - 1));
    }
    ctx.stroke();
    // The hub
    ctx.beginPath();
    ctx.arc(0, 0, hub, 0, TAU);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#475569';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1, hub * 0.35), 0, TAU);
    ctx.fillStyle = '#334155';
    ctx.fill();
    if (b.isStatic) {
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, r + 1.5, 0, TAU);
        ctx.stroke();
    }
    ctx.restore();
}

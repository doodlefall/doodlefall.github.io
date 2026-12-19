// The laser cutter: drag a line and let go. The beam cuts everything it goes all the way through in two along the
// line, and snaps the ropes, rods and springs it crosses (a pulley's rope where it crosses its path; the beam passes
// a pulley's wheel, as it passes a magnet or a fan: swap.js workable). A jelly it goes all the way through comes apart into two
// jellies, the springs across the beam snapped. A thing the beam only reaches part way into stays whole.
// The cut is clean and straight: the pieces are the body's own parts cut along the beam, a kerf apart, and a stroke
// is cut into shorter strokes with flat ends. The fresh edges glow for a moment (render/laser.js) and are hot: the
// heat goes into the cells along them (physics/grid.js), short of what would light the thing. A balloon pops.
// One cut is one undo step; Rewind takes the pieces back as it does any cut piece (derived, wasConsumed).
import { playHiss, playSlideNote } from '../audio/audio.js';
import { Composite, Constraint, world, worldRemove } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
import { breakDebris, clipHalf, polyArea } from '../physics/fracture.js';
import { addHeatAt } from '../physics/grid.js';
import { splitJelly } from '../physics/jelly.js';
import { isPulley } from '../physics/joint-bodies.js';
import { noteSnapped, ropeCrossingOf, wakeRope } from '../physics/pulley-joints.js';
import { kindOf } from '../matter/registry.js';
import { MATERIALS, popBalloon } from '../physics/materials.js';
import { burstSparks } from '../toys/common.js';
import { groupTouching, solidFromPolys, strokePiece, worldStrokePoints } from '../toys/wells.js';
import { distToSegment, newRecord, pushRecord, retire, swapBody, toLocal, workable } from './swap.js';

const MIN_BEAM = 10; // px: a shorter drag fires nothing
const KERF = 1; // px: the beam takes this much off each side of the line, so the pieces don't touch
const MIN_PART = 2; // px²: a cut part smaller than this goes up in smoke
const MIN_PIECE = 8; // px²: so does a piece
const MIN_RUN = 3; // px: and a piece of a stroke shorter than this
const HEAT_GAP = 8; // px between the spots heated along a cut edge
const COLD_HEAT = 0.65; // how hot the edge of a thing that doesn't burn gets (about 650 °C: metal glows dull red)
const SHORT_OF_LIGHTING = 0.8; // a thing that burns: this share of its lighting point, so it scorches but doesn't light

export const BEAM_LIFE = 1; // a fired beam's flash fades from this...
export const beams = []; // { a, b, life, hits }: beams fired lately, for drawing
export const glowing = new Map(); // body -> { edges: [[x0, y0, x1, y1], ...] in its own frame, life }

// The beam as a line: from a along (ux, uy) for len px; its normal (nx, ny), and c = a·n
function beamOf(a, b) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    return { a, b, len, ux, uy, nx: -uy, ny: ux, c: a.x * -uy + a.y * ux };
}

const cross = (ax, ay, bx, by) => ax * by - ay * bx;

// Where the beam crosses segment p-q: t along the beam, s along p-q (0 to 1), and the sine and cosine of the angle
// between them; null when they don't cross (or run side by side)
function hitSegment(beam, p, q) {
    const rx = q.x - p.x;
    const ry = q.y - p.y;
    const rl = Math.hypot(rx, ry);
    const den = cross(beam.ux, beam.uy, rx, ry);
    if (rl < 1e-6 || Math.abs(den) < 1e-9 * rl) return null;
    const wx = p.x - beam.a.x;
    const wy = p.y - beam.a.y;
    const t = cross(wx, wy, rx, ry) / den;
    const s = cross(wx, wy, beam.ux, beam.uy) / den;
    if (s < 0 || s > 1 || t < 0 || t > beam.len) return null;
    return { t, s, sin: den / rl, cos: (beam.ux * rx + beam.uy * ry) / rl };
}

// Where the beam's line runs through convex poly, [t0, t1] along the beam; null if the line misses it
function chordOf(poly, beam) {
    let t0 = Infinity;
    let t1 = -Infinity;
    let below = false;
    let above = false;
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        const dp = p.x * beam.nx + p.y * beam.ny - beam.c;
        const dq = q.x * beam.nx + q.y * beam.ny - beam.c;
        if (dp < -0.01) below = true;
        else if (dp > 0.01) above = true;
        if ((dp <= 0) === (dq <= 0)) continue;
        const k = dp / (dp - dq);
        const t = (p.x + (q.x - p.x) * k - beam.a.x) * beam.ux + (p.y + (q.y - p.y) * k - beam.a.y) * beam.uy;
        t0 = Math.min(t0, t);
        t1 = Math.max(t1, t);
    }
    return below && above && t0 <= t1 ? [t0, t1] : null;
}

function boundsMeet(b, beam) {
    const { min, max } = b.bounds;
    return Math.max(beam.a.x, beam.b.x) >= min.x && Math.min(beam.a.x, beam.b.x) <= max.x
        && Math.max(beam.a.y, beam.b.y) >= min.y && Math.min(beam.a.y, beam.b.y) <= max.y;
}

// ---- Cutting a body made of convex parts ---------------------------------------------------------------------------
// Each part the beam goes right through is cut in two, a kerf apart; parts it misses stay whole. The parts that still
// touch make one piece each. A part the beam ends inside leaves the body whole (it would only be slit), and so does a
// cut that leaves it in one piece. Returns { pieces, edges }, edges the cut edges in the world, or null.
function cutParts(b, beam) {
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    const polys = [];
    let cut = false;
    for (const part of parts) {
        const poly = part.vertices.map(v => ({ x: v.x, y: v.y }));
        const chord = chordOf(poly, beam);
        if (!chord || chord[1] < 0 || chord[0] > beam.len) {
            polys.push(poly);
            continue;
        }
        if (chord[0] < -1 || chord[1] > beam.len + 1) return null;
        cut = true;
        for (const side of [1, -1]) {
            const half = clipHalf(poly, beam.nx * side, beam.ny * side, beam.c * side - KERF);
            if (half.length >= 3 && polyArea(half) > MIN_PART) polys.push(half);
        }
    }
    if (!cut) return null;
    const groups = groupTouching(polys).filter(g => g.reduce((sum, p) => sum + polyArea(p), 0) > MIN_PIECE);
    if (groups.length < 2) return null;
    const pieces = groups.map(group => {
        const piece = solidFromPolys(group, b);
        const meta = piece.customMeta;
        // Drawn as its parts, with straight edges (render/materials.js traceRough), in its own frame
        meta.rough = group.map(poly => poly.map(p => ({ x: p.x - piece.position.x, y: p.y - piece.position.y })));
        if (b.isStatic && group.length === 1) meta.cutOutline = true; // (a hole bites it as one shape: toys/wells.js)
        delete meta.cellShape;
        return piece;
    });
    // The cut edges: the pieces' edges along either side of the kerf
    const edges = [];
    for (const group of groups) {
        for (const poly of group) {
            for (let i = 0; i < poly.length; i++) {
                const p = poly[i];
                const q = poly[(i + 1) % poly.length];
                const dp = p.x * beam.nx + p.y * beam.ny - beam.c;
                const dq = q.x * beam.nx + q.y * beam.ny - beam.c;
                if (Math.abs(Math.abs(dp) - KERF) < 0.05 && Math.abs(Math.abs(dq) - KERF) < 0.05 && dp * dq > 0) edges.push([p, q]);
            }
        }
    }
    return { pieces, edges };
}

// ---- Cutting a drawn stroke ----------------------------------------------------------------------------------------
// Cut where the beam crosses its middle line, into shorter strokes of the same thickness with flat ends there. Each
// end is cut back far enough that the two don't overlap, the slanted the beam, the further. A crossing the beam ends
// inside is left alone. Returns { pieces, edges } or null.
function polylineSpan(pts, L, u, v) {
    const at = d => {
        let i = 0;
        while (i < L.length - 2 && L[i + 1] < d) i++;
        const seg = L[i + 1] - L[i] || 1;
        const k = Math.max(0, Math.min(1, (d - L[i]) / seg));
        return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
    };
    const run = [at(u)];
    for (let i = 1; i < pts.length - 1; i++) if (L[i] > u && L[i] < v) run.push(pts[i]);
    run.push(at(v));
    return run;
}

function cutStroke(b, beam) {
    const meta = b.customMeta;
    const t = meta.thickness || 10;
    const pts = worldStrokePoints(b);
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = L[L.length - 1];
    const cuts = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const hit = hitSegment(beam, pts[i], pts[i + 1]);
        if (!hit || (hit.s === 1 && i < pts.length - 2)) continue; // (a crossing on a corner counts once)
        const sin = Math.max(0.25, Math.abs(hit.sin));
        const half = t / 2 / sin; // how much of the beam the stroke's thickness takes up
        if (hit.t < half - 1 || hit.t > beam.len - half + 1) continue;
        const back = 0.075 * t + 1.5 + (t / 2) * Math.min(2, Math.abs(hit.cos) / sin); // (its parts reach past its ends)
        cuts.push({ at: L[i] + hit.s * (L[i + 1] - L[i]), back });
    }
    if (cuts.length === 0) return null;
    cuts.sort((p, q) => p.at - q.at);
    const spans = [];
    let from = 0;
    for (const c of cuts) {
        spans.push([from, c.at - c.back]);
        from = c.at + c.back;
    }
    spans.push([from, total]);
    const was = meta.frayed || [false, false];
    const pieces = [];
    const edges = [];
    for (const [u, v] of spans) {
        if (v - u < MIN_RUN) continue;
        const run = polylineSpan(pts, L, u, v);
        const fromStart = u <= 0;
        const toEnd = v >= total;
        const piece = strokePiece(b, run, fromStart, toEnd);
        if (!piece) continue;
        piece.customMeta.frayed = [fromStart ? was[0] : 'cut', toEnd ? was[1] : 'cut']; // (flat: render/materials.js)
        pieces.push(piece);
        // Its flat ends are the cut edges, straight across it
        for (const [end, prev, isCut] of [[run[0], run[1], !fromStart], [run[run.length - 1], run[run.length - 2], !toEnd]]) {
            if (!isCut) continue;
            const len = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
            const nx = (-(end.y - prev.y) / len) * (t / 2);
            const ny = ((end.x - prev.x) / len) * (t / 2);
            edges.push([{ x: end.x + nx, y: end.y + ny }, { x: end.x - nx, y: end.y - ny }]);
        }
    }
    return { pieces, edges };
}

// ---- The cut edges: hot, and glowing for a moment ------------------------------------------------------------------
// The edges that are piece's own: those that lie along its outline (a stroke: within its half-thickness)
function edgesOf(piece, edges) {
    const meta = piece.customMeta;
    const reach = meta.isStroke ? (meta.thickness || 10) / 2 + 1 : 0.5;
    const parts = piece.parts.length > 1 ? piece.parts.slice(1) : [piece];
    const mid = ([p, q]) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    return edges.filter(e => {
        const m = mid(e);
        if (meta.isStroke) {
            const pts = worldStrokePoints(piece);
            for (let i = 0; i < pts.length - 1; i++) if (distToSegment(m, pts[i], pts[i + 1]) <= reach) return true;
            return false;
        }
        return parts.some(part => part.vertices.some((v, i) => distToSegment(m, v, part.vertices[(i + 1) % part.vertices.length]) <= reach));
    });
}

// Heat a piece's cut edges (the drill's rim too: tools/drill.js)
export function scorch(piece, edges) {
    const meta = piece.customMeta;
    const mat = meta.material && MATERIALS[meta.material];
    if (!mat) return;
    const limit = mat.ignite ? mat.ignite * SHORT_OF_LIGHTING : COLD_HEAT;
    for (const [p, q] of edges) {
        const n = Math.max(1, Math.round(Math.hypot(q.x - p.x, q.y - p.y) / HEAT_GAP));
        for (let k = 0; k <= n; k++) {
            addHeatAt(piece, p.x + ((q.x - p.x) * k) / n, p.y + ((q.y - p.y) * k) / n, limit, limit);
        }
    }
}

// Let these edges of piece (in the world) glow white-hot and cool (render/laser.js)
export function glowEdges(piece, edges) {
    glowing.set(piece, { edges: edges.map(([q, r]) => { const s = toLocal(piece, q); const e = toLocal(piece, r); return [s.x, s.y, e.x, e.y]; }), life: 1 });
}

// ---- Firing --------------------------------------------------------------------------------------------------------
// The ropes, rods and springs the beam crosses snap (not a jelly's own springs, nor a car's axles)
function cutJoints(beam, rec, hits) {
    const beads = new Set(state.jellyGroups.flatMap(g => g.nodes));
    const own = body => body && (beads.has(body) || (body.customMeta && body.customMeta.car));
    for (const c of Composite.allConstraints(world)) {
        if (own(c.bodyA) || own(c.bodyB)) continue;
        if (isPulley(c)) {
            // A pulley's rope snaps where the beam crosses its path, a strand or the arc round a wheel (decided with
            // + − × / and Math.sqrt only: the level AI replays shots on other devices). Its wheels it leaves whole.
            const cut = ropeCrossingOf(c, beam.a, beam.b);
            if (!cut) continue;
            noteSnapped(c, cut.s);
            worldRemove(c);
            wakeRope(c);
            retire(rec.madeJoints, rec.lostJoints, c);
            hits.push({ x: cut.x, y: cut.y });
            burstSparks(cut.x, cut.y, 5, ['#fecaca', '#fde68a'], 2.5);
            continue;
        }
        const p = Constraint.pointAWorld(c);
        const q = Constraint.pointBWorld(c);
        if (Math.hypot(q.x - p.x, q.y - p.y) < 1) continue; // (a pin: a point, nothing to cross)
        const hit = hitSegment(beam, p, q);
        if (!hit) continue;
        worldRemove(c);
        if (c.bodyA) wakeBody(c.bodyA);
        if (c.bodyB) wakeBody(c.bodyB);
        retire(rec.madeJoints, rec.lostJoints, c);
        const at = { x: p.x + (q.x - p.x) * hit.s, y: p.y + (q.y - p.y) * hit.s };
        hits.push(at);
        burstSparks(at.x, at.y, 5, ['#fecaca', '#fde68a'], 2.5);
    }
}

// A jelly the beam goes right through: the springs it crosses snap and the jelly falls into the jellies on either
// side (physics/jelly.js splitJelly). One the beam only cuts into, or that would leave a sliver too small to be a
// jelly, stays whole, its springs too.
function cutJellies(beam, rec, hits) {
    const springs = Composite.allConstraints(world);
    for (const jg of state.jellyGroups.slice()) {
        if (state.challenge && jg.nodes.some(n => n.customMeta && n.customMeta.levelLocked)) continue;
        if (!jg.nodes.some(n => boundsMeet(n, beam))) continue;
        const own = new Set(jg.nodes);
        const snapped = new Map(); // spring -> where the beam crosses it
        for (const c of springs) {
            if (!own.has(c.bodyA) || !own.has(c.bodyB)) continue;
            const p = Constraint.pointAWorld(c);
            const q = Constraint.pointBWorld(c);
            const hit = hitSegment(beam, p, q);
            if (hit) snapped.set(c, { t: hit.t, at: { x: p.x + (q.x - p.x) * hit.s, y: p.y + (q.y - p.y) * hit.s } });
        }
        if (snapped.size === 0) continue;
        const pieces = splitJelly(jg, new Set(snapped.keys()));
        if (!pieces) continue;
        for (const c of snapped.keys()) {
            worldRemove(c);
            retire(rec.madeJoints, rec.lostJoints, c);
        }
        state.jellyGroups.splice(state.jellyGroups.indexOf(jg), 1, ...pieces);
        retire(rec.madeJellies, rec.lostJellies, jg);
        pieces.forEach(g => rec.madeJellies.add(g));
        jg.nodes.forEach(wakeBody);
        // Sparks, and a splash of the jelly, where the beam went in and out
        const cuts = [...snapped.values()].sort((p, q) => p.t - q.t);
        for (const { at } of [cuts[0], cuts[cuts.length - 1]]) {
            hits.push(at);
            burstSparks(at.x, at.y, 6, [jg.color, '#fecaca', '#ffffff'], 3);
        }
    }
}

function cutBody(b, beam, rec, hits) {
    const meta = b.customMeta;
    if (kindOf(meta.material).struck === 'pops') {
        // A balloon doesn't come apart: it pops
        if ((b.parts.length > 1 ? b.parts.slice(1) : [b]).some(part => {
            const chord = chordOf(part.vertices, beam);
            return chord && chord[1] >= 0 && chord[0] <= beam.len;
        })) popBalloon(b);
        return;
    }
    const res = meta.isStroke && meta.localPoints && meta.localPoints.length >= 2 ? cutStroke(b, beam) : cutParts(b, beam);
    if (!res) return;
    const { pieces, edges } = res;
    swapBody(b, pieces, rec);
    pieces.forEach(p => {
        const own = edgesOf(p, edges);
        if (own.length === 0) return;
        scorch(p, own);
        glowEdges(p, own);
    });
    // Sparks and the material's own dust where the beam went in and out
    const name = meta.material || 'plain';
    for (const [p, q] of edges) {
        const at = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        hits.push(at);
        breakDebris(name, at, meta.color || '#a78bfa', null, 0.25);
    }
    if (edges.length > 0) {
        const from = edges.reduce((best, [p]) => ((p.x - beam.a.x) * beam.ux + (p.y - beam.a.y) * beam.uy < best.t
            ? { t: (p.x - beam.a.x) * beam.ux + (p.y - beam.a.y) * beam.uy, p } : best), { t: Infinity, p: null }).p;
        burstSparks(from.x, from.y, 8, ['#fecaca', '#f87171', '#fde68a', '#ffffff'], 3.5);
    }
}

// Fire the laser along each of these [from, to] segments (one per kaleidoscope copy), as one undo step. Returns how
// many things it cut or snapped.
export function fireLaser(segments) {
    const rec = newRecord();
    let fired = false;
    for (const [a, b] of segments) {
        if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_BEAM) continue;
        fired = true;
        const beam = beamOf(a, b);
        const hits = [];
        cutJoints(beam, rec, hits);
        cutJellies(beam, rec, hits);
        for (const body of Composite.allBodies(world)) {
            if (workable(body) && boundsMeet(body, beam)) cutBody(body, beam, rec, hits);
        }
        beams.push({ a: { ...a }, b: { ...b }, life: BEAM_LIFE, hits });
    }
    if (!fired) return 0;
    playSlideNote('E6', 0.22, 0.16, 0.45, 1);
    if (!pushRecord(rec)) return 0;
    playHiss();
    return rec.gone.length + rec.lostJoints.length + rec.lostJellies.length;
}

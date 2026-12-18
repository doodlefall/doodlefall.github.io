// The drill: click to bore a round hole through whatever is there, as big as the brush. A hole inside a shape makes
// a ring; one at its edge, a round notch; one through a drawn line cuts it there. Fixed walls stay fixed. The hole's
// rim is drawn round (the piece keeps its outline, as a shape a black hole bit does: toys/wells.js), glows a moment
// and is hot, as a cut edge is (tools/laser.js). One hole is one undo step (tools/swap.js).
import { playBurst, playFxNote } from '../audio/audio.js';
import { Composite, world } from '../core/engine.js';
import { breakDebris, polyArea } from '../physics/fracture.js';
import { popBalloon } from '../physics/materials.js';
import { SURFACE, biteOut, trianglesOf } from '../terrain/clip.js';
import { burstSparks } from '../toys/common.js';
import { groupTouching, solidFromPolys, strokeLeftovers } from '../toys/wells.js';
import { kindOf } from '../matter/registry.js';
import { glowEdges, scorch } from './laser.js';
import { distToBody, newRecord, pushRecord, swapBody, toLocal, workable } from './swap.js';

const MIN_PIECE = 12; // px²: a smaller piece left is drilled away

export const holes = []; // { x, y, r, life }: holes drilled lately (render/workshop.js draws the swarf ring)

export function drillRadius(brush) {
    return Math.max(5, brush * 0.8);
}

// b's outlines in the world: the one it keeps (a shape drilled, cut or bitten before), or its parts
function outlinesOf(b) {
    const meta = b.customMeta;
    if (meta.cutOutline && meta.rough) {
        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        return meta.rough.map(poly => poly.map(p => ({ x: b.position.x + p.x * cos - p.y * sin, y: b.position.y + p.x * sin + p.y * cos })));
    }
    return (b.parts.length > 1 ? b.parts.slice(1) : [b]).map(part => part.vertices.map(v => ({ x: v.x, y: v.y })));
}

// The pieces left of a shape with the disc taken out, or null when the disc misses it or the cut can't be made
function drillShape(b, c, r) {
    const left = [];
    let changed = false;
    for (const outline of outlinesOf(b)) {
        const res = biteOut(outline.map(v => ({ x: v.x, y: v.y, f: SURFACE })), c.x, c.y, r);
        if (!res) return null;
        if (res.changed) changed = true;
        left.push(...res.polys.map(poly => poly.map(v => ({ x: v.x, y: v.y }))));
    }
    if (!changed) return null;
    const pieces = [];
    for (const group of groupTouching(left)) {
        if (group.reduce((sum, p) => sum + polyArea(p), 0) < MIN_PIECE) continue;
        const triangles = [];
        for (const poly of group) {
            const t = trianglesOf(poly);
            if (!t) return null;
            triangles.push(...t);
        }
        if (triangles.length === 0) continue;
        const piece = solidFromPolys(triangles, b);
        const meta = piece.customMeta;
        meta.rough = group.map(poly => poly.map(p => toLocal(piece, p)));
        meta.cutOutline = true; // (drilled again, it is drilled as this outline)
        delete meta.cellShape;
        pieces.push(piece);
    }
    return pieces;
}

// The rim: the pieces' edges along the hole
function rimOf(piece, c, r) {
    const out = [];
    const cos = Math.cos(piece.angle);
    const sin = Math.sin(piece.angle);
    const meta = piece.customMeta;
    if (meta.isStroke) {
        // A drawn line's flat ends where the drill went through
        const pts = meta.localPoints;
        const t = meta.thickness || 10;
        const ends = [[pts[0], pts[1], meta.frayed && meta.frayed[0] === 'cut'], [pts[pts.length - 1], pts[pts.length - 2], meta.frayed && meta.frayed[1] === 'cut']];
        for (const [end, prev, cut] of ends) {
            if (!cut) continue;
            const len = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
            const nx = (-(end.y - prev.y) / len) * (t / 2);
            const ny = ((end.x - prev.x) / len) * (t / 2);
            const w = q => ({ x: piece.position.x + q.x * cos - q.y * sin, y: piece.position.y + q.x * sin + q.y * cos });
            out.push([w({ x: end.x + nx, y: end.y + ny }), w({ x: end.x - nx, y: end.y - ny })]);
        }
        return out;
    }
    for (const poly of meta.rough || []) {
        for (let i = 0; i < poly.length; i++) {
            const p = poly[i];
            const q = poly[(i + 1) % poly.length];
            const mx = piece.position.x + ((p.x + q.x) / 2) * cos - ((p.y + q.y) / 2) * sin;
            const my = piece.position.y + ((p.x + q.x) / 2) * sin + ((p.y + q.y) / 2) * cos;
            if (Math.abs(Math.hypot(mx - c.x, my - c.y) - r) > 1.5) continue;
            out.push([
                { x: piece.position.x + p.x * cos - p.y * sin, y: piece.position.y + p.x * sin + p.y * cos },
                { x: piece.position.x + q.x * cos - q.y * sin, y: piece.position.y + q.x * sin + q.y * cos }
            ]);
        }
    }
    return out;
}

function drillBody(b, c, r, rec) {
    const meta = b.customMeta;
    if (kindOf(meta.material).struck === 'pops') { // (balloons)
        popBalloon(b);
        return true;
    }
    let pieces;
    if (meta.isStroke && meta.localPoints && meta.localPoints.length >= 2) {
        // A line is cut through where the drill meets its middle (strokeLeftovers takes off half its thickness more)
        const t = meta.thickness || 10;
        pieces = strokeLeftovers(b, c, r - t / 2);
        if (!pieces) return false;
        const was = meta.frayed || [false, false];
        pieces.forEach(p => { p.customMeta.frayed = p.customMeta.frayed.map((f, i) => (f === true && !was[i] ? 'cut' : f)); });
    } else {
        pieces = drillShape(b, c, r);
        if (!pieces) return false;
    }
    swapBody(b, pieces, rec);
    for (const p of pieces) {
        const rim = rimOf(p, c, r);
        if (rim.length === 0) continue;
        scorch(p, rim);
        glowEdges(p, rim);
    }
    breakDebris(meta.material || 'plain', c, meta.color || '#a78bfa', null, 0.5);
    return true;
}

// Drill a hole at each of these points (one per kaleidoscope copy), radius r, as one undo step
export function drillAt(points, r) {
    const rec = newRecord();
    let any = false;
    for (const c of points) {
        let here = false;
        for (const b of Composite.allBodies(world)) {
            if (!workable(b) || b.bounds.max.x < c.x - r || b.bounds.min.x > c.x + r || b.bounds.max.y < c.y - r || b.bounds.min.y > c.y + r) continue;
            if (distToBody(b, c) > r) continue;
            here = drillBody(b, c, r, rec) || here;
        }
        holes.push({ x: c.x, y: c.y, r, life: 1 });
        if (here) burstSparks(c.x, c.y, 8, ['#fde68a', '#fb923c', '#e5e7eb'], 3);
        any = any || here;
    }
    playFxNote(any ? 'D6' : 'A5', 0.25, 60);
    if (any) playBurst('crack');
    pushRecord(rec);
    return any;
}

// Ground with bites taken out of it. A stretch of ground is a fixed stroke along the surface, with earth
// drawn under it down to the bottom of the world: nothing but the stroke is really there. Once a black
// hole that eats ground (toys/holes/ground.js) has bitten into a stretch, its earth is kept as a polygon
// instead (clip.js), and fixed strokes run along every wall of that polygon: what is left of the surface,
// and the walls of the crater, cave or tunnel that was dug. A tunnel through a hill splits the polygon in
// two, the floor and the roof, each with its own.
//
// Each stroke runs along surface only, or along a dug wall only (customMeta.terrain.dug: true). Of the
// strokes along one polygon, one carries it, as customMeta.terrain:
//     fill: true
//     outline: [x, y, f, x, y, f, ...]   its corners in the world as they were when it was made (f: clip.js)
//     line: [x, y, x, y, ...]            the surface as it was before the first bite (the layers drawn
//                                        in the earth follow it)
//     at: [x, y]                         where that stroke was then, so the outline moves with it
//     piece: n                           the same number on every stroke along this polygon
// The others have fill: false and the same piece. render/terrain.js fills the earth from the outline and
// draws each stroke as what it is: grass, sand or road, or the bare wall of a dig.
import { Composite, world } from '../core/engine.js';
import { WORLD } from '../core/view.js';
import { createStrokeRigidBody } from '../physics/factories.js';
import { pieceMeta } from '../physics/fracture.js';
import { GROUND_EPSILON } from './build.js';
import { DUG, INSIDE, SURFACE, areaOf, biteOut, gapToEarth, shapeMinusDisc, wallsOf } from './clip.js';
import { applySurface } from './surfaces.js';

export const EARTH_BOTTOM = WORLD.h + 10; // how far down the earth is drawn (as render/terrain.js fills it)
const MAX_RUN = 24; // corners in one stroke: a stroke keeps at most 29, and thins them out past that
const LOST_EARTH = 600; // px²: a bigger piece of earth is never dropped for want of a wall to carry it
// Earth too small to be left behind: its strokes are 26 px thick, so a smaller scrap or a thinner sliver
// would be all stroke, a tuft of grass hanging in the air
const EARTH_SCRAP = { area: 900, width: 9 };

function terrainOf(b) {
    const meta = b.customMeta;
    return meta && meta.isStroke && meta.terrain ? meta.terrain : null;
}

// Ground with earth under it, or a stroke along the outline of ground that was bitten into
export function isGround(b) {
    const t = terrainOf(b);
    return !!(t && (t.fill || t.piece));
}

function toWorld(b, p) {
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    return { x: b.position.x + p.x * cos - p.y * sin, y: b.position.y + p.x * sin + p.y * cos };
}

const round2 = v => Math.round(v * 100) / 100;

// A ground stroke's own line in the world, left to right
function surfaceOf(b) {
    const pts = b.customMeta.localPoints.map(p => toWorld(b, p));
    if (pts[0].x > pts[pts.length - 1].x) pts.reverse();
    return pts;
}

// The earth under whole ground, as render/terrain.js fills it: from the surface line down to the bottom of
// the world (or to a tunnel's ceiling), a pixel wider at each end
function wholeEarth(b, t) {
    const pts = surfaceOf(b);
    const first = pts[0];
    const last = pts[pts.length - 1];
    const poly = [{ x: first.x - 1, y: first.y, f: INSIDE }];
    pts.forEach((p, i) => poly.push({ x: p.x, y: p.y, f: i < pts.length - 1 ? SURFACE : INSIDE }));
    poly.push({ x: last.x + 1, y: last.y, f: INSIDE });
    if (t.below) {
        const below = t.below.map(p => toWorld(b, p));
        poly.push({ x: below[0].x + 1, y: below[0].y, f: INSIDE }, { x: below[1].x - 1, y: below[1].y, f: INSIDE });
    } else {
        poly.push({ x: last.x + 1, y: EARTH_BOTTOM, f: INSIDE }, { x: first.x - 1, y: EARTH_BOTTOM, f: INSIDE });
    }
    return poly;
}

// A kept outline, where the stroke that carries it is now
function keptEarth(b, t) {
    const o = t.outline;
    const at = t.at || [b.position.x, b.position.y];
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const poly = [];
    for (let i = 0; i + 2 < o.length; i += 3) {
        const dx = o[i] - at[0];
        const dy = o[i + 1] - at[1];
        poly.push({ x: b.position.x + dx * cos - dy * sin, y: b.position.y + dx * sin + dy * cos, f: o[i + 2] });
    }
    return poly;
}

const earths = new WeakMap(); // body -> its earth, worked out once for where the body is

// The earth a ground body carries: { poly, minX, maxX, minY, maxY, half }, or null when it carries none.
// poly: the polygon in the world (clip.js); half: half the thickness of the strokes along it.
export function earthOf(b) {
    const t = terrainOf(b);
    const meta = b.customMeta;
    if (!t || !t.fill || !meta.localPoints || meta.localPoints.length < 2) return null;
    const hit = earths.get(b);
    if (hit && hit.x === b.position.x && hit.y === b.position.y && hit.angle === b.angle && hit.outline === t.outline) return hit;
    const poly = Array.isArray(t.outline) && t.outline.length >= 9 ? keptEarth(b, t) : wholeEarth(b, t);
    const earth = {
        x: b.position.x, y: b.position.y, angle: b.angle, outline: t.outline, poly, half: (meta.thickness || 26) / 2,
        minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity
    };
    for (const p of poly) {
        if (p.x < earth.minX) earth.minX = p.x;
        if (p.x > earth.maxX) earth.maxX = p.x;
        if (p.y < earth.minY) earth.minY = p.y;
        if (p.y > earth.maxY) earth.maxY = p.y;
    }
    earths.set(b, earth);
    return earth;
}

// How far a point is from the earth a ground body carries: 0 inside it, Infinity when it is further than
// pad (or the body carries no earth)
export function earthGap(b, x, y, pad) {
    const e = earthOf(b);
    if (!e) return Infinity;
    const far = pad + e.half;
    if (x < e.minX - far || x > e.maxX + far || y < e.minY - far || y > e.maxY + far) return Infinity;
    const gap = gapToEarth(e.poly, x, y, e.half);
    return gap > pad ? Infinity : gap;
}

// The surface of bitten ground as it was before the first bite, in the world: null on whole ground
export function firstSurfaceOf(b) {
    const t = terrainOf(b);
    if (!t || !Array.isArray(t.line)) return null;
    const at = t.at || [b.position.x, b.position.y];
    const line = [];
    for (let i = 0; i + 1 < t.line.length; i += 2) {
        line.push({ x: t.line[i] + b.position.x - at[0], y: t.line[i + 1] + b.position.y - at[1] });
    }
    return line;
}

// The shadowed back wall of a tunnel a ground body carries (terrain.hollow), as polygons in the world.
// It is one list of points on ground as built, and a list of such lists once a hole has bitten into it.
export function hollowsOf(b) {
    const t = terrainOf(b);
    if (!t || !Array.isArray(t.hollow) || t.hollow.length === 0) return [];
    const polys = Array.isArray(t.hollow[0]) ? t.hollow : [t.hollow];
    return polys.map(poly => poly.map(p => toWorld(b, p)));
}

let lastPiece = 0;

function newPiece(all) {
    for (let i = 0; i < all.length; i++) {
        const t = terrainOf(all[i]);
        if (t && t.piece > lastPiece) lastPiece = t.piece;
    }
    return ++lastPiece;
}

function longestEdge(poly) {
    let best = 0;
    let most = -1;
    for (let i = 0; i < poly.length; i++) {
        const q = poly[(i + 1) % poly.length];
        const len = Math.hypot(q.x - poly[i].x, q.y - poly[i].y);
        if (len > most) {
            most = len;
            best = i;
        }
    }
    return best;
}

// The one of these bodies nearest to a point (by its bounds: near enough to tell neighbours apart)
function nearestTo(bodies, p) {
    let best = bodies[0];
    let least = Infinity;
    for (const o of bodies) {
        const dx = Math.max(o.bounds.min.x - p.x, 0, p.x - o.bounds.max.x);
        const dy = Math.max(o.bounds.min.y - p.y, 0, p.y - o.bounds.max.y);
        if (dx * dx + dy * dy < least) {
            least = dx * dx + dy * dy;
            best = o;
        }
    }
    return best;
}

// Fixed strokes along the walls of one polygon of earth, made of what the strokes they replace (olds: the
// one that carried the earth first) were made of. The first stroke of the longest wall carries the
// polygon; line: the surface before the first bite. [] when no stroke could be made.
function strokesAlong(poly, olds, piece, line) {
    const meta = olds[0].customMeta;
    const bodies = [];
    let carrier = null;
    let longest = 0;
    const walls = [];
    wallsOf(poly, SURFACE).forEach(wall => walls.push({ wall, dug: false }));
    wallsOf(poly, DUG).forEach(wall => walls.push({ wall, dug: true }));
    for (const { wall, dug } of walls) {
        const count = Math.ceil((wall.length - 1) / (MAX_RUN - 1));
        const per = Math.ceil((wall.length - 1) / count);
        let first = null;
        let length = 0;
        for (let i = 1; i < wall.length; i++) length += Math.hypot(wall[i].x - wall[i - 1].x, wall[i].y - wall[i - 1].y);
        for (let s = 0; s < wall.length - 1; s += per) {
            const run = wall.slice(s, s + per + 1).map(v => ({ x: v.x, y: v.y }));
            const body = createStrokeRigidBody(run, meta.thickness || 26, meta.color, true, GROUND_EPSILON);
            if (!body) continue;
            // The same surface, and the heat and flags of the old stroke that lay nearest (ground stays
            // hot where lava lies on it); making a fixed body resets its grip and bounce, and so does a
            // surface: what the old one had (the Select tool may have changed it) is put back
            const from = nearestTo(olds, run[run.length >> 1]);
            body.customMeta = { ...pieceMeta(from), ...body.customMeta, terrain: dug ? { fill: false, piece, dug } : { fill: false, piece } };
            applySurface(body, meta.terrain.surface);
            body.friction = from.friction;
            body.frictionStatic = from.frictionStatic;
            body.restitution = from.restitution;
            bodies.push(body);
            if (!first) first = body;
        }
        if (first && length > longest) {
            longest = length;
            carrier = first;
        }
    }
    if (carrier) {
        const t = carrier.customMeta.terrain;
        t.fill = true;
        t.outline = poly.flatMap(v => [v.x, v.y, v.f]);
        t.line = line;
        t.at = [carrier.position.x, carrier.position.y];
    }
    return bodies;
}

// Takes a disc (centre x, y, radius r) out of the earth that ground body b belongs to. Returns
//     { pieces, gone, area }   the fixed strokes along what is left, the bodies they replace (b and every
//                              other stroke along the same polygon) and the px² of earth eaten
//     { orphan: true }         b is a stroke along bitten ground whose earth is gone (erased): it is
//                              just a stroke now
//     null                     the disc doesn't reach the earth, or the cut can't be made
// Nothing in the world is changed: the caller swaps the bodies.
export function digGround(b, x, y, r) {
    const t = terrainOf(b);
    if (!t) return null;
    const all = Composite.allBodies(world);
    let carrier = b;
    let gone = [b];
    if (t.piece) {
        gone = all.filter(o => {
            const ot = terrainOf(o);
            return ot && ot.piece === t.piece && !o.customMeta.consumed;
        });
        carrier = gone.find(o => o.customMeta.terrain.fill && o.customMeta.terrain.outline) || null;
        if (!carrier) return { orphan: true };
    }
    const earth = earthOf(carrier);
    if (!earth) return null;
    const res = biteOut(earth.poly, x, y, r, EARTH_SCRAP);
    if (!res || !res.changed) return null;
    const pieces = [];
    let left = 0;
    let firstCarrier = null;
    const line = (firstSurfaceOf(carrier) || surfaceOf(carrier)).flatMap(p => [round2(p.x), round2(p.y)]);
    const olds = [carrier, ...gone.filter(o => o !== carrier)];
    for (const poly of res.polys) {
        const piece = newPiece(all);
        let bodies = strokesAlong(poly, olds, piece, line);
        if (bodies.length === 0) {
            // Earth with no wall of its own (it lies between cuts through the earth): small, it goes with
            // the bite; big, its longest side is made a wall, so that there is a stroke to carry it
            if (areaOf(poly) < LOST_EARTH) continue;
            poly[longestEdge(poly)].f = DUG;
            bodies = strokesAlong(poly, olds, piece, line);
            if (bodies.length === 0) continue;
        }
        left += areaOf(poly);
        pieces.push(...bodies);
        if (!firstCarrier) firstCarrier = bodies.find(o => o.customMeta.terrain.fill);
    }
    // A tunnel's shadowed back wall loses the bite too, and goes on with the first piece
    const hollows = hollowsOf(carrier);
    if (hollows.length > 0 && firstCarrier) {
        const kept = [];
        hollows.forEach(poly => kept.push(...(shapeMinusDisc(poly, x, y, r) || [poly])));
        const at = firstCarrier.position;
        if (kept.length > 0) firstCarrier.customMeta.terrain.hollow = kept.map(poly => poly.map(p => ({ x: p.x - at.x, y: p.y - at.y })));
    }
    return { pieces, gone, area: Math.max(0, areaOf(earth.poly) - left) };
}

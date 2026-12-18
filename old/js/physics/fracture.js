// Breaking bodies into pieces, each material its own way, and giving the broken edges a rough outline.
//
// Patterns (all pieces are convex, so the physics engine takes them as they are):
//   radial: glass. Cracks run out from where it was hit, and rings cut the wedges into shards.
//   cells:  stone, ice, coal. Irregular chunks around random seeds (a Voronoi split of the outline).
//   grain:  wood. Long splinters along the grain, snapped across at a slant.
//   tear:   metal, rubber and paper. One or two clean tears across the pull.
// Broken edges are drawn rough (render/materials.js): the outline is roughened inwards only, so what is
// drawn stays inside the body that collides.
import { playFxNote } from '../audio/audio.js';
import { Body, Composite, REALISTIC_DENSITY, world, worldAdd } from '../core/engine.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { consumeBodies } from '../toys/common.js';
import { eachContact } from './contacts.js';
import { pointInConvex } from './geometry.js';
import { applyMaterial, materialOf } from './materials.js';

// ---- Convex polygon helpers (polygons are lists of {x, y}) ----------------------------------------
// The part of poly with p·n <= c
export function clipHalf(poly, nx, ny, c) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const da = a.x * nx + a.y * ny - c;
        const db = b.x * nx + b.y * ny - c;
        if (da <= 0) out.push(a);
        if ((da <= 0) !== (db <= 0)) {
            const t = da / (da - db);
            out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
    }
    return tidy(out);
}

export function polyArea(poly) {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) / 2;
}

export function centroidOf(poly) {
    let x = 0, y = 0, a = 0;
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        const cross = p.x * q.y - q.x * p.y;
        a += cross;
        x += (p.x + q.x) * cross;
        y += (p.y + q.y) * cross;
    }
    if (Math.abs(a) < 1e-6) return { ...poly[0] };
    return { x: x / (3 * a), y: y / (3 * a) };
}

function tidy(poly) {
    const out = [];
    poly.forEach(p => {
        const last = out[out.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.05) out.push(p);
    });
    if (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= 0.05) out.pop();
    return out;
}

const MIN_PIECE = 10; // px²: smaller crumbs are dust, not pieces
const MIN_THICKNESS = 1.5; // px: thinner slivers are dust too (the solver can't push them out from under things)

// How thick a convex poly is, about: its area over its longest span
function thickness(poly) {
    let span = 0;
    for (let i = 0; i < poly.length; i++) {
        for (let j = i + 1; j < poly.length; j++) span = Math.max(span, Math.hypot(poly[i].x - poly[j].x, poly[i].y - poly[j].y));
    }
    return span > 0 ? polyArea(poly) / span : 0;
}

function keep(poly) {
    return poly.length >= 3 && polyArea(poly) > MIN_PIECE && thickness(poly) >= MIN_THICKNESS;
}

// A line {nx, ny, c}: the points with p·n = c. Splits poly into its two sides.
function split(poly, line) {
    return [clipHalf(poly, line.nx, line.ny, line.c), clipHalf(poly, -line.nx, -line.ny, -line.c)];
}

function lineThrough(p, dirX, dirY) {
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = -dirY / len;
    const ny = dirX / len;
    return { nx, ny, c: p.x * nx + p.y * ny };
}

// ---- Patterns ------------------------------------------------------------------------------------
// Each returns { polys, lines }: the pieces, and the crack lines (broken edges lie on them)

function radial(poly, at, rand, size) {
    const rays = Math.max(5, Math.min(10, Math.round(4 + size / 18)));
    const turn = rand() * Math.PI * 2;
    const lines = [];
    const angles = [];
    for (let i = 0; i < rays; i++) angles.push(turn + ((i + 0.25 + rand() * 0.5) / rays) * Math.PI * 2);
    let wedges = [];
    for (let i = 0; i < rays; i++) {
        const a0 = angles[i];
        const a1 = angles[(i + 1) % rays] + (i === rays - 1 ? Math.PI * 2 : 0);
        // The wedge between two rays from the impact point: left of ray 0 and right of ray 1
        const l0 = lineThrough(at, Math.cos(a0), Math.sin(a0));
        const l1 = lineThrough(at, Math.cos(a1), Math.sin(a1));
        lines.push(l0);
        let w = clipHalf(poly, -l0.nx, -l0.ny, -l0.c);
        w = clipHalf(w, l1.nx, l1.ny, l1.c);
        if (!keep(w)) continue;
        // A ring crack across the wedge, at a random distance: shards and trapezoids
        const mid = (a0 + a1) / 2;
        const reach = Math.max(...w.map(p => Math.hypot(p.x - at.x, p.y - at.y)));
        if (reach > 14) {
            const d = reach * (0.3 + rand() * 0.4);
            const ring = { nx: Math.cos(mid), ny: Math.sin(mid), c: (at.x + Math.cos(mid) * d) * Math.cos(mid) + (at.y + Math.sin(mid) * d) * Math.sin(mid) };
            lines.push(ring);
            wedges.push(...split(w, ring).filter(keep));
        } else {
            wedges.push(w);
        }
    }
    return { polys: wedges, lines };
}

export function cells(poly, rand, count) {
    const minX = Math.min(...poly.map(p => p.x));
    const maxX = Math.max(...poly.map(p => p.x));
    const minY = Math.min(...poly.map(p => p.y));
    const maxY = Math.max(...poly.map(p => p.y));
    const seeds = [];
    for (let tries = 0; seeds.length < count && tries < count * 12; tries++) {
        const p = { x: minX + rand() * (maxX - minX), y: minY + rand() * (maxY - minY) };
        if (pointInConvex(poly, p)) seeds.push(p);
    }
    if (seeds.length < 2) return { polys: [poly], lines: [] };
    const lines = [];
    const polys = seeds.map((s, i) => {
        let cell = poly;
        for (let j = 0; j < seeds.length && cell.length >= 3; j++) {
            if (j === i) continue;
            const o = seeds[j];
            const nx = o.x - s.x;
            const ny = o.y - s.y;
            const len = Math.hypot(nx, ny) || 1;
            const line = { nx: nx / len, ny: ny / len, c: ((s.x + o.x) / 2 * nx + (s.y + o.y) / 2 * ny) / len };
            if (i < j) lines.push(line);
            cell = clipHalf(cell, line.nx, line.ny, line.c);
        }
        return cell;
    }).filter(keep);
    return { polys, lines };
}

// Charred wood: checked into blocks along its cracks (render/char.js draws them so), a crack or two along the grain
// and checks across it, staggered from band to band like a brick wall. n: blocks, about
function checks(poly, axis, rand, n) {
    const ax = axis.x;
    const ay = axis.y;
    const nx = -ay;
    const ny = ax;
    const across = poly.map(p => p.x * nx + p.y * ny);
    const lo = Math.min(...across);
    const hi = Math.max(...across);
    const along = poly.map(p => p.x * ax + p.y * ay);
    const s0 = Math.min(...along);
    const s1 = Math.max(...along);
    // Bands along the grain: as many as keep blocks from being longer across than along, at most 3
    const span = hi - lo;
    const bands = Math.max(1, Math.min(3, n >= 4 ? Math.round(span / Math.max(8, (s1 - s0) / Math.ceil(n / 2))) : 1));
    const lines = [];
    let rest = [poly];
    for (let i = 1; i < bands; i++) {
        const line = { nx, ny, c: lo + ((i + (rand() - 0.5) * 0.5) / bands) * span };
        lines.push(line);
        rest = rest.flatMap(p => split(p, line)).filter(keep);
    }
    const per = Math.max(1, Math.round(n / bands));
    const pieces = [];
    rest.forEach((band, k) => {
        const len = (s1 - s0) / per;
        const shift = k % 2 ? len * (0.35 + rand() * 0.3) : 0; // (staggered)
        let parts = [band];
        for (let s = s0 + shift + len * (0.8 + rand() * 0.4); s < s1 - len * 0.3; s += len * (0.8 + rand() * 0.4)) {
            // A check across, a little askew
            const tilt = (rand() - 0.5) * 0.25;
            const c = centroidOf(band);
            const off = c.x * nx + c.y * ny;
            const line = lineThrough({ x: ax * s + nx * off, y: ay * s + ny * off }, nx + ax * tilt, ny + ay * tilt);
            lines.push(line);
            parts = parts.flatMap(p => split(p, line)).filter(keep);
        }
        pieces.push(...parts);
    });
    return { polys: pieces, lines };
}

function grain(poly, axis, rand) {
    // Strips along the grain, a few px wide, each snapped across at a slant
    const ax = axis.x;
    const ay = axis.y;
    const nx = -ay;
    const ny = ax;
    const across = poly.map(p => p.x * nx + p.y * ny);
    const lo = Math.min(...across);
    const hi = Math.max(...across);
    const strips = Math.max(2, Math.min(6, Math.round((hi - lo) / 7)));
    const lines = [];
    let rest = [poly];
    const cuts = [];
    for (let i = 1; i < strips; i++) cuts.push(lo + ((i + (rand() - 0.5) * 0.6) / strips) * (hi - lo));
    cuts.forEach(c => {
        const line = { nx, ny, c };
        lines.push(line);
        rest = rest.flatMap(p => split(p, line)).filter(keep);
    });
    const along = poly.map(p => p.x * ax + p.y * ay);
    const length = Math.max(...along) - Math.min(...along);
    const width = (hi - lo) / strips;
    const pieces = [];
    rest.forEach(strip => {
        if (length < width * 3) {
            pieces.push(strip);
            return;
        }
        // Snap the splinter somewhere along its length, slanting, so its ends come to a point
        const sAlong = strip.map(p => p.x * ax + p.y * ay);
        const s0 = Math.min(...sAlong);
        const s1 = Math.max(...sAlong);
        const at = s0 + (s1 - s0) * (0.3 + rand() * 0.4);
        const slant = (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.5);
        const c = centroidOf(strip);
        const offset = c.x * nx + c.y * ny;
        const p = { x: ax * at + nx * offset, y: ay * at + ny * offset };
        const line = lineThrough(p, nx + ax * slant, ny + ay * slant);
        lines.push(line);
        pieces.push(...split(strip, line).filter(keep));
    });
    return { polys: pieces, lines };
}

function tear(poly, pull, rand, count) {
    // Tears across the direction of the pull, jittered a little
    const along = poly.map(p => p.x * pull.x + p.y * pull.y);
    const lo = Math.min(...along);
    const hi = Math.max(...along);
    const lines = [];
    let pieces = [poly];
    for (let i = 1; i <= count; i++) {
        const t = lo + ((i + (rand() - 0.5) * 0.5) / (count + 1)) * (hi - lo);
        const tilt = (rand() - 0.5) * 0.6;
        const dir = { x: -pull.y + pull.x * tilt, y: pull.x + pull.y * tilt };
        const c = centroidOf(poly);
        const off = c.x * -pull.y + c.y * pull.x;
        const p = { x: pull.x * t + -pull.y * off, y: pull.y * t + pull.x * off };
        const line = lineThrough(p, dir.x, dir.y);
        lines.push(line);
        pieces = pieces.flatMap(q => split(q, line)).filter(keep);
    }
    return { polys: pieces, lines };
}

// How each material breaks, and how its broken edges look:
//   seg: the length of a rough step   amp: how deep the roughness goes   teeth: long teeth now and then
//   smooth: rounded instead of sharp
export const BREAK_STYLES = {
    glass: { pattern: 'radial', seg: 10, amp: 2.2, teeth: 0, smooth: false },
    ice: { pattern: 'cells', cell: 22, seg: 7, amp: 3, teeth: 0.15, smooth: false },
    stone: { pattern: 'cells', cell: 19, seg: 5, amp: 3.5, teeth: 0, smooth: true },
    coal: { pattern: 'cells', cell: 14, seg: 4, amp: 3, teeth: 0.1, smooth: true },
    charcoal: { pattern: 'cells', cell: 12, seg: 3, amp: 1.6, teeth: 0.2, smooth: false }, // crumbly, in cubes
    char: { pattern: 'checks', seg: 3, amp: 1.6, teeth: 0.2, smooth: false }, // charred wood: along its char cracks
    wood: { pattern: 'grain', seg: 3, amp: 1.2, teeth: 0.45, smooth: false },
    tnt: { pattern: 'grain', seg: 3, amp: 1.2, teeth: 0.45, smooth: false },
    metal: { pattern: 'tear', tears: 1, seg: 2.5, amp: 1.6, teeth: 0.1, smooth: false },
    rubber: { pattern: 'tear', tears: 1, seg: 5, amp: 1.8, teeth: 0, smooth: true },
    balloon: { pattern: 'tear', tears: 1, seg: 5, amp: 1.8, teeth: 0, smooth: true },
    paper: { pattern: 'tear', tears: 2, seg: 2.5, amp: 1.4, teeth: 0.35, smooth: true }, // soft, with frayed fibres
    plain: { pattern: 'cells', cell: 20, seg: 5, amp: 2.4, teeth: 0.1, smooth: false }
};

export function styleOf(b) {
    const name = b.customMeta && b.customMeta.material;
    return BREAK_STYLES[name] || BREAK_STYLES.plain;
}

// A small repeatable random sequence
export function rng(seed) {
    let s = (Math.floor(seed * 2654435761) >>> 0) || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 100000) / 100000;
    };
}

// The long axis of a body in the world: wood grain runs along it
export function longAxis(b) {
    const meta = b.customMeta || {};
    if (meta.width && meta.height && !meta.rough) {
        const a = meta.width >= meta.height ? b.angle : b.angle + Math.PI / 2;
        return { x: Math.cos(a), y: Math.sin(a) };
    }
    // Otherwise the direction its outline spreads furthest (the principal axis of its corners)
    const pts = (b.parts.length > 1 ? b.parts.slice(1) : [b]).flatMap(p => p.vertices);
    let xx = 0, yy = 0, xy = 0;
    pts.forEach(v => {
        const dx = v.x - b.position.x;
        const dy = v.y - b.position.y;
        xx += dx * dx;
        yy += dy * dy;
        xy += dx * dy;
    });
    const a = 0.5 * Math.atan2(2 * xy, xx - yy);
    return { x: Math.cos(a), y: Math.sin(a) };
}

// The pieces a body breaks into, in the world: { polys, lines }
// at: where the break starts (glass cracks run out from it); pull: the direction it is being pulled;
// count: for the cells pattern, about how many pieces in all (else by its size); style: break it another
// material's way (charred wood crumbles as charcoal does: burning.js)
export function breakPattern(b, at, pull, rand, count = 0, style = styleOf(b)) {
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    const out = { polys: [], lines: [] };
    const size = Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y);
    parts.forEach(part => {
        const poly = part.vertices.map(v => ({ x: v.x, y: v.y }));
        let res;
        if (style.pattern === 'radial') res = radial(poly, at, rand, size);
        else if (style.pattern === 'grain') res = grain(poly, longAxis(b), rand);
        else if (style.pattern === 'checks') res = checks(poly, longAxis(parts.length > 1 ? { parts: [part], vertices: part.vertices, position: part.position } : b), rand, count > 0 ? Math.max(1, Math.round((count * part.area) / b.area)) : 4);
        else if (style.pattern === 'tear') res = tear(poly, pull, rand, style.tears);
        else {
            const n = count > 0
                ? Math.max(1, Math.round((count * part.area) / b.area))
                : Math.max(2, Math.min(12, Math.round(polyArea(poly) / (style.cell * style.cell))));
            res = n > 1 ? cells(poly, rand, n) : { polys: [poly], lines: [] };
        }
        out.polys.push(...res.polys);
        out.lines.push(...res.lines);
    });
    return out;
}

// ---- Rough edges ---------------------------------------------------------------------------------
function onLine(p, q, lines) {
    return lines.some(l => Math.abs(p.x * l.nx + p.y * l.ny - l.c) < 0.6 && Math.abs(q.x * l.nx + q.y * l.ny - l.c) < 0.6);
}

// The outline of a piece with its broken edges roughened inwards. all: every edge is broken (pieces of
// pieces, whose old edges were broken too)
export function roughOutline(poly, lines, style, rand, all = false) {
    const c = centroidOf(poly);
    const out = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        out.push({ x: a.x, y: a.y });
        if (!all && !onLine(a, b, lines)) continue;
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const len = Math.hypot(ex, ey);
        const steps = Math.floor(len / style.seg);
        if (steps < 2) continue;
        // Inward normal, and no deeper than a third of the way to the middle
        let nx = -ey / len;
        let ny = ex / len;
        const mx = a.x + ex / 2;
        const my = a.y + ey / 2;
        if ((c.x - mx) * nx + (c.y - my) * ny < 0) {
            nx = -nx;
            ny = -ny;
        }
        const room = Math.max(0.5, Math.hypot(c.x - mx, c.y - my) * 0.33);
        let prev = 0;
        for (let k = 1; k < steps; k++) {
            const t = (k + (rand() - 0.5) * 0.6) / steps;
            let depth = rand() * style.amp;
            if (style.teeth && rand() < style.teeth) depth = style.amp * (1.8 + rand() * 1.6); // a splinter or chip
            if (style.smooth) depth = (depth + prev) / 2;
            prev = depth;
            depth = Math.min(depth, room);
            out.push({ x: a.x + ex * t + nx * depth, y: a.y + ey * t + ny * depth });
        }
    }
    return out;
}

// ---- Making the pieces ---------------------------------------------------------------------------
// Meta keys that describe the original body's shape: a piece has its own
const SHAPE_KEYS = ['shapeKind', 'width', 'height', 'radius', 'points', 'isStroke', 'localPoints', 'thickness', 'rough',
    'consumed', 'frayed', 'crackFlash'];

export function pieceMeta(from) {
    const meta = { ...(from.customMeta || {}) };
    SHAPE_KEYS.forEach(k => delete meta[k]);
    return meta;
}

// Rough outlines for a body made of these polys, kept in the body's own frame (it starts unturned)
export function attachRough(body, polys, lines, style, rand, all) {
    body.customMeta.rough = polys.map(poly => roughOutline(poly, lines, style, rand, all)
        .map(p => ({ x: p.x - body.position.x, y: p.y - body.position.y })));
    body.customMeta.crackFlash = 1;
}

// One loose body per piece, made of what b was made of, moving the way that part of b was moving; style: how its
// broken edges look
export function piecesOf(b, polys, lines, rand, style = styleOf(b)) {
    const mat = materialOf(b);
    const again = !!(b.customMeta && b.customMeta.rough);
    const gen = ((b.customMeta && b.customMeta.gen) || 0) + 1;
    return polys.map(poly => {
        const c = centroidOf(poly);
        const piece = Body.create({
            position: c,
            vertices: poly.map(v => ({ x: v.x, y: v.y })),
            friction: b.friction,
            frictionStatic: b.frictionStatic,
            restitution: b.restitution,
            frictionAir: b.frictionAir,
            collisionFilter: { ...b.collisionFilter }
        });
        piece.customMeta = { ...pieceMeta(b), gen, derived: true, wasConsumed: true };
        if (mat) {
            const color = piece.customMeta.color;
            applyMaterial(piece, b.customMeta.material);
            piece.customMeta.color = color;
        } else {
            Body.setDensity(piece, b.isStatic ? REALISTIC_DENSITY : b.density);
        }
        attachRough(piece, [poly], lines, style, rand, again);
        if (!b.isStatic) {
            const w = b.angularVelocity;
            Body.setVelocity(piece, {
                x: b.velocity.x - w * (c.y - b.position.y),
                y: b.velocity.y + w * (c.x - b.position.x)
            });
        }
        Body.setAngularVelocity(piece, (b.isStatic ? 0 : b.angularVelocity) + (rand() - 0.5) * 0.12);
        return piece;
    });
}


// ---- Breaking, with its debris and sound ---------------------------------------------------------
const MAX_DEBRIS = 700;

// What flies off when each material breaks: [colour, count, kind] where kind is spark (a short streak),
// bit (a fleck), puff (dust or vapour that spreads) or ember
const DEBRIS = {
    glass: [['#e0f2fe', 10, 'spark'], ['#ffffff', 8, 'bit'], ['#7dd3fc', 6, 'bit']],
    ice: [['#ffffff', 10, 'bit'], ['rgba(224,242,254,0.6)', 7, 'puff']],
    stone: [['rgba(168,162,158,0.5)', 9, 'puff'], ['#78716c', 10, 'bit'], ['#d6d3d1', 5, 'bit']],
    coal: [['rgba(28,25,23,0.6)', 9, 'puff'], ['#1c1917', 8, 'bit'], ['#fb923c', 6, 'ember']],
    charcoal: [['rgba(120,113,108,0.45)', 8, 'puff'], ['#27272a', 6, 'bit'], ['#f97316', 7, 'ember']],
    wood: [['#d97706', 10, 'spark'], ['#78350f', 8, 'bit'], ['rgba(214,211,209,0.35)', 3, 'puff']],
    tnt: [['#d97706', 8, 'spark'], ['#dc2626', 6, 'bit']],
    metal: [['#fde047', 12, 'spark'], ['#fb923c', 10, 'spark'], ['#e2e8f0', 4, 'bit']],
    rubber: [['#db2777', 8, 'bit'], ['rgba(24,24,27,0.4)', 3, 'puff']],
    balloon: [['#ffffff', 6, 'bit']],
    paper: [['#f3ecd8', 8, 'bit'], ['#d6d3d1', 4, 'bit']],
    plain: [['#ffffff', 6, 'spark'], [null, 10, 'bit']]
};
export const BREAK_NOTES = { // (the hammer plays them too: tools/hammer.js)
    glass: ['E6', 'B5'], ice: ['F5', 'C6'], stone: ['G2', 'D3'], coal: ['C3', 'G3'], charcoal: ['E3', 'B3'], wood: ['D3', 'A3'],
    tnt: ['D3', 'A3'], metal: ['A4', 'E5'], rubber: ['G3', 'C4'], balloon: ['A5', 'E6'], paper: ['E4', 'B4'], plain: ['C4', 'G4']
};

// Debris thrown out from pt; well: a black hole it spirals into
export function breakDebris(name, pt, color, well, scale = 1) {
    const list = DEBRIS[name] || DEBRIS.plain;
    const low = lowGraphics();
    list.forEach(([c, n, kind]) => {
        const count = Math.ceil(n * scale * (low ? 0.35 : 1));
        for (let i = 0; i < count && state.particles.length < MAX_DEBRIS; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = kind === 'spark' ? 2.5 + Math.random() * 5 : kind === 'puff' ? 0.3 + Math.random() * 1.2 : 1 + Math.random() * 3;
            state.particles.push({
                x: pt.x + (Math.random() - 0.5) * 8,
                y: pt.y + (Math.random() - 0.5) * 8,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                life: 1,
                color: c || color,
                size: kind === 'puff' ? 3 + Math.random() * 3 : kind === 'bit' ? 1.2 + Math.random() * 1.4 : 1.6,
                decay: kind === 'puff' ? 0.012 : kind === 'ember' ? 0.015 : 0.025,
                grow: kind === 'puff',
                streak: kind === 'spark',
                well
            });
        }
    });
}

// ---- Crumbs caught under heavy things ------------------------------------------------------------
// A small broken-off piece pressed deep into something much heavier can't be pushed out: the solver keeps
// trying every step and throws the heavy body about instead. Such a crumb is crushed to dust.
const CRUMB_AREA = 150; // px²: pieces this small can be crushed
const CRUSH_MASS_RATIO = 25; // by something this many times heavier
const CRUSH_DEPTH = 2; // px of overlap: resting contact stays well under this

// Is s a crumb, pressed into something heavy enough (o) to crush it?
function isCrushedBy(s, o) {
    const m = s.customMeta;
    if (!m || !m.derived || m.isFluid || m.consumed || s.isStatic || s.area > CRUMB_AREA) return false;
    return !(o.isStatic || o.mass < s.mass * CRUSH_MASS_RATIO);
}

// Is there a crumb in the world at all? (Most of the time there is none, and then the contacts needn't be gone
// over: a pile has thousands)
function anyCrumb() {
    const all = Composite.allBodies(world);
    for (let i = 0; i < all.length; i++) {
        const s = all[i];
        const m = s.customMeta;
        if (m && m.derived && !m.isFluid && !m.consumed && !s.isStatic && !(s.area > CRUMB_AREA)) return true;
    }
    return false;
}

export function crushCrumbs() {
    if (state.stepCounter % 2 !== 0 || !anyCrumb()) return;
    let crushed = null;
    eachContact((a, b, contact) => {
        // The depth last: reading it is a call into Box2D for each contact
        const crushA = isCrushedBy(a, b);
        const crushB = isCrushedBy(b, a);
        if ((!crushA && !crushB) || contact.sensor || contact.depth < CRUSH_DEPTH) return;
        if (crushA) (crushed || (crushed = new Set())).add(a);
        if (crushB) (crushed || (crushed = new Set())).add(b);
    });
    if (!crushed) return;
    crushed.forEach(s => {
        const m = s.customMeta;
        breakDebris(m.material || 'plain', s.position, m.color || '#a78bfa', null, 0.3);
    });
    consumeBodies([...crushed], false);
}

// Break body b into pieces its material's way. at: where the break starts; pull: the way it is pulled
// (a unit vector); well: a black hole its debris spirals into; count: about how many pieces, for the cells
// pattern (coal crumbling as it burns). Returns the pieces (in the world now).
export function fractureBody(b, at, pull, { well = null, quiet = false, count = 0 } = {}) {
    const rand = rng(b.id * 7.31 + state.stepCounter);
    const { polys, lines } = breakPattern(b, at, pull, rand, count);
    if (polys.length < 2) return [];
    const pieces = piecesOf(b, polys, lines, rand);
    consumeBodies([b], true);
    worldAdd(pieces);
    const name = (b.customMeta && b.customMeta.material) || 'plain';
    const size = Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y);
    breakDebris(name, at, (b.customMeta && b.customMeta.color) || '#a78bfa', well, Math.min(1.6, 0.5 + size / 80));
    if (!quiet) {
        const [n1, n2] = BREAK_NOTES[name] || BREAK_NOTES.plain;
        playFxNote(n1, 0.4, 70);
        playFxNote(n2, 0.3, 70);
    }
    return pieces;
}

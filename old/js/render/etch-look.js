// How etched metal looks (physics/etch.js has the pits). Where acid ate into a solid its outline is bitten in
// (etchedOutline), so its fill, the clip its material is painted in and its edge all follow the bites; only
// ever inwards, so what is drawn stays inside what collides. Each pit is a dark crater with rough walls and a
// faint light lip, and one being eaten now is wet and darker. Around the pits the metal has lost its sheen:
// matte, grainy, a darker grey-green with flecks of rust, and a crusted line where the acid stood against it.
// A stroke is drawn as one thick line and can't be bitten into, so its craters are drawn inside the line.
// The stains, the line and the craters are drawn into a picture of each thing's own, made again only as its
// pits change, so a frame draws one picture however many pits there are (drawBaked).
// Low graphics: a dark mark at each pit, nothing more (drawEtchMarks).
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { pitRadius } from '../physics/etch.js';

const TAU = Math.PI * 2;

// The bites out of the outline
const SAMPLE = 2; // px between the points of an edge where it is bitten into
const CIRCLE_SIDES = 40; // a round thing's outline, once bitten into, as a polygon of this many sides
const NOTCH_DEPTH = 0.55; // how deep a pit bites into the outline, a share of its drawn radius (etch.js pitRadius)
const NOTCH_SPAN = 1.35; // ...and how far along the outline either way, a share of that radius
const NOTCH_FACING = -0.2; // a pit bites an edge only if their outward ways agree at least this much (cosine)
const THIN = 0.4; // a pit is drawn no deeper than this share of the thing's thinner side...
const ACROSS = 0.45; // ...nor at any point deeper than this share of how far the thing goes in from there
const STROKE_THIN = 0.45; // a stroke's craters are drawn as on a solid this share of its thickness (they can't
// bite into its outline, so they are kept smaller, or they would cover it all)
const ROUGH = 0.8; // how much a bite's depth goes up and down along it, a share of the depth: its rough walls
const ROUGH_PX = 3.5; // px from one of those ups and downs to the next
const JAGGED = 1.4; // px: and a finer raggedness on top, up to this either way...
const JAGGED_PX = 1.1; // ...this many px apart

// The craters (their sizes a share of the pit's drawn radius)
const CRATER = 1.25; // a crater's dark walls reach this far from the pit
const CRATER_FLOOR = 0.85; // ...its darker floor this far (on a solid mostly bitten away)
const CRATER_SIDES = 11; // corners of a crater's rough rim
const LIP = 1.6; // px: its faint light lip, round the outside of its walls (half of it shows), this wide
const WET_RATE = 0.3; // px² a step: a pit eaten this fast looks as wet as it gets (etch.js pit.rate)

const MARK = 0.45; // low graphics: a pit's mark is this share of its drawn radius

// The matte stain round the pits
const STAIN_REACH = 2; // a pit's stain reaches this far from it, a share of its drawn radius...
const STAIN_PAD = 10; // ...plus this many px
const STAIN_FULL = 100; // px² eaten at a pit for its stain to be at full strength
const STAIN_LEAST = 0.6; // a pit's stain is at least this strong, a share of full
const STAIN_LOW = 0.55; // a sideways pit's stain sits this share of its reach lower (below where the acid stood)
const STAIN_PX = 64; // px: the stain's picture, drawn scaled
const STAIN_KINDS = 3; // pictures of it to choose from, so stains side by side differ
const STAIN_CELL = 9; // px: pits in the same cell this size use the same picture (so a drifting pit keeps its own)

// The line where the acid stood
const SIDEWAYS = 0.5; // a pit faces sideways (acid stood against it, not on it) when |its way · up| is under this
const TIDE_MIN = 40; // px² eaten on a side before its line shows
const TIDE_FULL = 300; // px² eaten on a side for its line to show at full strength
const TIDE_OVER = 0.5; // the acid stood this far over the top pit, a share of its drawn radius
const TIDE_LEN = 2; // the line reaches in from the surface this far, a share of that radius...
const TIDE_PAD = 14; // ...plus this many px

// Smooth noise from 0 to 1, a bump about every 1 unit: the same everywhere each frame
function hash(i, j) {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
    const c = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
    return a + (c - a) * v;
}

// A pit's drawn radius on a thing this thin (px): etch.js pitRadius, but no deeper than THIN of it
const radiusOn = (pit, thin) => Math.min(pitRadius(pit), (thin * THIN) / NOTCH_DEPTH);

// ---- The bitten outline ------------------------------------------------------------------------------------
const outlines = new WeakMap(); // body -> what its outline was built from, and the outline

// b's outline in its own frame (unturned, from its position), as polygons
function polygonsOf(b, meta) {
    if (meta.rough) return meta.rough; // (a broken piece's rough outline is kept in that frame: fracture.js)
    if (b.circleRadius) {
        const r = b.circleRadius;
        const poly = [];
        for (let i = 0; i < CIRCLE_SIDES; i++) poly.push({ x: r * Math.cos((i / CIRCLE_SIDES) * TAU), y: r * Math.sin((i / CIRCLE_SIDES) * TAU) });
        return [poly];
    }
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    return parts.map(part => part.vertices.map(v => {
        const dx = v.x - b.position.x;
        const dy = v.y - b.position.y;
        return { x: dx * c - dy * s, y: dx * s + dy * c };
    }));
}

// The thinner side of what the polygons cover (px)
function thinnest(polys) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const poly of polys) {
        for (const p of poly) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }
    }
    return Math.min(maxX - minX, maxY - minY);
}

// How deep the pits bite at (x, y) on an edge facing (nx, ny): the deepest of them, roughened, at most cap
function depthAt(bites, x, y, nx, ny, cap) {
    let best = 0;
    for (const q of bites) {
        if (q.nx * nx + q.ny * ny < NOTCH_FACING) continue;
        const d2 = (x - q.x) * (x - q.x) + (y - q.y) * (y - q.y);
        const s2 = q.span * q.span;
        if (d2 >= s2) continue;
        const d = q.deep * Math.sqrt(1 - d2 / s2);
        if (d > best) best = d;
    }
    if (best === 0) return 0;
    const rough = best * (1 - ROUGH / 2 + ROUGH * noise(x / ROUGH_PX, y / ROUGH_PX));
    const jag = (noise(x / JAGGED_PX + 17.3, y / JAGGED_PX) - 0.5) * 2 * Math.min(JAGGED, best * 0.5);
    return Math.max(0, Math.min(cap, rough + jag));
}

// How far in from (x, y) the polygon goes the way (dx, dy) (px): to the first edge the line in meets
function across(poly, x, y, dx, dy) {
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[j];
        const ex = poly[i].x - a.x;
        const ey = poly[i].y - a.y;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        const ax = a.x - x;
        const ay = a.y - y;
        const t = (ax * ey - ay * ex) / den; // (along the line in)
        const u = (ax * dy - ay * dx) / den; // (along the edge)
        if (t > 0.01 && t < best && u >= 0 && u <= 1) best = t;
    }
    return best;
}

// The bites that reach the edge p-q
function bitesNear(bites, p, q, len, out) {
    out.length = 0;
    const ux = (q.x - p.x) / len;
    const uy = (q.y - p.y) / len;
    for (const b of bites) {
        const along = Math.max(0, Math.min(len, (b.x - p.x) * ux + (b.y - p.y) * uy));
        if (Math.hypot(p.x + ux * along - b.x, p.y + uy * along - b.y) < b.span) out.push(b);
    }
    return out;
}

// The polygons with the pits bitten out of them, as one path. Each point only moves inwards: an edge's along
// the way in from it, a corner's along the way between its two edges' (which is in from both). Only an outline
// of one polygon is bitten: where there are more, their edges inside the thing would be bitten too and show
// as cracks, so they are drawn as they are (their faces are worn away anyway: etch-shape.js).
function bitten(polys, pits, thin) {
    if (polys.length !== 1) {
        const path = new Path2D();
        for (const poly of polys) {
            poly.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)));
            path.closePath();
        }
        return path;
    }
    const bites = [];
    for (const pit of pits) {
        const r = radiusOn(pit, thin);
        if (r > 0.3) bites.push({ x: pit.x, y: pit.y, nx: pit.nx, ny: pit.ny, deep: r * NOTCH_DEPTH, span: r * NOTCH_SPAN });
    }
    const cap = thin * THIN;
    const near = [];
    const path = new Path2D();
    for (const poly of polys) {
        const n = poly.length;
        if (n < 3) continue;
        let area = 0;
        for (let i = 0; i < n; i++) {
            const p = poly[i];
            const q = poly[(i + 1) % n];
            area += p.x * q.y - q.x * p.y;
        }
        const out = area > 0 ? 1 : -1; // (which way round it goes, so which side of an edge is out)
        const enx = new Float64Array(n);
        const eny = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            const p = poly[i];
            const q = poly[(i + 1) % n];
            const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            enx[i] = (out * (q.y - p.y)) / len;
            eny[i] = (-out * (q.x - p.x)) / len;
        }
        for (let i = 0; i < n; i++) {
            const p = poly[i];
            const q = poly[(i + 1) % n];
            const j = (i + n - 1) % n;
            let cx = enx[j] + enx[i];
            let cy = eny[j] + eny[i];
            const cl = Math.hypot(cx, cy);
            if (cl > 1e-6) {
                cx /= cl;
                cy /= cl;
            } else {
                cx = enx[i];
                cy = eny[i];
            }
            let dc = depthAt(bites, p.x, p.y, cx, cy, cap);
            if (dc > 0) dc = Math.min(dc, ACROSS * across(poly, p.x, p.y, -cx, -cy));
            if (i === 0) path.moveTo(p.x - cx * dc, p.y - cy * dc);
            else path.lineTo(p.x - cx * dc, p.y - cy * dc);
            const dx = q.x - p.x;
            const dy = q.y - p.y;
            const len = Math.hypot(dx, dy);
            if (len < SAMPLE * 1.5 || bitesNear(bites, p, q, len, near).length === 0) continue;
            const steps = Math.ceil(len / SAMPLE);
            for (let k = 1; k < steps; k++) {
                const x = p.x + (dx * k) / steps;
                const y = p.y + (dy * k) / steps;
                let d = depthAt(near, x, y, enx[i], eny[i], cap);
                if (d > 0) d = Math.min(d, ACROSS * across(poly, x, y, -enx[i], -eny[i]));
                path.lineTo(x - enx[i] * d, y - eny[i] * d);
            }
        }
        path.closePath();
    }
    return path;
}

// A solid's outline with its pits bitten out, in its own frame (unturned, from its position; null: it has none).
// Built again at once when its shape changes or it gets a new pit (so it stays inside what collides), and at
// most every BAKE_EVERY frames while its pits only deepen. (The same path each frame, drawn turned and moved
// with the thing, is quicker to draw than a new one.)
export function etchedOutline(b, meta) {
    const pits = meta.pits;
    if (!pits || pits.length === 0) return null;
    let o = outlines.get(b);
    if (o) o.age++;
    if (!o || o.area !== b.area || o.rough !== meta.rough || o.pits !== pits.length || (o.etched !== meta.etchArea && o.age >= BAKE_EVERY)) {
        const polys = polygonsOf(b, meta);
        const thin = thinnest(polys);
        o = { etched: meta.etchArea, area: b.area, rough: meta.rough, pits: pits.length, own: bitten(polys, pits, thin), age: 0 };
        outlines.set(b, o);
    }
    return o.own;
}

// ---- The matte stain ---------------------------------------------------------------------------------------
let stains = null; // its pictures, made the first time they are wanted

// A soft round patch of dull, grainy grey-green metal with flecks of rust, see-through at its edge
function makeStain() {
    const c = document.createElement('canvas');
    c.width = c.height = STAIN_PX;
    const g = c.getContext('2d');
    const m = STAIN_PX / 2;
    const fill = g.createRadialGradient(m, m, 0, m, m, m);
    fill.addColorStop(0, 'rgba(62,76,68,0.96)');
    fill.addColorStop(0.45, 'rgba(68,82,73,0.88)');
    fill.addColorStop(0.75, 'rgba(80,94,85,0.5)');
    fill.addColorStop(1, 'rgba(94,108,98,0)');
    g.fillStyle = fill;
    g.fillRect(0, 0, STAIN_PX, STAIN_PX);
    const dot = (reach, size, color) => {
        const d = (m - 1) * reach * Math.sqrt(Math.random());
        const a = Math.random() * TAU;
        const fade = 1 - (d / m) ** 2;
        g.globalAlpha = fade;
        g.fillStyle = color;
        g.beginPath();
        g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, size, 0, TAU);
        g.fill();
    };
    // Mottling, then grain: dark pocks and a few pale specks
    for (let i = 0; i < 14; i++) dot(0.8, 3 + Math.random() * 5, i % 2 ? 'rgba(52,66,58,0.3)' : 'rgba(104,118,104,0.22)');
    for (let i = 0; i < 360; i++) dot(1, 0.5 + Math.random() * 0.8, i % 4 === 0 ? 'rgba(190,200,186,0.2)' : 'rgba(24,32,28,0.45)');
    // Rust: a few flecks, some in little clusters
    for (let i = 0; i < 9; i++) dot(0.75, 0.8 + Math.random() * 1.6, i % 2 ? 'rgba(154,80,32,0.55)' : 'rgba(120,58,22,0.6)');
    for (let i = 0; i < 24; i++) dot(0.7, 0.4 + Math.random() * 0.6, 'rgba(180,96,40,0.5)');
    return c;
}

function stainPictures() {
    if (!stains) {
        stains = [];
        for (let i = 0; i < STAIN_KINDS; i++) stains.push(makeStain());
    }
    return stains;
}

// ---- Drawing -----------------------------------------------------------------------------------------------
// Which way is up in b's frame (null: no gravity, so no line where the acid stood)
function upIn(b) {
    if (state.gravityDir === 'zero') return null;
    const s = state.gravityDir === 'up' ? 1 : -1; // (world up is y s)
    return { x: -s * Math.sin(-b.angle), y: s * Math.cos(-b.angle) };
}

// A crater's rough rim, round (x, y)
function roughRing(g, x, y, r) {
    for (let i = 0; i < CRATER_SIDES; i++) {
        const a = (i / CRATER_SIDES) * TAU;
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        const k = r * (0.8 + 0.4 * noise((x + cx * r) / 3, (y + cy * r) / 3));
        if (i === 0) g.moveTo(x + cx * k, y + cy * k);
        else g.lineTo(x + cx * k, y + cy * k);
    }
    g.closePath();
}

// The line where the acid stood against one side: a crust of rust and dried salt, from the surface in, at the
// top of the band it etched. top: the highest pit on that side; area: px² eaten on that side
function tideLine(g, top, up, area, thin) {
    const k = Math.min(1, area / TIDE_FULL);
    const r = radiusOn(top, thin);
    // In from the surface, square to up
    let ix = -top.nx;
    let iy = -top.ny;
    const a = ix * up.x + iy * up.y;
    ix -= a * up.x;
    iy -= a * up.y;
    const il = Math.hypot(ix, iy) || 1;
    ix /= il;
    iy /= il;
    const x0 = top.x + up.x * r * TIDE_OVER;
    const y0 = top.y + up.y * r * TIDE_OVER;
    const len = Math.min(r * TIDE_LEN + TIDE_PAD, thin * 0.9);
    const line = lift => {
        g.beginPath();
        for (let s = -2; s <= len; s += 2) {
            const w = (noise((x0 + s) / 4, y0 / 4) - 0.5) * 2.4 + lift;
            const x = x0 + ix * s + up.x * w;
            const y = y0 + iy * s + up.y * w;
            if (s === -2) g.moveTo(x, y);
            else g.lineTo(x, y);
        }
    };
    const fading = (r1, g1, b1, alpha) => {
        const fade = g.createLinearGradient(x0, y0, x0 + ix * len, y0 + iy * len);
        fade.addColorStop(0, `rgba(${r1},${g1},${b1},${(alpha * k).toFixed(3)})`);
        fade.addColorStop(0.6, `rgba(${r1},${g1},${b1},${(alpha * k * 0.6).toFixed(3)})`);
        fade.addColorStop(1, `rgba(${r1},${g1},${b1},0)`);
        return fade;
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    line(-1);
    g.lineWidth = 5;
    g.strokeStyle = fading(146, 72, 24, 0.45); // (a rusty band under it)
    g.stroke();
    line(0);
    g.lineWidth = 1.8;
    g.strokeStyle = fading(70, 36, 16, 0.95); // (the line itself)
    g.stroke();
    line(1.6);
    g.lineWidth = 1.1;
    g.strokeStyle = fading(236, 232, 214, 0.45); // (dried salt just over it)
    g.stroke();
}

// The lines where the acid stood: on each side the sideways pits face, at the highest of them
function tideLines(g, pits, up, thin) {
    let topL = null, topR = null, areaL = 0, areaR = 0, hL = -Infinity, hR = -Infinity;
    for (const pit of pits) {
        if (Math.abs(pit.nx * up.x + pit.ny * up.y) >= SIDEWAYS) continue;
        const h = pit.x * up.x + pit.y * up.y;
        if (pit.ny * up.x - pit.nx * up.y > 0) {
            areaL += pit.area;
            if (h > hL) {
                hL = h;
                topL = pit;
            }
        } else {
            areaR += pit.area;
            if (h > hR) {
                hR = h;
                topR = pit;
            }
        }
    }
    if (topL && areaL >= TIDE_MIN) tideLine(g, topL, up, areaL, thin);
    if (topR && areaR >= TIDE_MIN) tideLine(g, topR, up, areaR, thin);
}

// The stains, the line where the acid stood and the craters, on g in the thing's own frame
function drawEtch(g, b, meta, thin) {
    const pits = meta.pits;
    const up = upIn(b);
    const base = g.globalAlpha;
    const pics = stainPictures();
    for (const pit of pits) {
        const reach = radiusOn(pit, thin) * STAIN_REACH + STAIN_PAD;
        let x = pit.x;
        let y = pit.y;
        if (up && Math.abs(pit.nx * up.x + pit.ny * up.y) < SIDEWAYS) {
            x -= up.x * reach * STAIN_LOW;
            y -= up.y * reach * STAIN_LOW;
        }
        g.globalAlpha = base * Math.min(1, STAIN_LEAST + ((1 - STAIN_LEAST) * pit.area) / STAIN_FULL);
        const pic = pics[Math.floor(hash(Math.floor(pit.x / STAIN_CELL), Math.floor(pit.y / STAIN_CELL)) * STAIN_KINDS)];
        g.drawImage(pic, x - reach, y - reach, reach * 2, reach * 2);
    }
    g.globalAlpha = base;
    if (up) tideLines(g, pits, up, thin);
    // The crater walls, their rim stroked light first so that only its outer half shows, round them all
    g.beginPath();
    for (const pit of pits) roughRing(g, pit.x, pit.y, radiusOn(pit, thin) * CRATER);
    g.lineWidth = LIP;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(214,222,214,0.3)';
    g.stroke();
    g.fillStyle = '#2c3832'; // (solid, so the lips inside other craters don't show)
    g.fill();
    g.beginPath();
    for (const pit of pits) roughRing(g, pit.x, pit.y, radiusOn(pit, thin) * CRATER_FLOOR);
    g.fillStyle = 'rgba(4,7,6,0.55)';
    g.fill();
    // Eaten now: wet, darker and green with acid, with a glint
    for (const pit of pits) {
        if (!(pit.rate > 0)) continue;
        const w = Math.min(1, pit.rate / WET_RATE);
        const r = radiusOn(pit, thin);
        g.beginPath();
        roughRing(g, pit.x, pit.y, r * CRATER);
        g.fillStyle = `rgba(26,46,10,${(0.5 * w).toFixed(3)})`;
        g.fill();
        const a = Math.atan2(-pit.ny, -pit.nx);
        g.beginPath();
        g.arc(pit.x, pit.y, r * 0.95, a - 0.7, a - 0.25);
        g.lineWidth = 1;
        g.strokeStyle = `rgba(217,249,157,${(0.3 * w).toFixed(3)})`;
        g.stroke();
    }
}

// ---- Drawn once, shown each frame ---------------------------------------------------------------------------
// The stains, lines and craters are drawn into a picture of their own, in the thing's frame, and the picture is
// what each frame draws: one picture, however many pits. It is made again when what it shows changes, at most
// every BAKE_EVERY frames.
const BAKE_SCALE = 2; // px of the picture to a px of the world
const BAKE_MAX = 1024; // px: the picture is no bigger than this a side (a bigger thing gets a coarser one)
const BAKE_EVERY = 8; // frames: while it is being eaten, its picture is made again at most this often
const BAKE_TURN = 0.05; // radians: turned this far, its picture is made again (for which way is up)
const BAKE_WET = 20; // ...and when its pits' rates (px² a step) add up to another 1/this
const baked = new WeakMap(); // body -> { key, canvas, x, y, w, h, age }

// What the picture shows comes from: what is eaten, how fast, which way is up, and the thing's size
function bakeKey(b, meta, thin) {
    let wet = 0;
    for (const pit of meta.pits) wet += pit.rate;
    return `${meta.etchArea}|${Math.round(wet * BAKE_WET)}|${state.gravityDir}|${Math.round(b.angle / BAKE_TURN)}|${thin}`;
}

// Draw b's etching (made again first if need be), in its frame; its box there: minX, minY to maxX, maxY
function drawBaked(b, meta, thin, minX, minY, maxX, maxY) {
    let o = baked.get(b);
    if (!o) {
        o = { key: null, canvas: null, age: BAKE_EVERY, x: 0, y: 0, w: 0, h: 0 };
        baked.set(b, o);
    }
    o.age++;
    const key = bakeKey(b, meta, thin);
    if (key !== o.key && o.age >= BAKE_EVERY) {
        const w = maxX - minX + 2; // (1 px spare round it)
        const h = maxY - minY + 2;
        const scale = Math.min(BAKE_SCALE, BAKE_MAX / Math.max(w, h));
        const cw = Math.max(1, Math.ceil(w * scale));
        const ch = Math.max(1, Math.ceil(h * scale));
        if (!o.canvas) o.canvas = document.createElement('canvas');
        if (o.canvas.width !== cw || o.canvas.height !== ch) {
            o.canvas.width = cw;
            o.canvas.height = ch;
        }
        const g = o.canvas.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 1;
        g.clearRect(0, 0, cw, ch);
        g.setTransform(scale, 0, 0, scale, (1 - minX) * scale, (1 - minY) * scale);
        drawEtch(g, b, meta, thin);
        o.x = minX - 1;
        o.y = minY - 1;
        o.w = cw / scale;
        o.h = ch / scale;
        o.age = o.key === null ? -(b.id % BAKE_EVERY) : 0; // (things first drawn together are then made again apart)
        o.key = key;
    }
    ctx.drawImage(o.canvas, o.x, o.y, o.w, o.h);
}

// A solid: called clipped to its (bitten) outline, in its own frame (unturned, from its position), after its
// material is painted. e: its extent in that frame (render/materials.js localExtent)
export function drawEtchSolid(b, meta, e) {
    if (!meta.pits || meta.pits.length === 0) return;
    drawBaked(b, meta, Math.min(e.w, e.h), e.minX, e.minY, e.maxX, e.maxY);
}

const strokeShapes = new WeakMap(); // stroke body -> what its shape was built from, and the shape

// The area a stroke covers (its line t thick, round where it bends and at its ends, flat at a torn end), in its
// own frame. Every piece goes round the same way, so together they fill as one.
function strokeShape(b, meta, t) {
    const pts = meta.localPoints;
    const torn = meta.frayed || [];
    let s = strokeShapes.get(b);
    if (s && s.pts === pts && s.n === pts.length && s.t === t && s.torn0 === !!torn[0] && s.torn1 === !!torn[1]) return s.path;
    const path = new Path2D();
    const h = t / 2;
    for (let k = 1; k < pts.length; k++) {
        const p = pts[k - 1];
        const q = pts[k];
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        if (len < 1e-6) continue;
        const nx = (-(q.y - p.y) / len) * h;
        const ny = ((q.x - p.x) / len) * h;
        path.moveTo(p.x - nx, p.y - ny);
        path.lineTo(q.x - nx, q.y - ny);
        path.lineTo(q.x + nx, q.y + ny);
        path.lineTo(p.x + nx, p.y + ny);
        path.closePath();
    }
    for (let k = 0; k < pts.length; k++) {
        if ((k === 0 && torn[0]) || (k === pts.length - 1 && torn[1])) continue;
        path.moveTo(pts[k].x + h, pts[k].y);
        path.arc(pts[k].x, pts[k].y, h, 0, TAU);
    }
    s = { pts, n: pts.length, t, torn0: !!torn[0], torn1: !!torn[1], path };
    strokeShapes.set(b, s);
    return path;
}

// A stroke: called after its material is drawn, in the frame its localPoints are in. trace: traces its line;
// t: its thickness
export function drawEtchStroke(b, meta, trace, t) {
    if (!meta.pits || meta.pits.length === 0) return;
    const pts = meta.localPoints;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
    }
    ctx.save();
    ctx.clip(strokeShape(b, meta, t));
    drawBaked(b, meta, t * STROKE_THIN, minX - t / 2, minY - t / 2, maxX + t / 2, maxY + t / 2);
    ctx.restore();
}

// Low graphics: a dark mark at each pit, a little in from the surface, in the thing's own frame. thin: its
// thinner side (a stroke's thickness)
export function drawEtchMarks(meta, thin) {
    const pits = meta.pits;
    if (!pits || pits.length === 0) return;
    ctx.beginPath();
    for (const pit of pits) {
        const r = radiusOn(pit, thin) * MARK;
        const x = pit.x - pit.nx * r * 1.2;
        const y = pit.y - pit.ny * r * 1.2;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
    }
    ctx.fillStyle = 'rgba(30,38,34,0.55)';
    ctx.fill();
}

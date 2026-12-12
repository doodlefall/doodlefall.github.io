// Char as a texture: as a body burns it darkens and cracks, embers glowing in the cracks while it burns, and
// once it is out the cracks stay black. Wood checks into blocks across its grain (the "alligator" char of a
// burnt log); coal, rubber and the rest crack in branching lines. A body's cracks are made once, from its id
// and size, and kept as a path in its own frame. Drawn from render/materials.js in the body's own frame.
import { ctx } from '../core/canvas.js';
import { lowGraphics } from '../core/settings.js';

const kept = new WeakMap(); // body -> { key, path }

function seeded(seed) {
    let s = (seed * 2246822519 + 3266489917) >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 10000) / 10000;
    };
}

// Wood: cracks along the grain, broken into lengths, with short checks across between them
function woodChecks(path, e, rand) {
    const along = e.w >= e.h;
    const len = along ? e.w : e.h;
    const span = along ? e.h : e.w;
    const cx = (e.minX + e.maxX) / 2;
    const cy = (e.minY + e.maxY) / 2;
    const at = (s, o) => (along ? [cx + s, cy + o] : [cx + o, cy + s]);
    const gap = Math.max(4, Math.min(8, span / 3)) * (0.85 + rand() * 0.3);
    const lines = [];
    for (let o = -span / 2 + gap * (0.4 + rand() * 0.5); o < span / 2 - 1; o += gap * (0.8 + rand() * 0.4)) lines.push(o);
    for (const o of lines) {
        let s = -len / 2 + rand() * 6;
        while (s < len / 2) {
            const piece = 6 + rand() * 12;
            const end = Math.min(len / 2, s + piece);
            const [x0, y0] = at(s, o + (rand() - 0.5) * 1.2);
            const [x1, y1] = at((s + end) / 2, o + (rand() - 0.5) * 1.6);
            const [x2, y2] = at(end, o + (rand() - 0.5) * 1.2);
            path.moveTo(x0, y0);
            path.lineTo(x1, y1);
            path.lineTo(x2, y2);
            s = end + 2 + rand() * 5;
        }
    }
    // Checks across: from one line (or the edge) to the next, staggered
    const bands = [-span / 2, ...lines, span / 2];
    for (let k = 0; k < bands.length - 1; k++) {
        const o0 = bands[k];
        const o1 = bands[k + 1];
        const step = 7 + rand() * 6;
        for (let s = -len / 2 + rand() * step; s < len / 2; s += step * (0.75 + rand() * 0.5)) {
            const [x0, y0] = at(s + (rand() - 0.5) * 2, o0);
            const [x1, y1] = at(s + (rand() - 0.5) * 3, (o0 + o1) / 2);
            const [x2, y2] = at(s + (rand() - 0.5) * 2, o1);
            path.moveTo(x0, y0);
            path.lineTo(x1, y1);
            path.lineTo(x2, y2);
        }
    }
}

// The rest: branching cracks from a few points
function branching(path, e, rand) {
    const count = Math.max(2, Math.min(12, Math.round((e.w * e.h) / 200)));
    const reach = Math.max(3, Math.min(9, Math.min(e.w, e.h) / 3));
    for (let c = 0; c < count; c++) {
        let x = e.minX + e.w * (0.1 + 0.8 * rand());
        let y = e.minY + e.h * (0.1 + 0.8 * rand());
        let a = rand() * Math.PI * 2;
        path.moveTo(x, y);
        const steps = 3 + Math.floor(rand() * 3);
        for (let s = 0; s < steps; s++) {
            a += (rand() - 0.5) * 1.3;
            x += Math.cos(a) * reach * (0.6 + rand() * 0.6);
            y += Math.sin(a) * reach * (0.6 + rand() * 0.6);
            path.lineTo(x, y);
            if (rand() < 0.3) {
                // A branch off to the side
                const b = a + (rand() < 0.5 ? 1 : -1) * (0.8 + rand() * 0.6);
                path.lineTo(x + Math.cos(b) * reach * 0.8, y + Math.sin(b) * reach * 0.8);
                path.moveTo(x, y);
            }
        }
    }
}

// A drawn line: checks across it at intervals, and a broken crack along it
function strokeChecks(path, meta, rand) {
    const pts = meta.localPoints;
    const half = meta.thickness * 0.42;
    let carry = rand() * 6;
    for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1];
        const len = Math.hypot(pts[k].x - a.x, pts[k].y - a.y);
        if (len < 0.01) continue;
        const ux = (pts[k].x - a.x) / len;
        const uy = (pts[k].y - a.y) / len;
        let d = carry;
        for (; d < len; d += Math.max(5, meta.thickness * 0.7) * (0.75 + rand() * 0.5)) {
            const x = a.x + ux * d;
            const y = a.y + uy * d;
            const kink = (rand() - 0.5) * 3;
            path.moveTo(x - uy * half + ux * (rand() - 0.5) * 2, y + ux * half + uy * (rand() - 0.5) * 2);
            path.lineTo(x + ux * kink, y + uy * kink);
            path.lineTo(x + uy * half + ux * (rand() - 0.5) * 2, y - ux * half + uy * (rand() - 0.5) * 2);
        }
        carry = d - len;
        if (meta.thickness >= 8) {
            // Along the line, a little off its middle, in broken lengths
            const off = (rand() - 0.5) * half;
            for (let s = rand() * 4; s < len; s += 8 + rand() * 10) {
                const e = Math.min(len, s + 5 + rand() * 8);
                path.moveTo(a.x + ux * s - uy * off, a.y + uy * s + ux * off);
                path.lineTo(a.x + ux * e - uy * (off + (rand() - 0.5) * 1.5), a.y + uy * e + ux * (off + (rand() - 0.5) * 1.5));
            }
        }
    }
}

// The body's cracks, made when first needed and again only if its size changes
function cracksOf(b, meta, e) {
    const key = meta.isStroke ? `s${meta.thickness}:${meta.localPoints.length}` : `${Math.round(e.w)}:${Math.round(e.h)}`;
    const have = kept.get(b);
    if (have && have.key === key) return have.path;
    const path = new Path2D();
    const rand = seeded(b.id + 101);
    if (meta.isStroke) strokeChecks(path, meta, rand);
    else if (meta.material === 'wood' && !meta.leaf) woodChecks(path, e, rand);
    else branching(path, e, rand);
    kept.set(b, { key, path });
    return path;
}

// Red, orange, then yellow embers as glow rises from 0 to about 1.2
function emberColor(glow, alpha) {
    const t = Math.max(0, Math.min(1, glow / 1.2));
    const r = 255;
    const g = Math.round(40 + 170 * t * t);
    const b = Math.round(10 + 80 * Math.max(0, t - 0.7));
    return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

// How brightly a burning body's cracks glow: coal from the start, wood more as its char deepens; a fire
// short of air glows dimmer, and the glow flickers
function crackGlow(b, meta, char) {
    const strength = meta.fireStrength === undefined ? 1 : Math.max(0, Math.min(1, meta.fireStrength));
    const coal = meta.material === 'coal' || meta.material === 'charcoal';
    const base = coal ? 0.8 + 0.3 * char : 0.3 + 0.8 * char;
    const temp = Math.max(0.3, Math.min(1.3, (meta.heat || 1) - 0.1));
    const flick = 0.78 + 0.22 * Math.sin(performance.now() / 170 + b.id * 1.7);
    return base * (0.45 + 0.55 * strength) * temp * flick;
}

// How deep the cracks show: burning things crack from the start, a little; burnt-out ones as far as they burnt
function depthOf(meta, char) {
    return meta.burning ? Math.max(0.3, char) : char;
}

// The cracks: black once the fire is out; while it burns, embers glowing in them (no darker groove under them,
// so a burning body costs one line more, not two)
function strokeCracks(path, meta, b, char, width) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (meta.burning) {
        const glow = crackGlow(b, meta, char);
        ctx.lineWidth = width;
        ctx.strokeStyle = emberColor(glow, Math.min(1, 0.4 + 0.6 * glow));
    } else {
        ctx.lineWidth = width * 1.2;
        ctx.strokeStyle = `rgba(6,4,3,${Math.min(0.92, 0.2 + char).toFixed(3)})`;
    }
    ctx.stroke(path);
}

// A solid body, in its own frame, clipped to its outline (e: its extent there)
export function drawCharSolid(b, meta, e, char) {
    if (char <= 0 && !meta.burning) return;
    if (char > 0) {
        ctx.fillStyle = `rgba(22,15,11,${((meta.burning ? 0.6 : 0.72) * char).toFixed(3)})`;
        ctx.fillRect(e.minX, e.minY, e.w, e.h);
    }
    if (depthOf(meta, char) < 0.05) return;
    strokeCracks(cracksOf(b, meta, e), meta, b, char, 1.4);
}

// A drawn line, in its own frame: trace is a function that traces its middle line again
export function drawCharStroke(b, meta, char, trace) {
    if (char <= 0 && !meta.burning) return;
    const t = meta.thickness;
    if (char > 0) {
        trace();
        ctx.lineWidth = t;
        ctx.strokeStyle = `rgba(22,15,11,${((meta.burning ? 0.6 : 0.72) * char).toFixed(3)})`;
        ctx.stroke();
    }
    if (depthOf(meta, char) < 0.05 || lowGraphics()) return;
    const cap = ctx.lineCap;
    ctx.setLineDash([]);
    strokeCracks(cracksOf(b, meta, null), meta, b, char, Math.min(1.5, Math.max(0.8, t * 0.12)));
    ctx.lineCap = cap;
}

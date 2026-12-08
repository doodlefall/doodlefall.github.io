// How each material looks: wood grain, metal sheen and rivets, coal speckles, ice and glass, TNT bands,
// balloons; heat glow, charring, and the flames on burning things.
import { ctx } from '../core/canvas.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { rng } from '../physics/fracture.js';
import { MATERIALS, burningBodies } from '../physics/materials.js';

const TAU = Math.PI * 2;
const MAX_PARTICLES = 500;

// A small repeatable random sequence per body, so its grain and speckles stay put from frame to frame
function bodyRng(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 10000) / 10000;
    };
}

// Red, then orange, then yellow-white as heat rises from 0.3 to 1.2
function heatColor(heat, alpha) {
    const t = Math.max(0, Math.min(1, (heat - 0.3) / 0.9));
    const r = 255;
    const g = Math.round(40 + 200 * t);
    const b = Math.round(20 + 120 * Math.max(0, t - 0.6));
    return `rgba(${r},${g},${b},${alpha})`;
}

// The body's extent in its own turned frame: half-width, half-height and whether it is longer than tall
function localExtent(b) {
    const cos = Math.cos(-b.angle);
    const sin = Math.sin(-b.angle);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    for (const part of parts) {
        for (const v of part.vertices) {
            const dx = v.x - b.position.x;
            const dy = v.y - b.position.y;
            const x = dx * cos - dy * sin;
            const y = dx * sin + dy * cos;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
}

// A broken piece's rough outline (kept in its own frame, physics/fracture.js), turned with it
export function traceRough(b) {
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const px = b.position.x;
    const py = b.position.y;
    ctx.beginPath();
    for (const poly of b.customMeta.rough) {
        for (let i = 0; i < poly.length; i++) {
            const p = poly[i];
            const x = px + p.x * cos - p.y * sin;
            const y = py + p.x * sin + p.y * cos;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
    }
}

// The bright line along fresh cracks, fading over half a second
const FLASH_COLORS = {
    glass: '#e0f2fe', ice: '#ffffff', stone: '#f5f5f4', coal: '#fb923c', wood: '#fde68a', tnt: '#fde68a',
    metal: '#fdba74', rubber: '#f9a8d4'
};

export function drawCrackFlash(b, meta) {
    const flash = meta.crackFlash || 0;
    if (flash <= 0 || !meta.rough) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = flash;
    traceRough(b);
    ctx.strokeStyle = FLASH_COLORS[meta.material] || '#ffffff';
    ctx.lineWidth = 0.6 + 2.4 * flash;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
    meta.crackFlash = flash - 0.045;
}

// The ends of a stroke a black hole bit through are torn: jagged instead of round (the stroke itself is
// drawn with flat ends, so the round ends are drawn here too). Call in the stroke's own frame.
export function drawStrokeEnds(meta, color) {
    const pts = meta.localPoints;
    const t = meta.thickness;
    const ends = [
        [pts[0], pts[1], meta.frayed[0], 1],
        [pts[pts.length - 1], pts[pts.length - 2], meta.frayed[1], 2]
    ];
    ctx.fillStyle = color;
    for (const [end, prev, torn, salt] of ends) {
        if (!torn) {
            ctx.beginPath();
            ctx.arc(end.x, end.y, t / 2, 0, TAU);
            ctx.fill();
            continue;
        }
        const dx = end.x - prev.x;
        const dy = end.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;
        const rand = rng(Math.round(end.x * 13 + end.y * 7) + salt);
        const teeth = Math.max(3, Math.round(t / 3));
        ctx.beginPath();
        ctx.moveTo(end.x + nx * t / 2, end.y + ny * t / 2);
        for (let k = 0; k <= teeth; k++) {
            const across = t / 2 - (k / teeth) * t;
            const out = (k % 2 === 0 ? 0.25 : 0.55 + rand() * 0.45) * (t / 2) * (0.4 + rand() * 0.6);
            ctx.lineTo(end.x + nx * across + ux * out, end.y + ny * across + uy * out);
        }
        ctx.lineTo(end.x - nx * t / 2, end.y - ny * t / 2);
        ctx.closePath();
        ctx.fill();
    }
}

function tracePolygons(b) {
    if (b.customMeta && b.customMeta.rough) {
        traceRough(b);
        return;
    }
    ctx.beginPath();
    if (b.circleRadius) {
        ctx.arc(b.position.x, b.position.y, b.circleRadius, 0, TAU);
        return;
    }
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    for (const part of parts) {
        const verts = part.vertices;
        ctx.moveTo(verts[0].x, verts[0].y);
        for (let v = 1; v < verts.length; v++) ctx.lineTo(verts[v].x, verts[v].y);
        ctx.closePath();
    }
}

function traceStroke(meta) {
    const pts = meta.localPoints;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
}

// How far a wooden or rubber thing has burnt: 0 fresh, 1 about to fall to ash
function charOf(meta) {
    return meta.burnTotal ? 1 - Math.max(0, meta.burnLeft) / meta.burnTotal : 0;
}

// Soaked wood and TNT are darker until they dry: wet, they won't light
function wetShade(meta) {
    return `rgba(15,23,42,${(0.4 * Math.min(1, meta.wet)).toFixed(2)})`;
}

// ---- Strokes (freehand and walls): the material's look along the line ----------------------------
function drawStroke(b, meta, mat, fade) {
    const t = meta.thickness;
    const name = meta.material;
    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle);
    const torn = meta.frayed && (meta.frayed[0] || meta.frayed[1]);
    ctx.lineCap = torn ? 'butt' : 'round';
    ctx.lineJoin = 'round';
    traceStroke(meta);
    const see = name === 'glass' || name === 'ice';
    ctx.globalAlpha = fade * (name === 'glass' ? 0.35 : name === 'ice' ? 0.6 : 1);
    ctx.lineWidth = t;
    ctx.strokeStyle = meta.color;
    ctx.stroke();
    if (torn) {
        drawStrokeEnds(meta, meta.color);
        traceStroke(meta);
    }
    ctx.globalAlpha = fade;
    if (lowGraphics()) return;
    const line = (width, style, dash) => {
        ctx.lineWidth = width;
        ctx.strokeStyle = style;
        ctx.setLineDash(dash || []);
        ctx.stroke();
    };
    switch (meta.leaf ? 'leaf' : name) {
        case 'leaf':
            // A palm frond: a pale rib down the middle
            line(Math.max(1, t * 0.25), 'rgba(236,252,203,0.45)');
            break;
        case 'wood':
            line(t * 0.55, 'rgba(120,53,15,0.45)');
            line(Math.max(1, t * 0.12), 'rgba(69,26,3,0.5)', [14, 7, 4, 7]);
            break;
        case 'metal':
            line(t * 0.4, 'rgba(241,245,249,0.35)');
            ctx.lineCap = 'round';
            line(Math.max(2, t * 0.22), 'rgba(51,65,85,0.8)', [0.1, 22]);
            break;
        case 'coal':
            line(Math.max(1.5, t * 0.15), 'rgba(168,162,158,0.35)', [0.1, 6]);
            break;
        case 'stone':
            line(Math.max(2, t * 0.2), 'rgba(41,37,36,0.45)', [0.1, 7]);
            line(Math.max(1.5, t * 0.12), 'rgba(214,211,209,0.3)', [0.1, 11]);
            break;
        case 'rubber':
            line(t * 0.6, 'rgba(131,24,67,0.35)');
            break;
        case 'tnt':
            line(t, '#18181b', [7, 16]);
            break;
        default:
            if (see) {
                line(Math.max(1.5, t * 0.15), 'rgba(255,255,255,0.65)', [18, 10]);
            }
    }
    ctx.setLineDash([]);
    if (b.isStatic && !see) line(1.5, 'rgba(0,0,0,0.4)', [4, 6]);
    ctx.setLineDash([]);
    const char = charOf(meta);
    if (char > 0) line(t, `rgba(28,25,23,${0.7 * char})`);
    if (meta.wet > 0.05 && !meta.burning) line(t, wetShade(meta));
    const heat = meta.heat || 0;
    if (heat > 0.3 && !meta.burning) line(t, heatColor(heat, Math.min(0.75, heat - 0.25)));
    if (meta.burning && name === 'coal') line(Math.max(2, t * 0.3), heatColor(1.2, 0.5 + 0.4 * Math.random()), [5, 9]);
}

// ---- Solid shapes: fill, clip to the outline, and draw the material in the body's own frame --------
function drawSolid(b, meta, mat, fade) {
    const name = meta.material;
    tracePolygons(b);
    const see = name === 'glass' || name === 'ice';
    ctx.globalAlpha = fade * (name === 'glass' ? 0.16 : name === 'ice' ? 0.55 : 0.94);
    ctx.fillStyle = meta.color;
    ctx.fill();
    ctx.globalAlpha = fade;
    if (!lowGraphics()) {
        ctx.save();
        ctx.clip();
        ctx.translate(b.position.x, b.position.y);
        ctx.rotate(b.angle);
        const e = localExtent(b);
        const rand = bodyRng(b.id);
        const painter = meta.leaf ? PAINTERS.leaf : PAINTERS[name];
        if (painter) painter(e, rand, meta, b);
        const char = charOf(meta);
        if (char > 0) {
            ctx.fillStyle = `rgba(28,25,23,${0.75 * char})`;
            ctx.fillRect(e.minX, e.minY, e.w, e.h);
        }
        if (meta.wet > 0.05 && !meta.burning) {
            ctx.fillStyle = wetShade(meta);
            ctx.fillRect(e.minX, e.minY, e.w, e.h);
        }
        const heat = meta.heat || 0;
        if (heat > 0.3 && !meta.burning) {
            ctx.fillStyle = heatColor(heat, Math.min(0.7, heat - 0.25));
            ctx.fillRect(e.minX, e.minY, e.w, e.h);
        }
        ctx.restore();
        if (meta.fuse > 0 && Math.floor(meta.fuse / 6) % 2 === 0) {
            tracePolygons(b);
            ctx.fillStyle = 'rgba(255,255,255,0.45)';
            ctx.fill();
        }
    }
    // Outline: bright on glass and ice, a light edge on the rest
    tracePolygons(b);
    if (see) {
        ctx.lineWidth = name === 'glass' ? 1.6 : 1.4;
        ctx.strokeStyle = name === 'glass' ? 'rgba(224,242,254,0.9)' : 'rgba(255,255,255,0.75)';
    } else {
        // (the crust on a lava pool is fixed too, but its pieces look like loose pebbles)
        const fixed = b.isStatic && !meta.crust;
        ctx.lineWidth = fixed ? 2 : 1.4;
        ctx.strokeStyle = fixed ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.35)';
    }
    ctx.stroke();
    drawCrackFlash(b, meta);
    if (b.circleRadius && name !== 'balloon' && !lowGraphics()) {
        // A spoke, so a rolling ball shows that it rolls
        ctx.beginPath();
        ctx.moveTo(b.position.x, b.position.y);
        ctx.lineTo(b.position.x + Math.cos(b.angle) * b.circleRadius * 0.75, b.position.y + Math.sin(b.angle) * b.circleRadius * 0.75);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
    if (name === 'balloon') drawKnot(b, meta);
}

function speckles(e, rand, count, colors, size) {
    for (let i = 0; i < count; i++) {
        ctx.fillStyle = colors[i % colors.length];
        const x = e.minX + rand() * e.w;
        const y = e.minY + rand() * e.h;
        ctx.beginPath();
        ctx.arc(x, y, size * (0.5 + rand()), 0, TAU);
        ctx.fill();
    }
}

const PAINTERS = {
    // Leaves (wooden, so they burn, but green): light and dark dabs of foliage
    leaf(e, rand) {
        speckles(e, rand, Math.min(26, Math.round((e.w * e.h) / 70)), ['rgba(190,242,100,0.35)', 'rgba(5,46,22,0.35)'], 2.4);
    },
    wood(e, rand) {
        // Grain along the long side, slightly wavy, and a knot or two on bigger pieces
        const along = e.w >= e.h;
        const span = along ? e.h : e.w;
        const len = along ? e.w : e.h;
        const gap = 5 + rand() * 2;
        ctx.strokeStyle = 'rgba(69,26,3,0.32)';
        ctx.lineWidth = 1;
        for (let o = -span / 2 + gap * rand(); o < span / 2; o += gap) {
            const wave = 1 + rand() * 1.5;
            const phase = rand() * TAU;
            ctx.beginPath();
            for (let s = -len / 2; s <= len / 2 + 6; s += 6) {
                const off = o + Math.sin(s / 18 + phase) * wave;
                const x = along ? s + (e.minX + e.maxX) / 2 : off + (e.minX + e.maxX) / 2;
                const y = along ? off + (e.minY + e.maxY) / 2 : s + (e.minY + e.maxY) / 2;
                if (s === -len / 2) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        if (e.w * e.h > 1600) {
            ctx.strokeStyle = 'rgba(69,26,3,0.45)';
            const kx = e.minX + e.w * (0.2 + rand() * 0.6);
            const ky = e.minY + e.h * (0.2 + rand() * 0.6);
            ctx.beginPath();
            ctx.ellipse(kx, ky, along ? 5 : 2.5, along ? 2.5 : 5, 0, 0, TAU);
            ctx.stroke();
        }
    },
    metal(e, rand, meta, b) {
        const g = ctx.createLinearGradient(e.minX, e.minY, e.maxX, e.maxY);
        g.addColorStop(0, 'rgba(255,255,255,0.35)');
        g.addColorStop(0.45, 'rgba(255,255,255,0.05)');
        g.addColorStop(0.55, 'rgba(15,23,42,0.12)');
        g.addColorStop(1, 'rgba(255,255,255,0.18)');
        ctx.fillStyle = g;
        ctx.fillRect(e.minX, e.minY, e.w, e.h);
        // Brushed lines
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        for (let y = e.minY + 3; y < e.maxY; y += 3) {
            ctx.beginPath();
            ctx.moveTo(e.minX, y);
            ctx.lineTo(e.maxX, y);
            ctx.stroke();
        }
        // Rivets in the corners of pieces big enough to have them
        if (!b.circleRadius && e.w > 22 && e.h > 22) {
            const ix = Math.min(6, e.w / 4);
            const iy = Math.min(6, e.h / 4);
            [[e.minX + ix, e.minY + iy], [e.maxX - ix, e.minY + iy], [e.minX + ix, e.maxY - iy], [e.maxX - ix, e.maxY - iy]].forEach(([x, y]) => {
                ctx.fillStyle = 'rgba(30,41,59,0.6)';
                ctx.beginPath();
                ctx.arc(x, y, 2, 0, TAU);
                ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.55)';
                ctx.beginPath();
                ctx.arc(x - 0.6, y - 0.6, 0.8, 0, TAU);
                ctx.fill();
            });
        }
    },
    coal(e, rand, meta) {
        speckles(e, rand, Math.min(40, Math.round((e.w * e.h) / 60)), ['rgba(168,162,158,0.3)', 'rgba(87,83,78,0.5)'], 1.1);
        if (meta.burning) {
            // Glowing cracks
            const flick = 0.55 + 0.45 * Math.sin(performance.now() / 90 + meta.burnLeft);
            ctx.strokeStyle = heatColor(1.1, 0.85 * flick);
            ctx.lineWidth = 1.6;
            const cracks = 2 + Math.round((e.w * e.h) / 900);
            for (let c = 0; c < Math.min(8, cracks); c++) {
                let x = e.minX + rand() * e.w;
                let y = e.minY + rand() * e.h;
                ctx.beginPath();
                ctx.moveTo(x, y);
                for (let s = 0; s < 4; s++) {
                    x += (rand() - 0.5) * 14;
                    y += (rand() - 0.5) * 14;
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
            ctx.fillStyle = heatColor(0.9, 0.25 * flick);
            ctx.fillRect(e.minX, e.minY, e.w, e.h);
        }
    },
    ice(e, rand, meta) {
        speckles(e, rand, Math.min(30, Math.round((e.w * e.h) / 90)), ['rgba(255,255,255,0.45)'], 0.8);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(e.minX + e.w * 0.15, e.minY + e.h * 0.55);
        ctx.lineTo(e.minX + e.w * 0.45, e.minY + e.h * 0.15);
        ctx.stroke();
        if (meta.iceMelt > 0) {
            // Melting: wetter and clearer
            ctx.fillStyle = `rgba(56,189,248,${0.35 * Math.min(1, meta.iceMelt)})`;
            ctx.fillRect(e.minX, e.minY, e.w, e.h);
        }
    },
    glass(e) {
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2.5;
        const d = Math.min(e.w, e.h);
        ctx.beginPath();
        ctx.moveTo(e.minX + e.w * 0.2, e.maxY - d * 0.2);
        ctx.lineTo(e.minX + e.w * 0.2 + d * 0.5, e.maxY - d * 0.7);
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(e.minX + e.w * 0.2 + d * 0.25, e.maxY - d * 0.15);
        ctx.lineTo(e.minX + e.w * 0.2 + d * 0.6, e.maxY - d * 0.5);
        ctx.stroke();
    },
    rubber(e) {
        const g = ctx.createLinearGradient(0, e.minY, 0, e.maxY);
        g.addColorStop(0, 'rgba(255,255,255,0.12)');
        g.addColorStop(1, 'rgba(0,0,0,0.25)');
        ctx.fillStyle = g;
        ctx.fillRect(e.minX, e.minY, e.w, e.h);
    },
    stone(e, rand, meta) {
        if (meta.obsidian) {
            ctx.strokeStyle = 'rgba(167,139,250,0.35)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(e.minX, e.minY + e.h * 0.3);
            ctx.lineTo(e.maxX, e.minY + e.h * 0.6);
            ctx.stroke();
            return;
        }
        speckles(e, rand, Math.min(50, Math.round((e.w * e.h) / 45)), ['rgba(41,37,36,0.4)', 'rgba(231,229,228,0.25)', 'rgba(120,113,108,0.6)'], 1.3);
    },
    tnt(e) {
        // A black band across the short way, with TNT on it when there is room
        const along = e.w >= e.h;
        const cx = (e.minX + e.maxX) / 2;
        const cy = (e.minY + e.maxY) / 2;
        ctx.fillStyle = '#18181b';
        const band = (along ? e.w : e.h) * 0.42;
        if (along) ctx.fillRect(cx - band / 2, e.minY, band, e.h);
        else ctx.fillRect(e.minX, cy - band / 2, e.w, band);
        const size = Math.min(band * 0.38, (along ? e.h : e.w) * 0.42);
        if (size >= 6) {
            ctx.save();
            ctx.translate(cx, cy);
            if (!along) ctx.rotate(-Math.PI / 2);
            ctx.fillStyle = '#fef2f2';
            ctx.font = `800 ${Math.round(size)}px "Inter", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('TNT', 0, 0.5);
            ctx.restore();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(e.minX, e.minY, e.w, Math.max(2, e.h * 0.15));
    },
    balloon(e) {
        const g = ctx.createRadialGradient(e.minX + e.w * 0.32, e.minY + e.h * 0.3, 1, 0, 0, Math.max(e.w, e.h) * 0.7);
        g.addColorStop(0, 'rgba(255,255,255,0.75)');
        g.addColorStop(0.25, 'rgba(255,255,255,0.12)');
        g.addColorStop(1, 'rgba(0,0,0,0.2)');
        ctx.fillStyle = g;
        ctx.fillRect(e.minX, e.minY, e.w, e.h);
    }
};

// The little knot under a balloon, on the side away from the way it floats
function drawKnot(b, meta) {
    const r = b.circleRadius || Math.sqrt(b.area / Math.PI);
    const x = b.position.x;
    const y = b.position.y + r * (state.gravityDir === 'up' ? -1 : 1);
    const s = state.gravityDir === 'up' ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(x - 3, y + s * 4);
    ctx.lineTo(x + 3, y + s * 4);
    ctx.lineTo(x, y - s * 1);
    ctx.closePath();
    ctx.fillStyle = meta.color;
    ctx.fill();
}

// Draw a body with a material. Returns false for bodies this module doesn't draw.
export function drawMaterialBody(b, meta, fade) {
    const mat = MATERIALS[meta.material];
    if (!mat) return false;
    ctx.save();
    if (meta.isStroke && meta.localPoints && meta.localPoints.length >= 2) drawStroke(b, meta, mat, fade);
    else drawSolid(b, meta, mat, fade);
    ctx.restore();
    return true;
}

// ---- Fire -------------------------------------------------------------------------------------------
// The highest point of a body at x (world), or null where the body isn't
function topAt(b, x) {
    let best = null;
    const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
    for (const part of parts) {
        const v = part.vertices;
        for (let i = 0; i < v.length; i++) {
            const p = v[i];
            const q = v[(i + 1) % v.length];
            if ((p.x <= x && q.x >= x) || (q.x <= x && p.x >= x)) {
                const y = p.x === q.x ? Math.min(p.y, q.y) : p.y + ((x - p.x) / (q.x - p.x)) * (q.y - p.y);
                if (best === null || y < best) best = y;
            }
        }
    }
    return best;
}

function flame(x, y, h, w, now, seed) {
    const sway = Math.sin(now / 140 + seed) * w * 0.6;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x - w * 0.9, y - h * 0.55, x + sway, y - h);
    ctx.quadraticCurveTo(x + w * 0.9, y - h * 0.55, x + w, y);
    ctx.closePath();
    ctx.fill();
}

// Flames along the top of everything burning, a warm glow around it, and smoke and embers rising
export function drawFires() {
    const fires = burningBodies();
    if (fires.size === 0) return;
    const low = lowGraphics();
    const now = performance.now();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    fires.forEach(b => {
        const meta = b.customMeta;
        if (!meta || meta.consumed) return;
        const bb = b.bounds;
        const width = bb.max.x - bb.min.x;
        const coal = meta.material === 'coal';
        const strength = coal ? 0.6 : 1;
        // Glow
        if (!low) {
            const r = Math.max(width, bb.max.y - bb.min.y) * 0.8 + 30;
            const g = ctx.createRadialGradient(b.position.x, b.position.y, 4, b.position.x, b.position.y, r);
            g.addColorStop(0, `rgba(251,146,60,${0.28 * strength})`);
            g.addColorStop(1, 'rgba(251,146,60,0)');
            ctx.fillStyle = g;
            ctx.fillRect(b.position.x - r, b.position.y - r, r * 2, r * 2);
        }
        // Tongues of flame, one per step along the top edge, flickering
        const step = low ? 18 : 10;
        const count = Math.max(1, Math.floor(width / step));
        const left = bb.min.x + (width - (count - 1) * step) / 2;
        const char = charOf(meta);
        const tall = (coal ? 9 : 16) * (1 - 0.5 * char) + 4;
        for (let i = 0; i < count; i++) {
            const x = left + i * step + Math.sin(i * 7.3) * 2;
            const top = topAt(b, x);
            if (top === null) continue;
            const seed = i * 1.7 + b.id;
            const h = tall * (0.65 + 0.35 * Math.sin(now / 110 + seed * 3)) * (0.8 + 0.4 * ((i * 37) % 5) / 5);
            ctx.fillStyle = `rgba(249,115,22,${0.55 * strength})`;
            flame(x, top + 3, h, step * 0.55, now, seed);
            if (!low) {
                ctx.fillStyle = `rgba(253,224,71,${0.5 * strength})`;
                flame(x, top + 2, h * 0.55, step * 0.3, now, seed + 1);
            }
        }
        // Embers and smoke
        if (!low && state.particles.length < MAX_PARTICLES) {
            if (Math.random() < 0.35 * strength) {
                const x = bb.min.x + Math.random() * width;
                state.particles.push({
                    x, y: (topAt(b, x) ?? bb.min.y) - 4,
                    vx: (Math.random() - 0.5) * 0.8, vy: -1 - Math.random() * 1.4,
                    life: 0.8, color: Math.random() < 0.5 ? '#fdba74' : '#fde047', size: 1.6, decay: 0.03
                });
            }
            if (Math.random() < 0.25 + 0.1 * width / 60) {
                const x = bb.min.x + Math.random() * width;
                const dark = meta.material === 'rubber';
                state.particles.push({
                    x, y: (topAt(b, x) ?? bb.min.y) - tall,
                    vx: (Math.random() - 0.5) * 0.5, vy: -0.5 - Math.random() * 0.6,
                    life: 1, color: dark ? 'rgba(24,24,27,0.55)' : 'rgba(120,113,108,0.32)',
                    size: dark ? 5 : 4, grow: true, decay: 0.012
                });
            }
        }
    });
    ctx.restore();
}

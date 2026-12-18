// How a liquid / sand dispenser looks (toys/dispensers.js; render/bodies.js hands each one here): a glass tank in a
// metal frame whose liquid lies level whichever way the tank points and sloshes when it is moved, bubbles in water,
// acid and oil, lava glowing through the glass, grains for sand, ash and gunpowder; a valve that turns while it pours,
// a light (green pouring, amber waiting, red empty), drips when it runs dry, and the level rising again on a refill.
// The pour itself: pourGhosts() gives blobs that join the nozzle to the newest drops of a liquid, which the liquid
// renderers draw with the drops, so a stream reads as one (both renderers: they take them as drops). The ghost a
// placement would make, with the arc its stream would follow, is drawDispenserGhost.
import { ctx } from '../core/canvas.js';
import { REALISTIC_GRAVITY_SCALE, REALISTIC_GRAVITY_Y, engine } from '../core/engine.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { NO_KIND, kindOf } from '../matter/registry.js';
import { FLUID_TYPES } from '../physics/fluids.js';
import {
    DISPENSER_H, DISPENSER_W, GRAINY, NOZZLE_LEN, dropRadius, mouthOf, sizeOf, streamOf, streamSpeed
} from '../toys/dispensers.js';
import { LOOKS } from './liquid-looks.js';

const TAU = Math.PI * 2;
const W = DISPENSER_W;
const H = DISPENSER_H;
// The glass window, in the tank's own frame (x along the way it pours), inside a frame this thick
const FRAME = 5;
const WIN = { x0: -W / 2 + FRAME, x1: W / 2 - FRAME, y0: -H / 2 + FRAME, y1: H / 2 - FRAME };
const RIM_R = 8; // corner rounding of the tank

const SLOSH_K = 55; // the surface's spring (about 1.2 swings a second)...
const SLOSH_DAMP = 2.6; // ...and how fast it settles
const STEP_FALL = REALISTIC_GRAVITY_Y * REALISTIC_GRAVITY_SCALE * (1000 / 60) ** 2; // px a step² gravity adds
const SLOSH_SPIN = 36; // tilt speed (radians a second) from turning the tank, per radian it turns
const SLOSH_MOST = 0.55; // radians the surface tilts at most
const RISE = 1.8; // shares of a full tank a second the level rises on a refill
const DRIP_FOR = 1.6; // seconds of drips at the nozzle after it runs dry
const RIBBON = 64; // px of a pour's stream joined to the nozzle at most
const RIBBON_GAP = 22; // px between two drops past which the stream is broken

// What each dispenser's look remembers between frames (not saved: only how it is drawn)
const looks = new WeakMap();

function lookState(b, d) {
    let s = looks.get(b);
    if (!s) {
        s = { shown: share(d), tilt: 0, tiltV: 0, vx: b.velocity.x, vy: b.velocity.y, angle: b.angle, valve: 0, t: performance.now(), emptied: -1e9, had: share(d) > 0 };
        looks.set(b, s);
    }
    return s;
}

const share = d => (d.capacity > 0 ? Math.max(0, Math.min(1, ((d.remaining || 0) - (d.carry || 0)) / d.capacity)) : 0);
const running = () => state.gravityEnabled && !state.timePaused && !state.menuPaused;
const rgba = (c, a = c[3]) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Which way is down for the liquid in the tank: gravity's way, or the way it will point once physics runs (down in
// zero-G too, so it still reads as a tank)
function downOf() {
    const g = engine.gravity;
    const len = Math.hypot(g.x, g.y);
    if (len > 1e-6) return { x: g.x / len, y: g.y / len };
    return state.gravityDir === 'up' ? { x: 0, y: -1 } : { x: 0, y: 1 };
}

// Moves the look on by the time since the last frame: the level eases to the tank's, the surface sloshes, the valve
// turns while it pours, and it notes when the tank ran dry
function advance(b, d, s, now) {
    const dt = Math.min(0.05, Math.max(0, (now - s.t) / 1000));
    s.t = now;
    const target = share(d);
    if (target > s.shown) s.shown = Math.min(target, s.shown + RISE * dt); // a refill rises...
    else s.shown += (target - s.shown) * Math.min(1, dt * 14); // ...the pour follows at once
    const down = downOf();
    const dvx = b.velocity.x - s.vx;
    const dvy = b.velocity.y - s.vy;
    s.vx = b.velocity.x;
    s.vy = b.velocity.y;
    let turn = b.angle - s.angle;
    s.angle = b.angle;
    if (Math.abs(turn) > 1) turn = 0; // (put somewhere else at once: the Select tool, Reset Pose)
    // Speeding up across the fall leans the surface back, as far as that acceleration against gravity's (a knock is
    // a short hard one, so it sloshes); turning the tank drags the liquid round with it
    const across = dvx * -down.y + dvy * down.x;
    const steps = Math.max(1, dt * 60);
    const lean = Math.abs(across) < 8 ? Math.atan((across / steps) / STEP_FALL) * 0.6 : 0; // (8: put somewhere at once)
    s.tiltV += turn * SLOSH_SPIN;
    s.tiltV += (-SLOSH_K * (s.tilt + lean) - SLOSH_DAMP * s.tiltV) * dt;
    s.tilt = Math.max(-SLOSH_MOST, Math.min(SLOSH_MOST, s.tilt + s.tiltV * dt));
    const pouring = running() && d.remaining > 0;
    if (pouring) s.valve += dt * (2 + (d.rate || 0) / 8);
    if (s.had && d.remaining <= 0 && running()) s.emptied = now;
    s.had = d.remaining > 0;
    return pouring;
}

// ---- Clipping the window by the liquid's surface ----------------------------------------------------------------

// The part of a convex polygon where p·n >= h
function clip(poly, n, h) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const da = a.x * n.x + a.y * n.y - h;
        const db = b.x * n.x + b.y * n.y - h;
        if (da >= 0) out.push(a);
        if ((da >= 0) !== (db >= 0)) {
            const t = da / (da - db);
            out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
    }
    return out;
}

function area(poly) {
    let sum = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) / 2;
}

// The liquid in the window: the polygon of it, and where its surface is (h along n), for a share of the window full
function liquidIn(win, n, fill) {
    const whole = area(win);
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of win) {
        const v = p.x * n.x + p.y * n.y;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
    }
    // Deeper is larger p·n: the surface h is where the part below it holds `fill` of the whole
    let a = lo;
    let b = hi;
    for (let k = 0; k < 16; k++) {
        const mid = (a + b) / 2;
        if (area(clip(win, n, mid)) > fill * whole) a = mid;
        else b = mid;
    }
    const h = (a + b) / 2;
    return { poly: clip(win, n, h), h, deep: hi };
}

// ---- The tank ---------------------------------------------------------------------------------------------------

function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function traceNozzle() {
    ctx.beginPath();
    ctx.moveTo(W / 2 - 1, -H * 0.22);
    ctx.lineTo(W / 2 + NOZZLE_LEN, -H * 0.11);
    ctx.lineTo(W / 2 + NOZZLE_LEN, H * 0.11);
    ctx.lineTo(W / 2 - 1, H * 0.22);
    ctx.closePath();
}

// A dispenser, as render/bodies.js draws each body
export function drawDispenser(b, meta) {
    const d = meta.dispenser;
    const kind = FLUID_TYPES[d.kind] ? d.kind : 'water';
    const look = LOOKS[kind] || LOOKS.water;
    const tank = kindOf(kind).tankLook || NO_KIND; // (how it looks in the tank: js/matter/drops.js)
    const color = FLUID_TYPES[kind].color;
    const size = sizeOf(d);
    const now = performance.now();
    const s = lookState(b, d);
    const pouring = advance(b, d, s, now);
    const low = lowGraphics();
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const toWorld = (x, y) => ({ x: (x * cos - y * sin) * size, y: (x * sin + y * cos) * size });

    // Lava glows through the glass onto what is round it
    if (tank.glows && s.shown > 0 && !low) { // (lava)
        const r = W * 1.3 * size;
        const glow = ctx.createRadialGradient(b.position.x, b.position.y, 0, b.position.x, b.position.y, r);
        glow.addColorStop(0, `rgba(249,115,22,${(0.28 * Math.sqrt(s.shown)).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(249,115,22,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(b.position.x, b.position.y, r, 0, TAU);
        ctx.fill();
    }

    // The frame, in the tank's own frame
    ctx.save();
    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle);
    ctx.scale(size, size);
    const metal = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
    metal.addColorStop(0, '#475569');
    metal.addColorStop(0.5, '#1e293b');
    metal.addColorStop(1, '#0f172a');
    ctx.fillStyle = metal;
    roundRect(-W / 2, -H / 2, W, H, RIM_R);
    ctx.fill();
    // The window, dark glass
    ctx.fillStyle = 'rgba(15,23,42,0.9)';
    roundRect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0, 4);
    ctx.fill();
    ctx.restore();

    // The liquid, level in the world: the window clipped by its surface
    if (s.shown > 0.002) {
        const down = downOf();
        const grainy = GRAINY.includes(kind);
        const tilt = grainy ? 0 : s.tilt;
        const n = { x: down.x * Math.cos(tilt) - down.y * Math.sin(tilt), y: down.x * Math.sin(tilt) + down.y * Math.cos(tilt) };
        const win = [toWorld(WIN.x0, WIN.y0), toWorld(WIN.x1, WIN.y0), toWorld(WIN.x1, WIN.y1), toWorld(WIN.x0, WIN.y1)];
        const { poly, h, deep } = liquidIn(win, n, s.shown);
        if (poly.length >= 3) {
            ctx.save();
            ctx.translate(b.position.x, b.position.y);
            ctx.beginPath();
            poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
            ctx.closePath();
            const grad = ctx.createLinearGradient(n.x * h, n.y * h, n.x * deep, n.y * deep);
            grad.addColorStop(0, rgba(look.rim, Math.min(1, look.rim[3] + 0.15)));
            grad.addColorStop(0.18, rgba(look.body, Math.max(0.75, look.body[3])));
            grad.addColorStop(1, rgba(look.core, Math.max(0.85, look.core[3])));
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.clip();
            const across = { x: -n.y, y: n.x };
            const reach = Math.hypot(W, H) * size;
            const t = now / 1000;
            if (!low) drawInside(kind, look, n, across, h, deep, reach, size, t, pouring, s);
            // The surface: a bright line, rippling while it pours or sloshes
            if (!grainy) {
                const amp = Math.min(1.6, 0.25 + Math.abs(s.tiltV) * 0.8 + (pouring ? 0.35 : 0)) * size;
                ctx.beginPath();
                for (let k = 0; k <= 16; k++) {
                    const u = -reach / 2 + (reach * k) / 16;
                    const v = h + Math.sin(u * 0.35 / size + t * 5) * amp;
                    const x = n.x * v + across.x * u;
                    const y = n.y * v + across.y * u;
                    k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
                }
                ctx.strokeStyle = tank.ripple || 'rgba(255,255,255,0.55)';
                ctx.lineWidth = 1.2 * size;
                ctx.stroke();
            }
            ctx.restore();
        }
    }

    // Over the liquid, in the tank's frame: the glass's shine, the scale, the nozzle, the cap and valve, the light
    ctx.save();
    ctx.translate(b.position.x, b.position.y);
    ctx.rotate(b.angle);
    ctx.scale(size, size);
    const empty = !(d.remaining > 0);
    if (empty) {
        ctx.fillStyle = 'rgba(2,6,23,0.35)';
        roundRect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0, 4);
        ctx.fill();
    }
    if (!low) {
        const shine = ctx.createLinearGradient(WIN.x0, WIN.y0, WIN.x1, WIN.y1);
        shine.addColorStop(0, 'rgba(255,255,255,0.22)');
        shine.addColorStop(0.35, 'rgba(255,255,255,0.04)');
        shine.addColorStop(0.36, 'rgba(255,255,255,0)');
        ctx.fillStyle = shine;
        roundRect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0, 4);
        ctx.fill();
    }
    ctx.strokeStyle = 'rgba(148,163,184,0.55)';
    ctx.lineWidth = 1;
    roundRect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0, 4);
    ctx.stroke();
    // Marks along one side of the window, like a measuring jug
    ctx.strokeStyle = 'rgba(226,232,240,0.35)';
    for (let k = 1; k < 4; k++) {
        const x = WIN.x0 + ((WIN.x1 - WIN.x0) * k) / 4;
        ctx.beginPath();
        ctx.moveTo(x, WIN.y0);
        ctx.lineTo(x, WIN.y0 + (k === 2 ? 5 : 3));
        ctx.stroke();
    }
    // The frame's rim in the liquid's colour, and two bolts
    ctx.strokeStyle = color;
    ctx.globalAlpha = empty ? 0.45 : 0.9;
    ctx.lineWidth = 1.8;
    roundRect(-W / 2, -H / 2, W, H, RIM_R);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#94a3b8';
    [[-W / 2 + 2.6, -H / 2 + 2.6], [-W / 2 + 2.6, H / 2 - 2.6]].forEach(([x, y]) => {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, TAU);
        ctx.fill();
    });
    drawNozzle(d, kind, color, look, pouring, now, s);
    drawValve(s, pouring, empty, now);
    if (b.isStatic) {
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = 1.5;
        roundRect(-W / 2 - 2, -H / 2 - 2, W + 4, H + 4, RIM_R + 1);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    ctx.restore();
}

// Bubbles rising, lava's crust and embers, or grains, inside the liquid (clipped to it). n points down into it,
// across along its surface; h is the surface and deep the bottom, along n.
function drawInside(kind, look, n, across, h, deep, reach, size, t, pouring, s) {
    const at = (u, v) => ({ x: n.x * v + across.x * u, y: n.y * v + across.y * u });
    if (look.grains) {
        // Grains: flecks fixed in the world's frame, the ones under the surface
        const step = 4.2 * size;
        let k = 0;
        for (let v = deep; v > h; v -= step) {
            for (let u = -reach / 2; u < reach / 2; u += step) {
                k++;
                const jitter = ((k * 7919) % 100) / 100 - 0.5;
                const p = at(u + jitter * step * 0.8, v + jitter * step * 0.6);
                ctx.fillStyle = look.grains[k % look.grains.length];
                ctx.beginPath();
                ctx.arc(p.x, p.y, (0.9 + ((k * 31) % 7) / 10) * size, 0, TAU);
                ctx.fill();
            }
        }
        return;
    }
    const tank = kindOf(kind).tankLook || NO_KIND;
    if (tank.crust) {
        // A dark crust at the surface with bright cracks, and embers drifting up through it
        ctx.strokeStyle = rgba(look.rim, 0.9);
        ctx.lineWidth = 3 * size;
        ctx.beginPath();
        const a = at(-reach / 2, h + 1.5 * size);
        const b = at(reach / 2, h + 1.5 * size);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        for (let k = 0; k < 4; k++) {
            const f = (t * 0.35 + k / 4) % 1;
            const p = at(Math.sin(k * 2.1 + t * 0.7) * reach * 0.25, deep - (deep - h) * f);
            ctx.fillStyle = `rgba(254,240,138,${(0.9 * (1 - f)).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 1.1 * size, 0, TAU);
            ctx.fill();
        }
        return;
    }
    // Bubbles: more and quicker while it pours (air drawn in through the cap), slow and few in oil
    const count = tank.bubbles ?? (pouring ? 6 : 3);
    const speed = tank.bubbleSpeed ?? (pouring ? 0.9 : 0.4);
    ctx.strokeStyle = tank.bubbleColor || 'rgba(224,242,254,0.7)';
    ctx.lineWidth = 0.8 * size;
    for (let k = 0; k < count; k++) {
        const f = (t * speed + k / count + (k * 0.37) % 1) % 1;
        const u = (((k * 0.618) % 1) - 0.5) * reach * 0.45 + Math.sin(t * 3 + k) * 1.2 * size;
        const p = at(u, deep - (deep - h) * f);
        ctx.globalAlpha = Math.sin(f * Math.PI);
        ctx.beginPath();
        ctx.arc(p.x, p.y, (0.8 + 0.8 * f) * size, 0, TAU);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // A slosh throws a little foam along the surface
    if (Math.abs(s.tiltV) > 0.4) {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        for (let k = 0; k < 5; k++) {
            const p = at(((k / 4) - 0.5) * reach * 0.6, h + 0.8 * size);
            ctx.beginPath();
            ctx.arc(p.x, p.y, 0.9 * size, 0, TAU);
            ctx.fill();
        }
    }
}

// The cone with the liquid's colour at its mouth; a bead of it hanging there while it pours, drips once it has
// run dry, and a puff of dust where grains leave
function drawNozzle(d, kind, color, look, pouring, now, s) {
    const cone = ctx.createLinearGradient(0, -H * 0.22, 0, H * 0.22);
    cone.addColorStop(0, '#cbd5e1');
    cone.addColorStop(0.45, '#64748b');
    cone.addColorStop(1, '#334155');
    ctx.fillStyle = cone;
    traceNozzle();
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const mouth = W / 2 + NOZZLE_LEN;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mouth, -H * 0.11);
    ctx.lineTo(mouth, H * 0.11);
    ctx.stroke();
    const r = dropRadius(d) / sizeOf(d);
    const grainy = GRAINY.includes(kind);
    if (pouring && !grainy) {
        ctx.fillStyle = rgba(look.body, 0.95);
        ctx.beginPath();
        ctx.ellipse(mouth + r * 0.5, 0, r * 0.9, r * 0.75, 0, 0, TAU);
        ctx.fill();
    }
    if (pouring && grainy && !lowGraphics()) {
        const t = now / 1000;
        for (let k = 0; k < 3; k++) {
            const f = (t * 1.6 + k / 3) % 1;
            ctx.fillStyle = rgba(look.rim, (0.28 * (1 - f)).toFixed(3));
            ctx.beginPath();
            ctx.arc(mouth + 3 + f * 9, Math.sin(k * 2.4 + t) * (2 + f * 5), 2 + f * 3.5, 0, TAU);
            ctx.fill();
        }
    }
    // Run dry: a few last drips swell at the mouth and fall away
    const since = (now - s.emptied) / 1000;
    if (since >= 0 && since < DRIP_FOR && !grainy) {
        const f = (since % 0.55) / 0.55;
        const fade = 1 - since / DRIP_FOR;
        ctx.fillStyle = rgba(look.body, (0.9 * fade).toFixed(3));
        ctx.beginPath();
        ctx.arc(mouth + 1 + f * f * 10, 0, r * 0.35 * (0.4 + f * 0.6), 0, TAU);
        ctx.fill();
    }
}

// The cap at the back with its valve wheel, and the light: green pouring, amber waiting for physics, red empty
function drawValve(s, pouring, empty, now) {
    const x = -W / 2;
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(x, 0, 6, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(x, 0, 4.6, 0, TAU);
    ctx.stroke();
    for (let k = 0; k < 4; k++) {
        const a = s.valve + (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + Math.cos(a) * 4.6, Math.sin(a) * 4.6);
        ctx.stroke();
    }
    const blink = empty && running() ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(now / 160)) : 1;
    const light = pouring ? '#4ade80' : empty ? '#f87171' : '#fbbf24';
    const lx = -W / 2 + 6;
    const ly = -H / 2 + 6;
    if (!lowGraphics()) {
        ctx.fillStyle = light;
        ctx.globalAlpha = 0.25 * blink;
        ctx.beginPath();
        ctx.arc(lx, ly, 4, 0, TAU);
        ctx.fill();
    }
    ctx.globalAlpha = blink;
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(lx, ly, 1.8, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
}

// ---- The pour --------------------------------------------------------------------------------------------------

// Blobs along a liquid's stream from each pouring nozzle to its newest drops, for the liquid renderers to draw with
// the drops (render/bodies.js adds them): they join the jet up into one stream that thins as it goes. present: the bodies in
// the world now (a dispenser's newest drops may have gone).
export function pourGhosts(bodies) {
    let out = null;
    let present = null;
    let id = 0;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const d = b.customMeta && b.customMeta.dispenser;
        if (!d || !(d.remaining > 0) || !running() || GRAINY.includes(d.kind) || !FLUID_TYPES[d.kind]) continue;
        const stream = streamOf(b);
        if (!stream || stream.length === 0) continue;
        if (!present) present = new Set(bodies);
        const r = dropRadius(d);
        const dx = Math.cos(b.angle);
        const dy = Math.sin(b.angle);
        const out0 = mouthOf(d) - r - 1;
        let prev = { x: b.position.x + dx * out0, y: b.position.y + dy * out0 };
        let along = 0;
        const color = FLUID_TYPES[d.kind].color;
        for (const drop of stream) {
            if (!present.has(drop) || drop.customMeta.consumed) break;
            const p = drop.position;
            const len = Math.hypot(p.x - prev.x, p.y - prev.y);
            if (len > RIBBON_GAP * Math.max(1, r / 4.2) || along >= RIBBON) break;
            const steps = Math.max(1, Math.ceil(len / (r * 0.9)));
            for (let k = 0; k < steps && along < RIBBON; k++) {
                const f = k / steps;
                along += len / steps;
                const rr = r * (0.82 - 0.3 * Math.min(1, along / RIBBON));
                (out || (out = [])).push({
                    id: --id,
                    position: { x: prev.x + (p.x - prev.x) * f, y: prev.y + (p.y - prev.y) * f },
                    circleRadius: rr,
                    customMeta: { isFluid: true, fluidKind: d.kind, radius: rr, color, ghost: true }
                });
            }
            prev = p;
        }
    }
    return out;
}

// ---- Placing one -------------------------------------------------------------------------------------------------

// The ghost of a dispenser a press or release would place, and a dotted arc of where its stream would go
export function drawDispenserGhost(x, y, angle) {
    const kind = FLUID_TYPES[state.dispenserKind] ? state.dispenserKind : 'water';
    const color = FLUID_TYPES[kind].color;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.16;
    roundRect(-W / 2, -H / 2, W, H, RIM_R);
    ctx.fill();
    traceNozzle();
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 5]);
    roundRect(-W / 2, -H / 2, W, H, RIM_R);
    ctx.stroke();
    traceNozzle();
    ctx.stroke();
    ctx.restore();
    drawPourArc(x, y, angle, kind, color);
}

// Where the stream goes: out of the mouth at its head's speed (streamSpeed), falling under the gravity set now and slowed by the
// air as a drop of its kind is (the game steps a body as Matter did: speed times 1 - its air drag, plus gravity)
function drawPourArc(x, y, angle, kind, color) {
    const d = { kind, volume: state.dispenserVolume, rate: state.dispenserRate, size: 1 };
    const speed = streamSpeed(d);
    const out = mouthOf(d);
    const drag = 1 - FLUID_TYPES[kind].frictionAir;
    const fall = state.gravityDir === 'zero' ? 0 : state.gravityDir === 'up' ? -STEP_FALL : STEP_FALL;
    const gx = 0;
    const gy = fall;
    let px = x + Math.cos(angle) * out;
    let py = y + Math.sin(angle) * out;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;
    ctx.save();
    ctx.fillStyle = color;
    for (let step = 1; step <= 150; step++) {
        vx = vx * drag + gx;
        vy = vy * drag + gy;
        px += vx;
        py += vy;
        if (py > 2000 || py < -400) break;
        if (step % 4 !== 0) continue;
        ctx.globalAlpha = 0.75 * (1 - step / 150);
        ctx.beginPath();
        ctx.arc(px, py, 2, 0, TAU);
        ctx.fill();
    }
    ctx.restore();
}


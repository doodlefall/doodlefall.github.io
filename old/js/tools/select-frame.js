// The Select tool's frame (docs/select-editing.md, stages 2 and 3): one box round the whole selection, turned with a
// single selected object so it hugs a turned plank, with a round handle on a stem above it that turns the selection
// and a square handle on each corner that scales it.
// While it turns, the pivot shows as a cross, an arc sweeps from where the drag started, and a label by the pointer
// reads the turn (and a single object's angle). Shift snaps to 15°; a single object snaps by itself to 0°, 90°, 180°
// and 270° within 3°.
//
// A corner handle scales the selection evenly about the opposite corner (with Alt, about the frame's middle), live,
// with a label reading the scale and the size; Shift snaps to 10% steps.
//
// Sizes here are in screen pixels, turned into world units with the view's scale, so the handles stay the same size
// whatever the window. Everything takes the selection as an argument: tools/select.js owns it.
import { canvas, ctx } from '../core/canvas.js';
import { WORLD, view } from '../core/view.js';
import { scaleBodies, scaleLimits, turnBodies } from '../physics/transform.js';

const PAD = 6; // px between the objects and the frame
const STEM = 26; // px from the frame's top edge to the middle of the turn handle
const KNOB = 7; // px: the turn handle's radius
const KNOB_REACH = 15; // px: a press this near the handle's middle takes it (a finger's width)
const CORNER = 4.5; // px: half a corner handle's side
const CORNER_REACH = 12; // px: a press this near a corner takes its handle
const SCALE_STEP = 0.1; // Shift: the scale in 10% steps
const SNAP = Math.PI / 12; // Shift: 15° steps
const SQUARE = Math.PI / 2;
const SOFT = (3 * Math.PI) / 180; // a single object comes square within this
const COLOR = 'rgba(56,189,248,0.95)';
const FAINT = 'rgba(56,189,248,0.16)';
// A round arrow for the cursor over the handle
const TURN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.05-4.95M19 4v4h-4" stroke="#000" stroke-width="4"/><path d="M19 12a7 7 0 1 1-2.05-4.95M19 4v4h-4" stroke="#fff" stroke-width="2"/></g></svg>')}") 12 12, grab`;

const px = () => 1 / view.scale; // world units in a screen pixel

const degrees = a => (a * 180) / Math.PI;

// An angle as -180° to 180°, whole degrees
function shownAngle(a) {
    const d = Math.round(degrees(a)) % 360;
    return d > 180 ? d - 360 : d <= -180 ? d + 360 : d;
}

// The frame round these bodies: its middle, its turn, half its width and height, and the pivot a turn goes about (a
// single object's centre of mass, otherwise the frame's middle). Null for no bodies.
export function frameOf(sel) {
    if (sel.length === 0) return null;
    const single = sel.length === 1 ? sel[0] : null;
    const angle = single ? single.angle : 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const b of sel) {
        const parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
        for (const part of parts) {
            for (const p of part.vertices) {
                const u = p.x * cos + p.y * sin;
                const v = -p.x * sin + p.y * cos;
                if (u < u0) u0 = u;
                if (u > u1) u1 = u;
                if (v < v0) v0 = v;
                if (v > v1) v1 = v;
            }
        }
    }
    const pad = PAD * px();
    const um = (u0 + u1) / 2;
    const vm = (v0 + v1) / 2;
    const cx = um * cos - vm * sin;
    const cy = um * sin + vm * cos;
    return {
        cx, cy, angle,
        hw: (u1 - u0) / 2 + pad,
        hh: (v1 - v0) / 2 + pad,
        pivot: single ? { x: single.position.x, y: single.position.y } : { x: cx, y: cy }
    };
}

// A point of the frame, from its middle along its own axes
function framePoint(f, u, v) {
    const cos = Math.cos(f.angle);
    const sin = Math.sin(f.angle);
    return { x: f.cx + u * cos - v * sin, y: f.cy + u * sin + v * cos };
}

function knobOf(f) {
    return framePoint(f, 0, -f.hh - STEM * px());
}

// Whether pt is on the frame's turn handle
export function onTurnHandle(f, pt) {
    if (!f) return false;
    const k = knobOf(f);
    return Math.hypot(pt.x - k.x, pt.y - k.y) <= KNOB_REACH * px();
}

// The frame's corners, each with the signs of its place along the frame's own axes
function cornersOf(f) {
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => ({ su, sv, ...framePoint(f, su * f.hw, sv * f.hh) }));
}

// The corner whose handle pt is on, or null
export function onScaleHandle(f, pt) {
    if (!f) return null;
    const reach = CORNER_REACH * px();
    let best = null;
    let bestD = Infinity;
    for (const c of cornersOf(f)) {
        const d = Math.hypot(pt.x - c.x, pt.y - c.y);
        if (d <= reach && d < bestD) {
            best = c;
            bestD = d;
        }
    }
    return best;
}

// The cursor for a corner: the resize arrow nearest to the way its diagonal runs on the screen
function cornerCursor(f, c) {
    const dx = c.x - f.cx;
    const dy = c.y - f.cy;
    return dx * dy > 0 ? 'nwse-resize' : 'nesw-resize';
}

// What the pointer at pt would take: 'turn', a resize cursor's name for a corner, or null
export function handleUnder(f, pt) {
    if (!f) return null;
    if (onTurnHandle(f, pt)) return 'turn';
    const c = onScaleHandle(f, pt);
    return c ? cornerCursor(f, c) : null;
}

// ---- Scaling by a corner ----------------------------------------------------------------------------------

// How big the frame's contents are, without its padding
function sizeOf(f) {
    const pad = PAD * px();
    return { w: Math.max(0, 2 * (f.hw - pad)), h: Math.max(0, 2 * (f.hh - pad)) };
}

export function beginScale(sel, f, corner, fromMiddle, before) {
    const anchor = fromMiddle ? { x: f.cx, y: f.cy } : framePoint(f, -corner.su * f.hw, -corner.sv * f.hh);
    const size = sizeOf(f);
    return {
        mode: 'scale', before, anchor,
        reach: { x: corner.x - anchor.x, y: corner.y - anchor.y }, // the corner from the anchor, at the start
        scaled: 1,
        limits: scaleLimits(sel, size.w, size.h, WORLD.w, WORLD.h),
        size,
        at: { x: corner.x, y: corner.y }
    };
}

export function dragScale(drag, sel, pt, snap) {
    drag.at = pt;
    const d = drag.reach;
    const dd = d.x * d.x + d.y * d.y;
    if (dd < 1e-9) return;
    // How far along the corner's diagonal the pointer is, from the anchor
    let k = ((pt.x - drag.anchor.x) * d.x + (pt.y - drag.anchor.y) * d.y) / dd;
    if (snap) k = Math.max(SCALE_STEP, Math.round(k / SCALE_STEP) * SCALE_STEP);
    k = Math.min(drag.limits.most, Math.max(drag.limits.least, k));
    scaleBodies(sel, drag.anchor, k / drag.scaled);
    drag.scaled = k;
}

// ---- Turning by the handle --------------------------------------------------------------------------------

export function beginTurn(sel, f, pt, before) {
    return {
        mode: 'turn', frame: f, pivot: f.pivot, before,
        from: Math.atan2(pt.y - f.pivot.y, pt.x - f.pivot.x),
        turned: 0,
        bodyAngle: sel.length === 1 ? sel[0].angle : null,
        at: pt
    };
}

export function dragTurn(drag, sel, pt, snap) {
    drag.at = pt;
    if (Math.hypot(pt.x - drag.pivot.x, pt.y - drag.pivot.y) < 2 * px()) return; // (no direction at the pivot)
    let t = Math.atan2(pt.y - drag.pivot.y, pt.x - drag.pivot.x) - drag.from;
    // The way round that follows on from the turn so far, so a drag can go past half a turn
    while (t - drag.turned > Math.PI) t -= 2 * Math.PI;
    while (t - drag.turned < -Math.PI) t += 2 * Math.PI;
    if (snap) {
        t = Math.round(t / SNAP) * SNAP;
    } else if (drag.bodyAngle !== null) {
        const now = drag.bodyAngle + t;
        const square = Math.round(now / SQUARE) * SQUARE;
        if (Math.abs(now - square) < SOFT) t = square - drag.bodyAngle;
    }
    turnBodies(sel, drag.pivot, t - drag.turned);
    drag.turned = t;
}

// ---- The cursor -------------------------------------------------------------------------------------------

let cursorBefore = null; // the tool's own cursor, while a handle's cursor stands in for it
let cursorShown = null;

// handle: what handleUnder gave ('turn', a resize cursor) or null for the tool's own cursor
export function showHandleCursor(handle) {
    const want = handle === 'turn' ? TURN_CURSOR : handle;
    if (want) {
        if (cursorBefore === null) cursorBefore = canvas.style.cursor;
        canvas.style.cursor = want;
        cursorShown = canvas.style.cursor;
    } else if (cursorBefore !== null) {
        if (canvas.style.cursor === cursorShown) canvas.style.cursor = cursorBefore; // (unless a new tool set its own)
        cursorBefore = null;
        cursorShown = null;
    }
}

// ---- Drawing ----------------------------------------------------------------------------------------------

// The frame as it stands, or while a turn is under way, the frame it started from turned with it (so the frame of
// several objects turns whole instead of growing round them)
function shownFrame(f, drag) {
    if (!drag || drag.mode !== 'turn') return f;
    const s = drag.frame;
    const cos = Math.cos(drag.turned);
    const sin = Math.sin(drag.turned);
    const dx = s.cx - drag.pivot.x;
    const dy = s.cy - drag.pivot.y;
    return { ...s, cx: drag.pivot.x + dx * cos - dy * sin, cy: drag.pivot.y + dx * sin + dy * cos, angle: s.angle + drag.turned };
}

function label(text, at) {
    const k = px();
    ctx.font = `600 ${12 * k}px ui-sans-serif, system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 10 * k;
    const h = 18 * k;
    const x = at.x + 16 * k;
    const y = at.y - 26 * k;
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(9,9,11,0.85)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 5 * k);
    else ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 5 * k, y + h / 2);
}

// The frame, its turn handle, and while turning, the pivot, the arc and the label. drag: state.selectDrag.
export function drawFrame(f, drag) {
    if (!f) return;
    const k = px();
    const shown = shownFrame(f, drag);
    const turning = drag && drag.mode === 'turn';
    ctx.save();
    ctx.lineWidth = 1.25 * k;
    ctx.strokeStyle = COLOR;
    // The box
    ctx.save();
    ctx.translate(shown.cx, shown.cy);
    ctx.rotate(shown.angle);
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.7;
    ctx.strokeRect(-shown.hw, -shown.hh, shown.hw * 2, shown.hh * 2);
    // The stem and the handle
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(0, -shown.hh);
    ctx.lineTo(0, -shown.hh - (STEM - KNOB) * k);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -shown.hh - STEM * k, KNOB * k, 0, Math.PI * 2);
    ctx.fillStyle = turning ? COLOR : '#f0f9ff';
    ctx.fill();
    ctx.stroke();
    // The corner handles (not while turning: the frame is turning about them)
    if (!turning) {
        ctx.fillStyle = '#f0f9ff';
        for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const x = su * shown.hw - CORNER * k;
            const y = sv * shown.hh - CORNER * k;
            ctx.fillRect(x, y, 2 * CORNER * k, 2 * CORNER * k);
            ctx.strokeRect(x, y, 2 * CORNER * k, 2 * CORNER * k);
        }
    }
    ctx.restore();

    if (drag && drag.mode === 'scale') {
        const a = drag.anchor;
        ctx.setLineDash([]);
        ctx.lineWidth = 1.5 * k;
        ctx.beginPath();
        ctx.moveTo(a.x - 6 * k, a.y);
        ctx.lineTo(a.x + 6 * k, a.y);
        ctx.moveTo(a.x, a.y - 6 * k);
        ctx.lineTo(a.x, a.y + 6 * k);
        ctx.stroke();
        const s = drag.scaled;
        const w = Math.round(drag.size.w * s);
        const h = Math.round(drag.size.h * s);
        label(`×${s.toFixed(2)} · ${w}×${h} px`, drag.at);
    }

    if (turning) {
        const p = drag.pivot;
        const r = Math.max(18 * k, Math.hypot(drag.at.x - p.x, drag.at.y - p.y));
        // The sweep from where the drag started
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.arc(p.x, p.y, r, drag.from, drag.from + drag.turned, drag.turned < 0);
        ctx.closePath();
        ctx.fillStyle = FAINT;
        ctx.fill();
        ctx.setLineDash([4 * k, 4 * k]);
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(drag.from) * r, p.y + Math.sin(drag.from) * r);
        ctx.lineTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(drag.from + drag.turned) * r, p.y + Math.sin(drag.from + drag.turned) * r);
        ctx.stroke();
        // The pivot
        ctx.setLineDash([]);
        ctx.lineWidth = 1.5 * k;
        ctx.beginPath();
        ctx.moveTo(p.x - 6 * k, p.y);
        ctx.lineTo(p.x + 6 * k, p.y);
        ctx.moveTo(p.x, p.y - 6 * k);
        ctx.lineTo(p.x, p.y + 6 * k);
        ctx.stroke();
        const turn = Math.round(degrees(drag.turned));
        const text = drag.bodyAngle === null
            ? `${turn > 0 ? '+' : ''}${turn}°`
            : `${shownAngle(drag.bodyAngle + drag.turned)}° (was ${shownAngle(drag.bodyAngle)}°)`;
        label(text, drag.at);
    }
    ctx.restore();
}

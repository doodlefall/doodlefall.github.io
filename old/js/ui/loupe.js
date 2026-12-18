// The touch magnifier: while a finger is down on the world, a round loupe shows the spot under it, twice as big,
// with a crosshair on the exact point, above the finger (or beside it, near the top of the screen) where the finger
// doesn't cover it. It copies the world canvas each frame, so it shows whatever the frame shows: the stroke being
// drawn, a shape's outline, the brush. Options can turn it off (settings.touch.magnifier).
//
// Tools that act on a single tap (AIM_TOOLS) wait, on a touch, for the finger to lift: press, slide to aim with
// the loupe, let go. input/pointer.js does that; this module only shows the loupe.
import { canvas } from '../core/canvas.js';
import { settings } from '../core/settings.js';
import { view } from '../core/view.js';

export const AIM_TOOLS = ['hammer', 'drill', 'magnet', 'portal', 'bomb', 'ball', 'pickup'];

const SIZE = 132; // screen px across
const ZOOM = 2;
const LIFT = 112; // screen px from the finger up to the loupe's middle: clear of a fingertip
const MARGIN = 8; // screen px kept free at the window's edges

let el = null;
let lctx = null;
let finger = null; // { id, x, y }: the finger on the world, in window coordinates

export function initLoupe() {
    el = document.createElement('canvas');
    el.className = 'loupe';
    el.setAttribute('aria-hidden', 'true');
    el.style.display = 'none';
    document.body.appendChild(el);
    lctx = el.getContext('2d');
}

// Does this pointer get a loupe (and do tap tools wait for it to lift)?
export function loupeFor(e) {
    return e.pointerType === 'touch' && e.isPrimary && settings.touch.magnifier;
}

export function loupeActive() {
    return !!finger;
}

export function loupeStart(e) {
    if (!el || !loupeFor(e)) return;
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
    el.style.display = 'block';
    drawLoupe();
}

export function loupeMove(e) {
    if (!finger || e.pointerId !== finger.id) return;
    finger.x = e.clientX;
    finger.y = e.clientY;
}

export function loupeEnd(e) {
    if (!finger || (e && e.pointerId !== finger.id)) return;
    finger = null;
    el.style.display = 'none';
}

// Where the loupe's middle goes: above the finger, or beside it when that would run off the top
function placeFor(x, y) {
    const half = SIZE / 2;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const clampX = v => Math.max(MARGIN + half, Math.min(w - MARGIN - half, v));
    if (y - LIFT - half >= MARGIN) return { x: clampX(x), y: y - LIFT };
    const side = x > w / 2 ? -1 : 1; // the side with more room
    return { x: clampX(x + side * LIFT), y: Math.max(MARGIN + half, Math.min(h - MARGIN - half, y)) };
}

// Each frame while a finger is down, after the world is drawn (loop.js)
export function drawLoupe() {
    if (!finger || !lctx) return;
    const k = view.dpr; // canvas pixels per screen pixel
    const px = Math.round(SIZE * k);
    if (el.width !== px) {
        el.width = px;
        el.height = px;
        el.style.width = `${SIZE}px`;
        el.style.height = `${SIZE}px`;
    }
    const at = placeFor(finger.x, finger.y);
    el.style.transform = `translate(${Math.round(at.x - SIZE / 2)}px, ${Math.round(at.y - SIZE / 2)}px)`;

    // The square of the world canvas around the finger, scaled up to fill the loupe
    const rect = canvas.getBoundingClientRect();
    const src = (SIZE / ZOOM) * k;
    const sx = (finger.x - rect.left) * k - src / 2;
    const sy = (finger.y - rect.top) * k - src / 2;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.fillStyle = '#09090b'; // (past the canvas's edge)
    lctx.fillRect(0, 0, px, px);
    // Only the part that is on the canvas: a source rectangle off its edge isn't drawn the same everywhere
    const x0 = Math.max(0, sx);
    const y0 = Math.max(0, sy);
    const x1 = Math.min(canvas.width, sx + src);
    const y1 = Math.min(canvas.height, sy + src);
    if (x1 > x0 && y1 > y0) {
        const s = px / src;
        lctx.imageSmoothingEnabled = true;
        lctx.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * s, (y0 - sy) * s, (x1 - x0) * s, (y1 - y0) * s);
    }

    // The crosshair: the exact point the finger is on, with a gap in the middle so it doesn't hide it
    const c = px / 2;
    const arm = 14 * k;
    const gap = 4 * k;
    lctx.lineCap = 'round';
    for (const [width, colour] of [[3.5 * k, 'rgba(9,9,11,0.85)'], [1.5 * k, '#ffffff']]) {
        lctx.strokeStyle = colour;
        lctx.lineWidth = width;
        lctx.beginPath();
        lctx.moveTo(c - arm, c); lctx.lineTo(c - gap, c);
        lctx.moveTo(c + gap, c); lctx.lineTo(c + arm, c);
        lctx.moveTo(c, c - arm); lctx.lineTo(c, c - gap);
        lctx.moveTo(c, c + gap); lctx.lineTo(c, c + arm);
        lctx.stroke();
    }
    lctx.fillStyle = '#f43f5e';
    lctx.beginPath();
    lctx.arc(c, c, 1.6 * k, 0, Math.PI * 2);
    lctx.fill();
}

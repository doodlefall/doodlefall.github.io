// The bars around the world, the backdrop with its dot grid and guides, and the terrain rarely change, so
// they are kept as a picture of the whole canvas and copied onto it each frame instead of being drawn
// again. The picture is taken from the canvas itself, the second frame in a row those things come out the
// same, and it is dropped as soon as anything they depend on changes.
import { canvas, ctx } from '../core/canvas.js';
import { lowGraphics } from '../core/settings.js';
import { state } from '../core/state.js';
import { view } from '../core/view.js';
import { terrainKey } from './terrain.js';

let picture = null;
let pictureCtx = null;
let keptKey = null; // what the picture shows (null: there is none)
let lastKey = null; // what the last frame that drew these things itself showed
let frameKey = null;

function dropPicture() {
    keptKey = null;
    lastKey = null;
}

// Everything the bars, the backdrop and the terrain depend on
function keyNow() {
    const guides = state.kaleidoscope && !state.challenge ? state.symmetryAxes : 0;
    return [
        canvas.width, canvas.height, view.scale, view.ox, view.oy, view.dpr, lowGraphics() ? 1 : 0, guides,
        state.floorEnabled ? 1 : 0, terrainKey()
    ].join(',');
}

// Copies the picture onto the canvas when there is one for this frame. Returns false when the frame has to
// draw the bars, the backdrop and the terrain itself; it then calls keepBackdrop() once it has.
export function drawKeptBackdrop() {
    frameKey = keyNow();
    if (frameKey !== keptKey) return false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(picture, 0, 0);
    return true;
}

// Call when the canvas holds this frame's bars, backdrop and terrain and nothing else yet
export function keepBackdrop() {
    if (frameKey !== null && frameKey === lastKey) {
        if (!picture) {
            picture = document.createElement('canvas');
            pictureCtx = picture.getContext('2d', { alpha: false });
            // A graphics card that lost its pictures hands back blank ones
            picture.addEventListener('contextlost', dropPicture);
            picture.addEventListener('contextrestored', dropPicture);
            canvas.addEventListener('contextrestored', dropPicture);
            document.addEventListener('visibilitychange', dropPicture);
        }
        if (picture.width !== canvas.width || picture.height !== canvas.height) {
            picture.width = canvas.width;
            picture.height = canvas.height;
        }
        pictureCtx.drawImage(canvas, 0, 0);
        keptKey = frameKey;
    }
    lastKey = frameKey;
}

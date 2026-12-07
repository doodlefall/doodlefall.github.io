// The fixed world frame and the camera that fits it to the screen.
// Everything in the world lives in WORLD units (1600 x 900), whatever the window size: the camera scales
// that frame to fit the window and centres it, leaving bars on the sides or top and bottom.

export const WORLD = Object.freeze({ w: 1600, h: 900 });

// scale: screen pixels per world unit; ox, oy: where the world's top-left corner sits on the screen;
// dpr: canvas pixels per screen pixel
export const view = { scale: 1, ox: 0, oy: 0, dpr: 1 };

// The most canvas pixels per screen pixel: render/resolution.js lowers it for low graphics, and while the
// graphics card can't keep up
export const MAX_DPR = 2;
let dprLimit = MAX_DPR;
export function setDprLimit(limit) {
    dprLimit = limit;
}

export function fitViewToWindow() {
    const sw = window.innerWidth;
    const sh = window.innerHeight;
    view.dpr = Math.min(window.devicePixelRatio || 1, dprLimit);
    view.scale = Math.min(sw / WORLD.w, sh / WORLD.h);
    view.ox = (sw - WORLD.w * view.scale) / 2;
    view.oy = (sh - WORLD.h * view.scale) / 2;
}

// A point on the screen (CSS pixels from the canvas corner) in world units
export function screenToWorld(sx, sy) {
    return { x: (sx - view.ox) / view.scale, y: (sy - view.oy) / view.scale };
}

// Draw in screen pixels (for the bars around the world)
export function useScreenTransform(ctx) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
}

// Draw in world units
export function useWorldTransform(ctx) {
    const k = view.dpr * view.scale;
    ctx.setTransform(k, 0, 0, k, view.dpr * view.ox, view.dpr * view.oy);
}

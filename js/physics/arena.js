// Canvas sizing and the invisible floor and walls around the world frame.
import { canvas, ctx } from '../core/canvas.js';
import { Bodies, Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { WORLD, fitViewToWindow, view } from '../core/view.js';

export let arenaBounds = [];

// Fits the canvas to the window (again after the window, or how sharp the canvas is, changes)
export function resizeCanvas() {
    fitViewToWindow();
    canvas.width = Math.round(window.innerWidth * view.dpr);
    canvas.height = Math.round(window.innerHeight * view.dpr);
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
}

export function rebuildArenaBoundaries() {
    if (arenaBounds.length > 0) {
        Composite.remove(world, arenaBounds);
        arenaBounds = [];
    }
    if (!state.floorEnabled) return;

    const w = WORLD.w;
    const h = WORLD.h;
    const thickness = 80;

    const floor = Bodies.rectangle(w / 2, h + thickness / 2 - 6, w + 200, thickness, {
        isStatic: true,
        friction: 0.5,
        restitution: 0.6,
        label: 'arenaBound',
        customMeta: { isArenaBound: true }
    });
    const leftWall = Bodies.rectangle(-thickness / 2, h / 2, thickness, h * 2, {
        isStatic: true,
        friction: 0.2,
        restitution: 0.7,
        label: 'arenaBound',
        customMeta: { isArenaBound: true }
    });
    const rightWall = Bodies.rectangle(w + thickness / 2, h / 2, thickness, h * 2, {
        isStatic: true,
        friction: 0.2,
        restitution: 0.7,
        label: 'arenaBound',
        customMeta: { isArenaBound: true }
    });

    arenaBounds = [floor, leftWall, rightWall];
    Composite.add(world, arenaBounds);
}

export function initArena() {
    // The arena is the world frame: a new window size only changes the camera, not the walls
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    rebuildArenaBoundaries();
}

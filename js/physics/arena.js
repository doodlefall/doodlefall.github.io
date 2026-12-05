// Canvas sizing and the invisible floor and walls around the arena.
import { canvas, ctx } from '../core/canvas.js';
import { Bodies, Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';

export let arenaBounds = [];

function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuildArenaBoundaries();
}

export function rebuildArenaBoundaries() {
    if (arenaBounds.length > 0) {
        Composite.remove(world, arenaBounds);
        arenaBounds = [];
    }
    if (!state.floorEnabled) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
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
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
}

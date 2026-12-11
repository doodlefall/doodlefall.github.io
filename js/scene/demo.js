// The live scene behind the main menu and the level select: shapes rain into a funnel of ramps and
// pegs and pile up in a bowl, while a black hole at the side eats whatever drifts close.
import { Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { rebuildArenaBoundaries } from '../physics/arena.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';
import { addWell, makeWell } from '../toys/holes/core.js';
import { clearCanvas } from './editing.js';
import { setGravityState } from './simulation.js';

const SPAWN_EVERY_MS = 520;
const MAX_FALLING = 70;
const KINDS = ['circle', 'rectangle', 'triangle', 'pentagon', 'star', 'circle'];
const COLORS = ['#f43f5e', '#d946ef', '#8b5cf6', '#06b6d4', '#10b981', '#eab308', '#38bdf8', '#fb923c'];

let timer = null;
let spawned = [];

function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
}

function buildStage() {
    const w = WORLD.w;
    const h = WORLD.h;
    const ramp = (pts, color) => createStrokeRigidBody(pts.map(([x, y]) => ({ x: x * w, y: y * h })), 16, color, true);
    const pieces = [
        ramp([[0.08, 0.34], [0.3, 0.46]], '#6366f1'),
        ramp([[0.92, 0.3], [0.68, 0.44]], '#ec4899'),
        ramp([[0.3, 0.72], [0.38, 0.86], [0.62, 0.86], [0.7, 0.72]], '#818cf8')
    ];
    for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 6; i++) {
            const x = (0.36 + i * 0.056 + (row % 2) * 0.028) * w;
            const y = (0.5 + row * 0.07) * h;
            pieces.push(createPrimitiveShape('circle', x, y, 14, 14, '#a78bfa', true));
        }
    }
    return pieces.filter(Boolean);
}

function spawnShape() {
    // Eaten ones are gone already; the oldest of the rest go when there are too many
    spawned = spawned.filter(b => !(b.customMeta && b.customMeta.consumed) && Composite.get(world, b.id, 'body'));
    while (spawned.length >= MAX_FALLING) Composite.remove(world, spawned.shift());
    const size = 22 + Math.random() * 26;
    const body = createPrimitiveShape(pick(KINDS), WORLD.w * (0.15 + Math.random() * 0.7), -40, size, size, pick(COLORS), false);
    if (!body) return;
    Composite.add(world, body);
    spawned.push(body);
}

export function menuDemoRunning() {
    return timer !== null;
}

export function startMenuDemo() {
    if (timer) return;
    clearCanvas(true);
    state.floorEnabled = true;
    rebuildArenaBoundaries();
    Composite.add(world, buildStage());
    addWell(makeWell({ x: WORLD.w * 0.86, y: WORLD.h * 0.66, strength: 1.4 }));
    setGravityState(true, true);
    spawned = [];
    timer = setInterval(spawnShape, SPAWN_EVERY_MS);
}

export function stopMenuDemo() {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
    spawned = [];
    clearCanvas(true);
    setGravityState(false, true);
}

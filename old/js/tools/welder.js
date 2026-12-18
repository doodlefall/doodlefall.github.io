// The welder: drag across the place where two things meet to weld them there. The seam runs across the drag, where
// the first thing the drag crosses gives way to the second; it is a row of beads, each a pin between the two (three
// pins in a row hold them as one, as a weld does), and they no longer collide with each other. The seam glows as it
// cools (render/constraints.js). One weld is one undo step; the eraser takes a weld off as it does any joint.
import { playBurst, playFxNote } from '../audio/audio.js';
import { Constraint, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
import { getUserBodyAtPoint, linkCollisionGroups, worldToLocal } from '../physics/queries.js';
import { burstSparks } from '../toys/common.js';
import { showToast } from '../ui/toast.js';

const STEP = 2; // px between the points tried along the drag
const BEADS = 3;
const MIN_SEAM = 10; // px: the seam is as long as the brush, at least this...
const MAX_SEAM = 32; // ...and at most this

function weldable(b) {
    const m = b && b.customMeta;
    return !!m && !m.isArenaBound && !m.isFluid && !m.isJellyNode && !m.isHero && !m.consumed;
}

// The first two things along the drag from a to b, and where the one gives way to the other; null if it doesn't
// cross two
function meeting(a, b) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(len / STEP));
    let first = null;
    let lastOnFirst = null;
    for (let k = 0; k <= n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        const body = getUserBodyAtPoint(p, true);
        if (!weldable(body)) continue;
        if (!first) first = body;
        if (body === first) {
            lastOnFirst = p;
            continue;
        }
        return { bodyA: first, bodyB: body, at: { x: (lastOnFirst.x + p.x) / 2, y: (lastOnFirst.y + p.y) / 2 } };
    }
    return null;
}

// One weld across the drag from a to b, into made. Returns why it couldn't, or null.
function weld(a, b, made) {
    const hit = meeting(a, b);
    if (!hit) return 'Drag across where two things meet to weld them';
    const { bodyA, bodyB, at } = hit;
    if (bodyA.isStatic && bodyB.isStatic) return 'Both of those are fixed already';
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len; // across the drag
    const ny = (b.x - a.x) / len;
    const seam = Math.max(MIN_SEAM, Math.min(MAX_SEAM, state.brushSize * 1.6));
    linkCollisionGroups(bodyA, bodyB);
    for (let i = 0; i < BEADS; i++) {
        const s = (i / (BEADS - 1) - 0.5) * seam;
        const p = { x: at.x + nx * s, y: at.y + ny * s };
        made.push(Constraint.create({
            bodyA,
            pointA: worldToLocal(bodyA, p),
            bodyB,
            pointB: worldToLocal(bodyB, p),
            length: 0,
            stiffness: 0.95,
            damping: 0.05,
            customMeta: { jointType: 'weld', color: '#9ca3af', glow: 1 }
        }));
    }
    wakeBody(bodyA);
    wakeBody(bodyB);
    burstSparks(at.x, at.y, 14, ['#bfdbfe', '#ffffff', '#fde68a', '#fb923c'], 3.5);
    return null;
}

// Weld across each of these [from, to] drags (one per kaleidoscope copy), as one undo step
export function weldAlong(segments) {
    const made = [];
    let why = null;
    for (const [a, b] of segments) why = weld(a, b, made) || why;
    if (made.length === 0) {
        if (why) showToast(why);
        return false;
    }
    worldAdd(made);
    state.actionHistory.push({ bodies: [], constraints: made });
    playBurst('crack');
    playFxNote('F6', 0.2, 40);
    return true;
}

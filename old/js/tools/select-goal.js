// The Select tool on the level editor's goal zone. A click on the goal (where no object or hole's core is over it)
// selects it, a drag moves it, and the square handles on its corners and sides resize it, never smaller than the
// Goal tool draws one. The goal is selected alone, never with objects or a hole (tools/select.js keeps them apart),
// and each move or resize is one undo step (scene/editing.js).
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { WORLD, view } from '../core/view.js';
import { autoSaveScene } from '../scene/serialize.js';

const LEAST = 40; // px: the smallest goal, as the Goal tool draws it (editor/level.js MIN_GOAL)
const HANDLE = 4.5; // screen px: half a handle's side
const REACH = 12; // screen px: a press this near a handle takes it
const PAD = 3; // screen px between the goal and its dashed box
const COLOR = 'rgba(56,189,248,0.95)';

const px = () => 1 / view.scale; // world units in a screen pixel

// The editor's goal zone ({x, y, w, h}, what the editor saves), or null outside the editor or without one
export function editorGoal() {
    const ed = state.mode === 'editor' && state.editorLevel;
    return (ed && ed.goal) || null;
}

export function goalSelected() {
    if (state.goalSelected && !editorGoal()) state.goalSelected = false;
    return state.goalSelected;
}

function inside(g, pt) {
    return pt.x >= g.x && pt.x <= g.x + g.w && pt.y >= g.y && pt.y <= g.y + g.h;
}

// The eight handles, each with the edges it moves: sx -1 the left, 1 the right, 0 neither; sy the same up and down
function handlesOf(g) {
    const out = [];
    for (const sy of [-1, 0, 1]) {
        for (const sx of [-1, 0, 1]) {
            if (sx !== 0 || sy !== 0) out.push({ sx, sy, x: g.x + ((sx + 1) / 2) * g.w, y: g.y + ((sy + 1) / 2) * g.h });
        }
    }
    return out;
}

function handleAt(g, pt) {
    let best = null;
    let bestD = REACH * px();
    for (const h of handlesOf(g)) {
        const d = Math.hypot(pt.x - h.x, pt.y - h.y);
        if (d <= bestD) {
            best = h;
            bestD = d;
        }
    }
    return best;
}

function cursorOf(h) {
    if (h.sx === 0) return 'ns-resize';
    if (h.sy === 0) return 'ew-resize';
    return h.sx * h.sy > 0 ? 'nwse-resize' : 'nesw-resize';
}

// The cursor over the selected goal's handles, or null
export function goalHandleCursor(pt) {
    const g = goalSelected() && editorGoal();
    const h = g && handleAt(g, pt);
    return h ? cursorOf(h) : null;
}

// A press with the Select tool: the drag it starts on the goal, or null when it isn't for the goal. The selected
// goal's handles come first; the goal itself only where nothing is on top of it (covered: an object or a hole is).
export function goalPointerDown(pt, covered) {
    const g = editorGoal();
    if (!g) return null;
    const handle = goalSelected() ? handleAt(g, pt) : null;
    if (!handle && (covered || !inside(g, pt))) return null;
    return { mode: 'goal', handle, start: pt, from: { ...g }, moved: false };
}

export function goalPointerMove(drag, pt) {
    const g = editorGoal();
    if (!g) return;
    const dx = Math.round(pt.x - drag.start.x);
    const dy = Math.round(pt.y - drag.start.y);
    const f = drag.from;
    if (!drag.handle) {
        g.x = Math.max(0, Math.min(WORLD.w - f.w, f.x + dx));
        g.y = Math.max(0, Math.min(WORLD.h - f.h, f.y + dy));
    } else {
        // The edges the handle holds follow the pointer, within the world and no closer than LEAST to the other side
        // (or than the goal already was, for one smaller than that)
        const { sx, sy } = drag.handle;
        const leastW = Math.min(LEAST, f.w);
        const leastH = Math.min(LEAST, f.h);
        let x0 = f.x, x1 = f.x + f.w, y0 = f.y, y1 = f.y + f.h;
        if (sx < 0) x0 = Math.min(x1 - leastW, Math.max(0, x0 + dx));
        if (sx > 0) x1 = Math.max(x0 + leastW, Math.min(WORLD.w, x1 + dx));
        if (sy < 0) y0 = Math.min(y1 - leastH, Math.max(0, y0 + dy));
        if (sy > 0) y1 = Math.max(y0 + leastH, Math.min(WORLD.h, y1 + dy));
        Object.assign(g, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    drag.moved = true;
}

const sameRect = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

// The move or resize, as one undo step
export function goalPointerUp(drag) {
    const g = editorGoal();
    if (!g || !drag.moved || sameRect(g, drag.from)) return;
    state.actionHistory.push({ bodies: [], constraints: [], goalEdit: { before: drag.from, after: { ...g } } });
    autoSaveScene();
}

function putGoal(rect) {
    if (state.editorLevel) state.editorLevel.goal = { ...rect };
}

export function undoGoalEdit(entry) {
    putGoal(entry.goalEdit.before);
}

export function redoGoalEdit(entry) {
    putGoal(entry.goalEdit.after);
}

// A dashed box round the selected goal with its handles, and its size while a handle is dragged
export function drawGoalSelection(drag) {
    const g = goalSelected() && editorGoal();
    if (!g) return;
    const k = px();
    const pad = PAD * k;
    ctx.save();
    ctx.lineWidth = 1.5 * k;
    ctx.strokeStyle = COLOR;
    ctx.setLineDash([5 * k, 4 * k]);
    ctx.strokeRect(g.x - pad, g.y - pad, g.w + 2 * pad, g.h + 2 * pad);
    ctx.setLineDash([]);
    ctx.fillStyle = '#f0f9ff';
    const s = HANDLE * k;
    for (const h of handlesOf(g)) {
        ctx.fillRect(h.x - s, h.y - s, 2 * s, 2 * s);
        ctx.strokeRect(h.x - s, h.y - s, 2 * s, 2 * s);
    }
    if (drag && drag.mode === 'goal' && drag.handle) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = `600 ${11 * k}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(g.w)} × ${Math.round(g.h)}`, g.x + g.w / 2, g.y + g.h + 18 * k);
    }
    ctx.restore();
}

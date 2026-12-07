// The Select tool: click an object to select it, shift-click to add or drop one, drag across empty space
// for a box that selects everything in it. Dragging a selected object moves the whole selection. The panel
// (ui/select-panel.js) edits what is selected; every edit is one undo step.
import { Body, Composite, world } from '../core/engine.js';
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot, wakeBody } from '../physics/body-utils.js';
import { restoreProps, snapshotProps } from '../physics/body-props.js';
import { autoSaveScene } from '../scene/serialize.js';

// What can be selected: not the arena walls, the golden ball, or single drops of liquid or sand
function selectable(b) {
    const m = b.customMeta;
    return !!m && !m.isArenaBound && !m.isHero && !m.isFluid && !m.consumed;
}

// A jelly is selected whole
function withGroups(bodies) {
    const out = new Set(bodies);
    for (const jg of state.jellyGroups) {
        if (jg.nodes.some(n => out.has(n))) jg.nodes.forEach(n => out.add(n));
    }
    return [...out];
}

function bodyAt(pt) {
    const all = Composite.allBodies(world);
    for (let i = all.length - 1; i >= 0; i--) {
        const b = all[i];
        if (!selectable(b) || !Matter.Bounds.contains(b.bounds, pt)) continue;
        if (Matter.Query.point([b], pt).length > 0) return b;
    }
    return null;
}

// The selection, without anything erased, eaten or undone since
export function selection() {
    if (state.selection.length === 0) return state.selection;
    const present = new Set(Composite.allBodies(world));
    const kept = state.selection.filter(b => present.has(b) && !b.customMeta.consumed);
    if (kept.length !== state.selection.length) setSelection(kept);
    return state.selection;
}

export function setSelection(bodies) {
    state.selection = bodies;
    window.dispatchEvent(new CustomEvent('gravity-sketch:selection'));
}

export function clearSelection() {
    if (state.selection.length > 0 || state.selectDrag) {
        state.selectDrag = null;
        setSelection([]);
    }
}

export function selectAll() {
    setSelection(withGroups(Composite.allBodies(world).filter(selectable)));
}

export function selectPointerDown(pt, shift) {
    const hit = bodyAt(pt);
    if (!hit) {
        state.selectDrag = { mode: 'box', start: pt, end: pt, add: shift };
        return;
    }
    const group = withGroups([hit]);
    const sel = selection();
    if (shift) {
        // Shift-click adds an object, or drops it if it was selected
        const picked = sel.includes(hit);
        setSelection(picked ? sel.filter(b => !group.includes(b)) : [...sel, ...group.filter(b => !sel.includes(b))]);
        if (picked) return;
    } else if (!sel.includes(hit)) {
        setSelection(group);
    }
    // A plain click (no drag) on one of several selected objects selects just that one
    state.selectDrag = { mode: 'move', last: pt, moved: false, narrowTo: shift ? null : group };
}

export function selectPointerMove(pt) {
    const drag = state.selectDrag;
    if (!drag) return;
    if (drag.mode === 'box') {
        drag.end = pt;
        return;
    }
    const dx = pt.x - drag.last.x;
    const dy = pt.y - drag.last.y;
    if (dx === 0 && dy === 0) return;
    drag.last = pt;
    drag.moved = true;
    for (const b of selection()) {
        Body.setPosition(b, { x: b.position.x + dx, y: b.position.y + dy });
        Body.setVelocity(b, { x: 0, y: 0 });
        Body.setAngularVelocity(b, 0);
    }
}

export function selectPointerUp() {
    const drag = state.selectDrag;
    state.selectDrag = null;
    if (!drag) return;
    if (drag.mode === 'move') {
        if (!drag.moved && drag.narrowTo && selection().length > drag.narrowTo.length) setSelection(drag.narrowTo);
        if (drag.moved) {
            selection().forEach(b => {
                wakeBody(b);
                recordPoseSnapshot(b);
            });
            autoSaveScene();
        }
        return;
    }
    const x0 = Math.min(drag.start.x, drag.end.x);
    const x1 = Math.max(drag.start.x, drag.end.x);
    const y0 = Math.min(drag.start.y, drag.end.y);
    const y1 = Math.max(drag.start.y, drag.end.y);
    const prev = drag.add ? selection() : [];
    if (x1 - x0 < 4 && y1 - y0 < 4) {
        // A click on empty space drops the selection (shift-click keeps it)
        if (!drag.add) setSelection([]);
        return;
    }
    // Everything whose centre is in the box
    const inBox = Composite.allBodies(world).filter(b => selectable(b)
        && b.position.x >= x0 && b.position.x <= x1 && b.position.y >= y0 && b.position.y <= y1);
    setSelection(withGroups([...prev, ...inBox.filter(b => !prev.includes(b))]));
}

// ---- Edits as undo steps --------------------------------------------------------------------------
// An edit starts on the first change (a slider's first move) and is kept on the last (its release)
let pending = null;

export function beginEdit() {
    if (pending) return;
    pending = selection().map(b => ({ body: b, before: snapshotProps(b) }));
}

export function endEdit() {
    if (!pending) return;
    const edits = pending
        .map(e => ({ ...e, after: snapshotProps(e.body) }))
        .filter(e => JSON.stringify(e.before) !== JSON.stringify(e.after));
    pending = null;
    if (edits.length === 0) return;
    state.actionHistory.push({ bodies: [], constraints: [], edits });
    autoSaveScene();
}

// One edit applied to every selected body, kept as one undo step
export function editSelection(fn) {
    beginEdit();
    selection().forEach(fn);
    endEdit();
    window.dispatchEvent(new CustomEvent('gravity-sketch:selection'));
}

export function undoEdits(entry) {
    entry.edits.forEach(e => restoreProps(e.body, e.before));
    window.dispatchEvent(new CustomEvent('gravity-sketch:selection'));
}

export function redoEdits(entry) {
    entry.edits.forEach(e => restoreProps(e.body, e.after));
    window.dispatchEvent(new CustomEvent('gravity-sketch:selection'));
}

// ---- Drawing: a dashed box round each selected object, and the selection box being dragged ---------
export function drawSelection() {
    const sel = state.activeTool === 'select' ? selection() : [];
    const drag = state.selectDrag;
    if (sel.length === 0 && !(drag && drag.mode === 'box')) return;
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(56,189,248,0.95)';
    ctx.setLineDash([5, 4]);
    // A jelly gets one box round all its beads
    const boxes = [];
    const inJelly = new Set();
    for (const jg of state.jellyGroups) {
        if (!jg.nodes.some(n => sel.includes(n))) continue;
        jg.nodes.forEach(n => inJelly.add(n));
        boxes.push(jg.nodes.reduce((bx, n) => ({
            x0: Math.min(bx.x0, n.bounds.min.x), y0: Math.min(bx.y0, n.bounds.min.y),
            x1: Math.max(bx.x1, n.bounds.max.x), y1: Math.max(bx.y1, n.bounds.max.y)
        }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
    }
    sel.filter(b => !inJelly.has(b)).forEach(b => boxes.push({ x0: b.bounds.min.x, y0: b.bounds.min.y, x1: b.bounds.max.x, y1: b.bounds.max.y }));
    for (const bx of boxes) ctx.strokeRect(bx.x0 - 3, bx.y0 - 3, bx.x1 - bx.x0 + 6, bx.y1 - bx.y0 + 6);
    if (drag && drag.mode === 'box') {
        const x = Math.min(drag.start.x, drag.end.x);
        const y = Math.min(drag.start.y, drag.end.y);
        const w = Math.abs(drag.end.x - drag.start.x);
        const h = Math.abs(drag.end.y - drag.start.y);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(56,189,248,0.1)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = 'rgba(56,189,248,0.8)';
        ctx.strokeRect(x, y, w, h);
    }
    ctx.restore();
}

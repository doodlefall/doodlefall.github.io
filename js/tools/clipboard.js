// The Select tool's clipboard (docs/select-editing.md, stage 1): copy, cut, paste and duplicate. A copy is a piece of
// a save (scene/serialize.js serializeParts): the selected objects with their joints, jellies, rockets and the holes
// riding on them, as a save keeps them (shape, material, tuning; not fire, heat or wet). It is kept in
// localStorage too, so it outlives a reload and goes between the sandbox, the level editor and My Levels.
// A selected hole is copied on its own.
//
// Paste puts the copy with its middle at the pointer while the pointer is over the world, and otherwise where it
// was copied from, a little further down and right each time. What is pasted is selected and is one undo step.
// Pasting makes pieces, which a level counts: in a level it is off.
import { Body } from '../core/engine.js';
import { canvas } from '../core/canvas.js';
import { state } from '../core/state.js';
import { addParts, autoSaveScene, serializeParts } from '../scene/serialize.js';
import { removeBodies } from '../scene/editing.js';
import { addWell, wellFromSave, wellToSave } from '../toys/holes/core.js';
import { showToast } from '../ui/toast.js';
import { deleteSelectedHole, selectHole, selectedHole, selection, setSelection } from './select.js';

const CLIPBOARD_KEY = 'gravity_sketch_clipboard_v1';
const STEP = 24; // px: each paste away from the pointer, and each duplicate, lands this far down and right

let clip = null; // { parts, centre: {x, y}, pastes }
let overWorld = false; // whether the pointer is over the canvas (a paste lands under it then)

function store() {
    try {
        localStorage.setItem(CLIPBOARD_KEY, JSON.stringify({ parts: clip.parts, centre: clip.centre }));
    } catch (e) {
        // (a copy too big to keep is still kept until the page goes)
    }
}

function load() {
    try {
        const saved = JSON.parse(localStorage.getItem(CLIPBOARD_KEY));
        if (saved && saved.parts && Array.isArray(saved.parts.bodies) && saved.centre) clip = { ...saved, pastes: 0 };
    } catch (e) {
        clip = null;
    }
}

export function hasClipboard() {
    return !!clip;
}

// The middle of these bodies' bounds
function centreOf(bodies) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of bodies) {
        x0 = Math.min(x0, b.bounds.min.x);
        y0 = Math.min(y0, b.bounds.min.y);
        x1 = Math.max(x1, b.bounds.max.x);
        y1 = Math.max(y1, b.bounds.max.y);
    }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

// What is selected as a piece of a save, or null
function selectionParts() {
    const hole = selectedHole();
    if (hole) {
        return { parts: { frame: 'world', exact: true, bodies: [], constraints: [], jellies: [], thrusters: [], attractors: [JSON.parse(JSON.stringify(wellToSave(hole, () => undefined)))] }, centre: { x: hole.x, y: hole.y } };
    }
    const sel = selection();
    if (sel.length === 0) return null;
    const parts = serializeParts(sel);
    if (parts.bodies.length === 0) return null;
    return { parts, centre: centreOf(sel) };
}

const what = n => (n === 0 ? 'the hole' : `${n} object${n === 1 ? '' : 's'}`);

// Returns how many objects it copied (0 for a hole), or -1 when nothing is selected
function copy() {
    const copied = selectionParts();
    if (!copied) return -1;
    clip = { ...copied, pastes: 0 };
    store();
    announce();
    return copied.parts.bodies.length;
}

export function copySelection() {
    const n = copy();
    if (n >= 0) showToast(`Copied ${what(n)}`);
}

export function cutSelection() {
    const hole = selectedHole();
    const sel = selection();
    const n = copy();
    if (n < 0) return;
    if (hole) deleteSelectedHole();
    else {
        removeBodies(sel);
        setSelection([]);
    }
    showToast(`Cut ${what(n)}`);
}

// The piece moved by (dx, dy), with ids of its own: a rope or a car that the original's collision group or car id
// kept together would otherwise pass through the original, or drive with it
function placed(parts, dx, dy) {
    const out = JSON.parse(JSON.stringify(parts));
    const groups = new Map();
    const cars = new Map();
    const group = g => {
        if (!groups.has(g)) groups.set(g, Body.nextGroup(true));
        return groups.get(g);
    };
    const car = id => {
        if (!cars.has(id)) cars.set(id, Math.floor(Math.random() * 1e9));
        return cars.get(id);
    };
    for (const sb of out.bodies) {
        sb.x += dx;
        sb.y += dy;
        if (sb.group && sb.group < 0) sb.group = group(sb.group);
        if (sb.meta && sb.meta.car !== undefined) sb.meta.car = car(sb.meta.car);
    }
    for (const sc of out.constraints) {
        // An end pinned to the world is a point in the world; an end on a body is an offset from it
        if ((sc.idxA === null || sc.idxA === undefined) && sc.pointA) sc.pointA = { x: sc.pointA.x + dx, y: sc.pointA.y + dy };
        if ((sc.idxB === null || sc.idxB === undefined) && sc.pointB) sc.pointB = { x: sc.pointB.x + dx, y: sc.pointB.y + dy };
        if (sc.meta && sc.meta.car !== undefined) sc.meta.car = car(sc.meta.car);
    }
    for (const w of out.attractors) {
        w.x += dx;
        w.y += dy;
    }
    return out;
}

// Puts a piece into the world as one undo step, selected. Returns what it made, or null.
function putParts(parts, dx, dy) {
    const data = placed(parts, dx, dy);
    if (data.bodies.length === 0) {
        // A hole on its own
        const well = data.attractors.length > 0 && wellFromSave(data.attractors[0], () => null);
        if (!well) return null;
        addWell(well);
        state.actionHistory.push({ bodies: [], constraints: [], attractor: well });
        selectHole(well);
        autoSaveScene();
        return { bodies: [], attractors: [well] };
    }
    const made = addParts(data);
    state.actionHistory.push({
        bodies: made.bodies, constraints: made.constraints, jellyGroups: made.jellyGroups,
        thrusters: made.thrusters, attractors: made.attractors
    });
    setSelection(made.bodies);
    autoSaveScene();
    return made;
}

function pasteAllowed() {
    if (!state.challenge) return true;
    showToast('Paste and Duplicate are off in a level');
    return false;
}

export function pasteClipboard() {
    if (!clip) {
        showToast('Nothing copied yet');
        return;
    }
    if (!pasteAllowed()) return;
    let dx, dy;
    if (overWorld && state.pointerPos) {
        dx = state.pointerPos.x - clip.centre.x;
        dy = state.pointerPos.y - clip.centre.y;
    } else {
        clip.pastes++;
        dx = dy = STEP * clip.pastes;
    }
    putParts(clip.parts, dx, dy);
}

// A copy of the selection a little down and right of it, selected; the clipboard is left as it was
export function duplicateSelection() {
    if (!pasteAllowed()) return;
    const copied = selectionParts();
    if (copied) putParts(copied.parts, STEP, STEP);
}

// Alt-drag: a copy of the selection right where it is, selected, for the drag to carry away (one undo step: the
// drag moves only what was just made). False when there is nothing to copy or pasting is off.
export function duplicateInPlace() {
    if (state.challenge) return false;
    const copied = selectionParts();
    return !!(copied && putParts(copied.parts, 0, 0));
}

function announce() {
    window.dispatchEvent(new CustomEvent('gravity-sketch:selection'));
}

export function initClipboard() {
    load();
    canvas.addEventListener('pointerenter', () => { overWorld = true; });
    canvas.addEventListener('pointermove', () => { overWorld = true; });
    canvas.addEventListener('pointerleave', () => { overWorld = false; });
}

// The Terrain tool: drag across the world to lay down a landscape (or draw its surface yourself).
// The drag's ends set where it goes and how high the ground is at each end; a ghost shows the exact shape
// before you let go. The whole landscape is one undo step.
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { overlapsScene } from '../physics/overlap.js';
import { buildGround } from '../terrain/build.js';
import { drawnProfile, profile } from '../terrain/generate.js';
import { showToast } from '../ui/toast.js';

export const TERRAIN_KINDS = {
    hills: { label: 'Hills', emoji: '⛰️', hint: 'Drag across the world: rolling hills from where you press to where you let go.' },
    draw: { label: 'Draw ground', emoji: '✏️', hint: 'Draw the ground line yourself, left to right or right to left. The earth fills in under it.' }
};
export const TERRAIN_KIND_NAMES = Object.keys(TERRAIN_KINDS);

const MIN_SPAN = 60; // px: a shorter drag makes nothing
const FILL_BASE = 0.8; // Fill width puts the base line this far down the world

function options() {
    return { height: state.terrainHeight, roughness: state.terrainRoughness, seed: state.terrainSeed };
}

export function terrainPointerDown(pt) {
    state.terrainDrag = { start: pt, end: pt, raw: [pt] };
}

export function terrainPointerMove(pt) {
    const drag = state.terrainDrag;
    if (!drag) return;
    drag.end = pt;
    if (state.terrainKind === 'draw') {
        const last = drag.raw[drag.raw.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 5) drag.raw.push(pt);
    }
}

// The surface a release would build now, or [] when the drag is too short
export function terrainPreview() {
    const drag = state.terrainDrag;
    if (!drag) return [];
    if (state.terrainKind === 'draw') {
        const pts = drawnProfile(drag.raw);
        return pts.length >= 2 && pts[pts.length - 1].x - pts[0].x >= MIN_SPAN ? pts : [];
    }
    if (Math.abs(drag.end.x - drag.start.x) < MIN_SPAN) return [];
    return profile(state.terrainKind, drag.start.x, drag.end.x, drag.start.y, drag.end.y, options());
}

// Build ground along the points, unless it would land inside something loose. Returns true when built.
function placeGround(points, addDrawn) {
    const bodies = buildGround(points, state.terrainSurface);
    if (bodies.length === 0) return false;
    if (overlapsScene(bodies)) {
        showToast('Something loose is in the way: move it or erase it first');
        return false;
    }
    return addDrawn([{ bodies, constraints: [] }]).length > 0;
}

export function terrainPointerUp(pt, addDrawn) {
    if (!state.terrainDrag) return;
    terrainPointerMove(pt);
    const points = terrainPreview();
    state.terrainDrag = null;
    if (points.length < 2) {
        showToast(state.terrainKind === 'draw' ? 'Draw the ground line across the world' : 'Drag across the world to make terrain');
        return;
    }
    placeGround(points, addDrawn);
}

// One click: the chosen kind across the whole width of the world (drawn ground has no shape to fill with,
// so it makes hills)
export function fillTerrainWidth(addDrawn) {
    const kind = state.terrainKind === 'draw' ? 'hills' : state.terrainKind;
    const y = WORLD.h * FILL_BASE;
    // The ends run off the world's edges, so there is nothing to ease into
    const points = profile(kind, -20, WORLD.w + 20, y, y, { ...options(), easeEnds: false });
    if (placeGround(points, addDrawn)) showToast(`${TERRAIN_KINDS[kind].label} across the world. Ctrl+Z takes them away.`);
}

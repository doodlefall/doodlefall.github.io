// The Terrain tool: drag across the world to lay down a landscape (or draw its surface yourself).
// The drag's ends set where it goes and how high the ground is at each end; a ghost shows the exact shape,
// its ponds and ice before you let go. The whole landscape is one undo step.
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { overlapsScene } from '../physics/overlap.js';
import { buildTerrain, fitPlan } from '../terrain/build.js';
import { drawnProfile, planTerrain, profile } from '../terrain/generate.js';
import { showToast } from '../ui/toast.js';

// surface: what picking the kind switches the surface to; loose: whether it brings loose sand
export const TERRAIN_KINDS = {
    hills: {
        label: 'Hills', emoji: '⛰️', surface: 'earth', loose: false,
        hint: 'Drag across the world: rolling hills from where you press to where you let go, with a pond in the deepest dip, trees and rocks.'
    },
    dunes: {
        label: 'Dunes', emoji: '🏜️', surface: 'sand', loose: true,
        hint: 'Sand dunes with gentle windward slopes and steep lee faces, loose sand on the crests and an oasis or two with palms.'
    },
    road: {
        label: 'Road', emoji: '🛣️', surface: 'asphalt', loose: false,
        hint: 'A road with low rolls, wooden crates to smash and a rubber speed bump. Its grade follows your drag, kept gentle enough to drive up.'
    },
    icelake: {
        label: 'Ice Lake', emoji: '🧊', surface: 'earth', loose: false,
        hint: 'A lake between two banks with a slab of ice across it and pines on the banks. Cars slide over it; heat melts it into the water.'
    },
    mountains: {
        label: 'Mountains', emoji: '🏔️', surface: 'stone', loose: false,
        hint: 'Tall, steep stone peaks with snow on top, a tunnel through one tall enough, boulders on the ledges, pines and a coal seam in one face.'
    },
    bridge: {
        label: 'Bridge', emoji: '🌉', surface: 'stone', loose: false,
        hint: 'Two stone cliffs with a river below and a wooden suspension bridge across. Its hangers snap under too much weight, and fire brings it down.'
    },
    stunt: {
        label: 'Stunt Park', emoji: '🏁', surface: 'asphalt', loose: false,
        hint: 'Drive it left to right: a kicker ramp over a pit, a landing ramp, a row of TNT, a rubber hump that throws you up and a tall glass pane to knock down.'
    },
    volcano: {
        label: 'Volcano', emoji: '🌋', surface: 'stone', loose: false,
        hint: 'One stone cone with a crater of lava at the top and a tunnel under it. Pour water in and the lava turns to obsidian.'
    },
    draw: {
        label: 'Draw', emoji: '✏️', surface: null, loose: null,
        hint: 'Draw the ground line yourself, left to right or right to left. The earth fills in under it, and water pools in its dips.'
    }
};
export const TERRAIN_KIND_NAMES = Object.keys(TERRAIN_KINDS);

const MIN_SPAN = 60; // px: a shorter drag makes nothing
const FILL_BASE = 0.8; // Fill width puts the base line this far down the world
const FILL_LAKE_BASE = 0.62; // ...higher for a lake, so there is room for its basin
const FILL_PEAK_BASE = 0.88; // ...lower for mountains and a volcano, so they have room to rise
const FILL_CLIFF_BASE = 0.55; // ...higher for a bridge, so its ravine has room under it

function options() {
    return { height: state.terrainHeight, roughness: state.terrainRoughness, seed: state.terrainSeed };
}

// Ponds, ice and loose sand for a surface, with its water fitted into the drop budget
function planFor(kind, points) {
    const opts = { ponds: state.terrainPonds, props: state.terrainProps, seed: state.terrainSeed, lava: state.terrainLava, tunnel: state.terrainTunnel };
    return fitPlan(planTerrain(kind, points, opts), { loose: state.terrainLoose });
}

// Picking a kind brings its own surface and loose sand (Draw keeps whatever was picked)
export function setTerrainKind(kind) {
    const k = TERRAIN_KINDS[kind];
    if (!k) return;
    state.terrainKind = kind;
    if (k.surface) state.terrainSurface = k.surface;
    if (k.loose !== null) state.terrainLoose = k.loose;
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

// The whole plan a release would build now (surface, ponds, ice), worked out once per drag position
let planCache = { key: '', plan: null };

export function terrainPlanPreview() {
    const drag = state.terrainDrag;
    if (!drag) return null;
    const key = [state.terrainKind, drag.start.x, drag.start.y, drag.end.x, drag.end.y, drag.raw.length,
        state.terrainHeight, state.terrainRoughness, state.terrainSeed, state.terrainPonds, state.terrainLoose,
        state.terrainProps, state.terrainLava, state.terrainTunnel].join(',');
    if (planCache.key !== key) {
        const points = terrainPreview();
        planCache = { key, plan: points.length >= 2 ? planFor(state.terrainKind, points) : null };
    }
    return planCache.plan;
}

// Build a plan, unless its ground would land inside something loose. Once built it says done (when given
// a message), or why some water was left out, which matters more.
function placePlan(plan, addDrawn, done = null) {
    const { ground, drops, props, bridge, note } = buildTerrain(plan, state.terrainSurface);
    if (ground.length === 0) return false;
    if (overlapsScene(ground)) {
        showToast('Something loose is in the way: move it or erase it first');
        return false;
    }
    // A tree or rock that would land in something already there is simply left out, all of it
    const clear = props.filter(bodies => !overlapsScene(bodies)).flat();
    // ...and so is a bridge, with its joints
    const span = bridge && !overlapsScene([...bridge.fixed, ...bridge.loose]) ? bridge : { fixed: [], loose: [], constraints: [] };
    const bodies = [...ground, ...span.fixed, ...clear, ...span.loose, ...drops];
    const built = addDrawn([{ bodies, constraints: span.constraints }]).length > 0;
    if (built && (note || done)) showToast(note || done);
}

export function terrainPointerUp(pt, addDrawn) {
    if (!state.terrainDrag) return;
    terrainPointerMove(pt);
    const plan = terrainPlanPreview();
    state.terrainDrag = null;
    planCache = { key: '', plan: null };
    if (!plan) {
        showToast(state.terrainKind === 'draw' ? 'Draw the ground line across the world' : 'Drag across the world to make terrain');
        return;
    }
    placePlan(plan, addDrawn);
}

// One click: the chosen kind across the whole width of the world (drawn ground has no shape to fill with,
// so it makes hills)
export function fillTerrainWidth(addDrawn) {
    const kind = state.terrainKind === 'draw' ? 'hills' : state.terrainKind;
    const base = kind === 'icelake' ? FILL_LAKE_BASE : kind === 'bridge' ? FILL_CLIFF_BASE
        : kind === 'mountains' || kind === 'volcano' ? FILL_PEAK_BASE : FILL_BASE;
    const y = WORLD.h * base;
    // The ends run off the world's edges, so there is nothing to ease into
    const points = profile(kind, -20, WORLD.w + 20, y, y, { ...options(), easeEnds: false });
    const plan = planFor(kind, points);
    placePlan(plan, addDrawn, `${TERRAIN_KINDS[kind].label} across the world. Ctrl+Z takes it away.`);
}

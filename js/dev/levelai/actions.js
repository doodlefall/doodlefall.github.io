// Level AI, stage 1 (docs/level-ai.md): the player's tools as data. An action is { tool, args } in world
// coordinates; applyAction plays it through the game's own pointer handlers (playPointer in
// js/input/pointer.js), so it costs a piece, obeys the level's tools and settings, and is refused where the
// player's drawing would be. The placement tools, by the shape of their arguments:
//   two ends   wall, note, joint             [x1, y1, x2, y2]  a press at one end, let go at the other
//   a box      shape                          [cx, cy, w, h]    the level's shape, w x h around its middle
//   a path     freehand, fluid, spray, chain, [x0, y0, x1, y1, ...] dragged through these points, straight
//              jelly                                            between them (a jelly shorter than 26 px is a block)
//   a point    blackhole, magnet, bomb        [x, y]            a click (a bomb also turns gravity on: Go)
//   a fan      fan                            [x, y, angle]     pressed at x, y, dragged the way it blows
//   two clicks portal                         [ax, ay, bx, by]  the orange portal, then the blue one
// capture() turns the pieces the player has drawn in the level open now back into actions (the recorder).
import { state } from '../../core/state.js';
import { playPointer } from '../../input/pointer.js';

export const FAMILY = {
    wall: 'ends', note: 'ends', joint: 'ends',
    shape: 'box',
    freehand: 'path', fluid: 'path', spray: 'path', chain: 'path', jelly: 'path',
    blackhole: 'point', magnet: 'point', bomb: 'point',
    fan: 'fan',
    portal: 'clicks'
};
export const TOOLS = Object.keys(FAMILY);

const PATH_SPACING = 3; // px between the pointer positions of a drag (ink keeps one every 5 px, rope every 14)

function densify(pts) {
    const path = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / PATH_SPACING));
        for (let k = 1; k <= n; k++) path.push({ x: p.x + (q.x - p.x) * k / n, y: p.y + (q.y - p.y) * k / n });
    }
    return path;
}

// The pointer's strokes for an action, each a press, moves and release (two clicks for portals)
export function strokesOf(action) {
    const a = action.args;
    const family = FAMILY[action.tool];
    if (family === 'ends') return [[{ x: a[0], y: a[1] }, { x: a[2], y: a[3] }]];
    if (family === 'box') return [[{ x: a[0] - a[2] / 2, y: a[1] - a[3] / 2 }, { x: a[0] + a[2] / 2, y: a[1] + a[3] / 2 }]];
    if (family === 'path') {
        const pts = [];
        for (let i = 0; i + 1 < a.length; i += 2) pts.push({ x: a[i], y: a[i + 1] });
        return [densify(pts)];
    }
    if (family === 'point') return [[{ x: a[0], y: a[1] }]];
    if (family === 'fan') return [[{ x: a[0], y: a[1] }, { x: a[0] + Math.cos(a[2]) * 30, y: a[1] + Math.sin(a[2]) * 30 }]];
    if (family === 'clicks') return [[{ x: a[0], y: a[1] }], [{ x: a[2], y: a[3] }]];
    throw new Error(`The level AI can't play the ${action.tool} tool yet`);
}

// Play one action in the level open now (gravity off, before Go). Returns whether it made a piece.
export function applyAction(action) {
    const c = state.challenge;
    const before = c ? c.used + (state.portals ? state.portals.length : 0) : 0;
    const tool = state.activeTool;
    state.activeTool = action.tool;
    state.portalPending = null;
    try {
        for (const stroke of strokesOf(action)) playPointer(stroke);
    } finally {
        state.activeTool = tool;
        state.portalPending = null; // an orange portal left without its blue one makes nothing
    }
    return c ? c.used + (state.portals ? state.portals.length : 0) > before : true;
}

const r1 = x => Math.round(x * 10) / 10;

// Where a stroke body's points are in the world, at its pose before Go (state.initialSnapshots keeps that pose
// for loose bodies; fixed ones never move)
function strokePoints(body) {
    const pose = (!body.isStatic && state.initialSnapshots.get(body.id)) || { x: body.position.x, y: body.position.y, angle: body.angle };
    const cos = Math.cos(pose.angle), sin = Math.sin(pose.angle);
    return body.customMeta.localPoints.map(p => ({ x: pose.x + p.x * cos - p.y * sin, y: pose.y + p.x * sin + p.y * cos }));
}

// The recorder: the player's pieces in the level open now, as actions, in the order they were drawn. Throws
// for a piece it can't describe yet (another tool).
export function capture() {
    const c = state.challenge;
    if (!c) throw new Error('No level is open');
    const actions = [];
    for (const entry of state.actionHistory) {
        if (!entry.challengeStroke) continue;
        if (entry.portal) {
            const pp = entry.portal;
            actions.push({ tool: 'portal', args: [r1(pp.a.x), r1(pp.a.y), r1(pp.b.x), r1(pp.b.y)] });
            continue;
        }
        const bodies = entry.bodies || [];
        if (bodies.length !== 1 || (entry.constraints && entry.constraints.length) || (entry.jellyGroups && entry.jellyGroups.length)) {
            throw new Error('A piece made of several bodies or joints: not a tool the recorder knows yet');
        }
        const b = bodies[0];
        const m = b.customMeta || {};
        if (m.isStroke && b.isStatic && m.localPoints.length === 2) {
            const [p, q] = strokePoints(b);
            actions.push({ tool: 'wall', args: [r1(p.x), r1(p.y), r1(q.x), r1(q.y)] });
        } else if (m.isStroke && !b.isStatic) {
            actions.push({ tool: 'freehand', args: strokePoints(b).flatMap(p => [r1(p.x), r1(p.y)]) });
        } else if (m.shapeKind) {
            const pose = state.initialSnapshots.get(b.id) || b.position;
            const w = m.width || m.radius * 2, h = m.height || m.radius * 2;
            actions.push({ tool: 'shape', args: [r1(pose.x), r1(pose.y), r1(w), r1(h)] });
        } else {
            throw new Error(`A piece the recorder doesn't know yet (${b.label})`);
        }
    }
    return actions;
}

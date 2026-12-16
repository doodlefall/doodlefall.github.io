// Soft-body jelly: building it and keeping its springs and pressure going each step.
import { Bodies, Body, Composite, Constraint, REALISTIC_AIR_FRICTION, REALISTIC_DENSITY, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from './body-utils.js';
import { addForce } from './forces.js';

// Soft-body spring-mass 4x4 Jell-O block & ribbon factories
function getJellySpringParams() {
    if (state.jellyFirmness === 'jiggly') {
        return { edge: 0.10, diag: 0.08, bend: 0.05, damping: 0.02 };
    }
    if (state.jellyFirmness === 'firm') {
        return { edge: 0.30, diag: 0.24, bend: 0.18, damping: 0.045 };
    }
    return { edge: 0.18, diag: 0.14, bend: 0.09, damping: 0.028 };
}

// Signed polygon area (positive = clockwise in screen coordinates)
function computePolygonSignedArea(perimeter) {
    let area = 0;
    const n = perimeter.length;
    for (let i = 0; i < n; i++) {
        const p1 = perimeter[i].position;
        const p2 = perimeter[(i + 1) % n].position;
        area += (p1.x * p2.y - p2.x * p1.y);
    }
    return area * 0.5;
}

// Ensure clockwise winding so outward edge normals are consistently (dy/len, -dx/len)
export function normalizeJellyPerimeter(perimeter) {
    let area = computePolygonSignedArea(perimeter);
    if (area < 0) {
        perimeter.reverse();
        area = -area;
    }
    return Math.max(100, area);
}

// A 4x4 block's bead spacing and bead size. Overlapping perimeter circles eliminate gaps so nodes cannot
// mesh like gear teeth
function blockSizes(size) {
    const spacing = Math.max(16, size * 1.15);
    return { spacing, nodeRadius: Math.max(8, spacing * 0.54) };
}

// A ribbon's bead spacing along its line, half its width, and bead size. Adjacent nodes overlap along the
// ribbon so external shapes slide cleanly off the skin
function ribbonSizes(thickness) {
    const step = Math.max(16, thickness * 0.95);
    const halfW = Math.max(10, thickness * 0.55);
    return { step, halfW, nodeRadius: Math.max(7, Math.max(step, halfW * 2) * 0.52) };
}

// How far a jelly's beads reach out from where it is drawn: a block from its middle, a ribbon from its line
export function jellyBlockReach(size) {
    const { spacing, nodeRadius } = blockSizes(size);
    return spacing * 1.5 + nodeRadius;
}
export function jellyRibbonReach(thickness) {
    const { halfW, nodeRadius } = ribbonSizes(thickness);
    return halfW + nodeRadius;
}

export function createSoftBodyJelly(cx, cy, size, color) {
    const cols = 4;
    const rows = 4;
    const { spacing, nodeRadius } = blockSizes(size);
    const group = state.nextCollisionGroup--;
    const sp = getJellySpringParams();
    const grid = [];
    const nodes = [];
    const constraints = [];

    for (let r = 0; r < rows; r++) {
        const rowArr = [];
        for (let c = 0; c < cols; c++) {
            const x = cx + (c - (cols - 1) / 2) * spacing;
            const y = cy + (r - (rows - 1) / 2) * spacing;
            const node = Bodies.circle(x, y, nodeRadius, {
                restitution: 0.78,
                friction: 0.04,
                frictionStatic: 0.05,
                slop: 0.02,
                density: REALISTIC_DENSITY * 0.85,
                frictionAir: state.gravityEnabled ? REALISTIC_AIR_FRICTION : 0.08,
                collisionFilter: { group },
                customMeta: { color, isJellyNode: true }
            });
            recordPoseSnapshot(node);
            rowArr.push(node);
            nodes.push(node);
        }
        grid.push(rowArr);
    }

    const linkNodes = (a, b, stiff) => {
        const len = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y);
        constraints.push(Constraint.create({
            bodyA: a,
            bodyB: b,
            length: len,
            stiffness: stiff,
            damping: sp.damping,
            customMeta: { color, jointType: 'jelly' }
        }));
    };

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (c + 1 < cols) linkNodes(grid[r][c], grid[r][c + 1], sp.edge);
            if (r + 1 < rows) linkNodes(grid[r][c], grid[r + 1][c], sp.edge);
            if (r + 1 < rows && c + 1 < cols) linkNodes(grid[r][c], grid[r + 1][c + 1], sp.diag);
            if (r + 1 < rows && c - 1 >= 0) linkNodes(grid[r][c], grid[r + 1][c - 1], sp.diag);
            if (c + 2 < cols) linkNodes(grid[r][c], grid[r][c + 2], sp.bend);
            if (r + 2 < rows) linkNodes(grid[r][c], grid[r + 2][c], sp.bend);
        }
    }

    const perimeter = [
        grid[0][0], grid[0][1], grid[0][2], grid[0][3],
        grid[1][3], grid[2][3], grid[3][3],
        grid[3][2], grid[3][1], grid[3][0],
        grid[2][0], grid[1][0]
    ];
    const restArea = normalizeJellyPerimeter(perimeter);

    const jellyGroup = { nodes, perimeter, nodeRadius, color, restArea };
    state.jellyGroups.push(jellyGroup);
    return { bodies: nodes, constraints, jellyGroup };
}

// Longest jelly ribbon, in resampled points: past this the stroke is cut off
const MAX_RIBBON_POINTS = 234;

function resamplePolyline(points, step) {
    if (points.length < 2) return points.slice();
    const out = [points[0]];
    let accum = 0;
    for (let i = 1; i < points.length; i++) {
        let p0 = points[i - 1];
        const p1 = points[i];
        let segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        while (accum + segLen >= step && segLen > 0.001) {
            const t = (step - accum) / segLen;
            const nx = p0.x + (p1.x - p0.x) * t;
            const ny = p0.y + (p1.y - p0.y) * t;
            const np = { x: nx, y: ny };
            out.push(np);
            p0 = np;
            segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
            accum = 0;
        }
        accum += segLen;
    }
    if (out.length < 2) out.push(points[points.length - 1]);
    return out.slice(0, MAX_RIBBON_POINTS);
}

export function createSoftBodyJellyStroke(rawPoints, thickness, color) {
    const { step, halfW, nodeRadius } = ribbonSizes(thickness);
    const pts = resamplePolyline(rawPoints, step);
    if (pts.length < 2) return null;
    const group = state.nextCollisionGroup--;
    const sp = getJellySpringParams();
    const topNodes = [];
    const botNodes = [];
    const constraints = [];

    for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const ty = next.y - prev.y;
        const tLen = Math.hypot(tx, ty) || 1;
        const nx = -ty / tLen;
        const ny = tx / tLen;

        const topPt = { x: pts[i].x + nx * halfW, y: pts[i].y + ny * halfW };
        const botPt = { x: pts[i].x - nx * halfW, y: pts[i].y - ny * halfW };

        const commonOpts = {
            restitution: 0.78,
            friction: 0.04,
            frictionStatic: 0.05,
            slop: 0.02,
            density: REALISTIC_DENSITY * 0.85,
            frictionAir: state.gravityEnabled ? REALISTIC_AIR_FRICTION : 0.08,
            collisionFilter: { group },
            customMeta: { color, isJellyNode: true }
        };

        const tNode = Bodies.circle(topPt.x, topPt.y, nodeRadius, commonOpts);
        const bNode = Bodies.circle(botPt.x, botPt.y, nodeRadius, commonOpts);
        recordPoseSnapshot(tNode);
        recordPoseSnapshot(bNode);
        topNodes.push(tNode);
        botNodes.push(bNode);
    }

    const linkNodes = (a, b, stiff) => {
        const len = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y);
        constraints.push(Constraint.create({
            bodyA: a,
            bodyB: b,
            length: len,
            stiffness: stiff,
            damping: sp.damping,
            customMeta: { color, jointType: 'jelly' }
        }));
    };

    for (let i = 0; i < pts.length; i++) {
        linkNodes(topNodes[i], botNodes[i], sp.edge);
        if (i + 1 < pts.length) {
            linkNodes(topNodes[i], topNodes[i + 1], sp.edge);
            linkNodes(botNodes[i], botNodes[i + 1], sp.edge);
            linkNodes(topNodes[i], botNodes[i + 1], sp.diag);
            linkNodes(botNodes[i], topNodes[i + 1], sp.diag);
        }
        if (i + 2 < pts.length) {
            linkNodes(topNodes[i], topNodes[i + 2], sp.bend);
            linkNodes(botNodes[i], botNodes[i + 2], sp.bend);
        }
    }

    const nodes = [...topNodes, ...botNodes];
    const perimeter = [...topNodes, ...botNodes.slice().reverse()];
    const restArea = normalizeJellyPerimeter(perimeter);

    const jellyGroup = { nodes, perimeter, nodeRadius, color, restArea };
    state.jellyGroups.push(jellyGroup);
    return { bodies: nodes, constraints, jellyGroup };
}

function isGone(b) {
    return !!(b.customMeta && b.customMeta.consumed);
}

// The closed outlines of a jelly, each with the area it wants to keep. A whole jelly has one; a black hole
// can bite it into several pieces.
export function outlinesOf(jg) {
    if (jg.pieces) return jg.pieces;
    if (!jg.whole || jg.whole[0].perimeter !== jg.perimeter) jg.whole = [{ perimeter: jg.perimeter, restArea: jg.restArea }];
    jg.whole[0].restArea = jg.restArea;
    return jg.whole;
}

// After a black hole eats beads (or Rewind brings them back): a jelly is made of the beads still there, and
// splits into separate pieces where nothing holds it together any more. Pieces too small to be a jelly
// are returned, for the black hole to finish off.
export function refreshJellyMembers() {
    const crumbs = [];
    const springs = Composite.allConstraints(world);
    for (const jg of state.jellyGroups) {
        if (!jg.allNodes) {
            jg.allNodes = jg.nodes.slice();
            jg.allPerimeter = jg.perimeter.slice();
            jg.fullRestArea = jg.restArea;
        }
        jg.nodes = jg.allNodes.filter(n => !isGone(n));
        jg.perimeter = jg.allPerimeter.filter(n => !isGone(n));
        jg.restArea = jg.fullRestArea * (jg.perimeter.length / jg.allPerimeter.length);
        if (jg.nodes.length === jg.allNodes.length) {
            jg.pieces = null;
            continue;
        }
        // Pieces = beads still joined by springs
        const own = new Set(jg.nodes);
        const parent = new Map(jg.nodes.map(n => [n, n]));
        const root = n => {
            while (parent.get(n) !== n) n = parent.get(n);
            return n;
        };
        springs.forEach(c => {
            if (own.has(c.bodyA) && own.has(c.bodyB)) parent.set(root(c.bodyA), root(c.bodyB));
        });
        const pieceOf = new Map(jg.nodes.map(n => [n, root(n)]));
        const roots = [...new Set(pieceOf.values())];
        jg.pieces = [];
        roots.forEach(r => {
            // The outline keeps the jelly's own order, so a bitten ribbon closes up at the bite
            const perim = jg.perimeter.filter(n => pieceOf.get(n) === r);
            if (perim.length < 3) crumbs.push(...jg.nodes.filter(n => pieceOf.get(n) === r));
            else jg.pieces.push({ perimeter: perim, restArea: jg.fullRestArea * (perim.length / jg.allPerimeter.length) });
        });
    }
    return crumbs;
}

// A jelly without these springs of its own (snapped by the laser: tools/laser.js), as the jellies it falls into:
// the beads still joined, each lot keeping its share of the outline in the jelly's own order. Null when it stays in
// one piece, or when a piece would have fewer than three beads on its outline (too small to be a jelly). The jelly
// itself is left as it is: its pieces are new ones, so undo can put it back.
export function splitJelly(jg, snapped) {
    const own = new Set(jg.nodes);
    const parent = new Map(jg.nodes.map(n => [n, n]));
    const root = n => {
        while (parent.get(n) !== n) n = parent.get(n);
        return n;
    };
    for (const c of Composite.allConstraints(world)) {
        if (!snapped.has(c) && own.has(c.bodyA) && own.has(c.bodyB)) parent.set(root(c.bodyA), root(c.bodyB));
    }
    const roots = [...new Set(jg.nodes.map(root))];
    if (roots.length < 2) return null;
    // Its outline's rest area shared out by the pieces' areas now
    const area = perim => Math.abs(computePolygonSignedArea(perim));
    const squeeze = jg.restArea / Math.max(100, area(jg.perimeter));
    const rb = ribbonOf(jg);
    const pieces = [];
    for (const r of roots) {
        const perimeter = jg.perimeter.filter(n => root(n) === r);
        if (perimeter.length < 3) return null;
        let nodes = jg.nodes.filter(n => root(n) === r);
        let ribbon = null;
        if (rb) {
            // A ribbon cut across stays a ribbon (top row, then bottom row) when whole rungs, one after another, are left
            const rungs = [];
            rb.top.forEach((t, i) => { if (root(t) === r && root(rb.bot[i]) === r && own.has(t) && own.has(rb.bot[i])) rungs.push(i); });
            if (rungs.length * 2 === nodes.length && rungs[rungs.length - 1] - rungs[0] === rungs.length - 1) {
                const top = rungs.map(i => rb.top[i]);
                const bot = rungs.map(i => rb.bot[i]);
                nodes = [...top, ...bot];
                ribbon = { top, bot, width: rb.width, sign: rb.sign };
            }
        }
        const restArea = normalizeJellyPerimeter(perimeter) * squeeze;
        pieces.push({ nodes, perimeter, nodeRadius: jg.nodeRadius, color: jg.color, restArea, ribbon });
    }
    return pieces;
}

// Contacts only catch beads that overlap at the end of a step. A bead that moves further than a bead's
// width in one step can pass straight through another, and the jelly ends up tangled.

// Beads may not race through their own jelly: each one's speed relative to the jelly as a whole is capped.
// The jelly as a whole still falls, flies and is thrown at any speed.
function limitInternalSpeed(jg) {
    const nodes = jg.nodes;
    const n = nodes.length;
    if (n === 0) return;
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
        mx += nodes[i].velocity.x;
        my += nodes[i].velocity.y;
    }
    mx /= n;
    my /= n;
    const cap = jg.nodeRadius * 0.9;
    for (let i = 0; i < n; i++) {
        const b = nodes[i];
        if (b === state.grabbedBody || b.isStatic) continue;
        const dvx = b.velocity.x - mx;
        const dvy = b.velocity.y - my;
        const dv = Math.hypot(dvx, dvy);
        if (dv > cap) Body.setVelocity(b, { x: mx + (dvx * cap) / dv, y: my + (dvy * cap) / dv });
    }
}

// A ribbon is two rows of beads, top and bottom, built with the same layout everywhere (also when loaded):
// nodes are [...top, ...bottom] and every bead is on the outline. Square jellies are left alone.
function ribbonOf(jg) {
    if (jg.ribbon !== undefined) return jg.ribbon;
    const all = jg.allNodes || jg.nodes;
    const n = all.length;
    if (n < 4 || n % 2 !== 0 || (jg.allPerimeter || jg.perimeter).length !== n) return (jg.ribbon = null);
    const half = n / 2;
    const top = all.slice(0, half);
    const bot = all.slice(half);
    const widths = top.map((t, i) => Math.hypot(t.position.x - bot[i].position.x, t.position.y - bot[i].position.y)).sort((a, b) => a - b);
    // Which side the top row is on, by majority: a jelly saved while tangled still finds the right way round
    let side = 0;
    for (let i = 0; i < half; i++) side += Math.sign(rungAcross(top, bot, i));
    jg.ribbon = { top, bot, width: widths[Math.floor(half / 2)], sign: side < 0 ? -1 : 1 };
    return jg.ribbon;
}

// How far the top bead of rung i sits from the bottom one, measured across the ribbon (negative = flipped over)
function rungAcross(top, bot, i, out) {
    const last = top.length - 1;
    const a = Math.max(0, i - 1);
    const c = Math.min(last, i + 1);
    let tx = top[c].position.x + bot[c].position.x - top[a].position.x - bot[a].position.x;
    let ty = top[c].position.y + bot[c].position.y - top[a].position.y - bot[a].position.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    if (out) {
        out.x = -ty;
        out.y = tx;
    }
    return (top[i].position.x - bot[i].position.x) * -ty + (top[i].position.y - bot[i].position.y) * tx;
}

// When the two edges of a ribbon cross, the springs alone happily hold the twist. Rungs squashed flat
// or flipped over are pushed back open, so a twisted ribbon unwinds.
const across = { x: 0, y: 0 };
function keepRibbonUntwisted(jg) {
    const rb = ribbonOf(jg);
    if (!rb) return;
    const { top, bot, width, sign } = rb;
    const last = top.length - 1;
    for (let i = 0; i < top.length; i++) {
        if (jg.allNodes) {
            // Leave out rungs next to beads a black hole has eaten
            const a = Math.max(0, i - 1);
            const c = Math.min(last, i + 1);
            if (isGone(top[a]) || isGone(top[i]) || isGone(top[c]) || isGone(bot[a]) || isGone(bot[i]) || isGone(bot[c])) continue;
        }
        const along = rungAcross(top, bot, i, across) * sign;
        if (along > width * 0.35) continue;
        const nx = across.x * sign;
        const ny = across.y * sign;
        const push = Math.min((width - along) * 0.2, width * 0.5) * 0.5;
        const t = top[i];
        const b = bot[i];
        if (!t.isStatic) Body.setPosition(t, { x: t.position.x + nx * push, y: t.position.y + ny * push });
        if (!b.isStatic) Body.setPosition(b, { x: b.position.x - nx * push, y: b.position.y - ny * push });
    }
}

// Hydrostatic area pressure, so a soft body doesn't fold inside-out, and the beads' speed limit and the
// ribbon's untwisting. Box2D keeps beads apart itself, of one jelly and of two (box2d/body.js): the pushes
// apart that Matter needed are gone.
export function stepSoftBodies() {
    const groups = state.jellyGroups;
    if (groups.length === 0) return;

    // Restore internal volume if compressed or starting to invert: each piece of a bitten jelly on its own
    for (let g = 0; g < groups.length; g++) {
        const jg = groups[g];
        if (jg.perimeter.length < 3) continue;
        const outlines = outlinesOf(jg);
        for (let o = 0; o < outlines.length; o++) {
            const perim = outlines[o].perimeter;
            const restArea = outlines[o].restArea;
            const n = perim.length;
            if (n < 3 || !(restArea > 0)) continue;
            const currArea = computePolygonSignedArea(perim);
            if (currArea < restArea * 0.96) {
                const compressionRatio = Math.min(1.5, (restArea - currArea) / restArea);
                const pressureMag = compressionRatio * 0.00055;
                for (let i = 0; i < n; i++) {
                    const nodeA = perim[i];
                    const nodeB = perim[(i + 1) % n];
                    const dx = nodeB.position.x - nodeA.position.x;
                    const dy = nodeB.position.y - nodeA.position.y;
                    const len = Math.hypot(dx, dy) || 1;
                    // Clockwise outward normal in screen coords
                    const nx = dy / len;
                    const ny = -dx / len;
                    const fx = nx * pressureMag * len * 0.5;
                    const fy = ny * pressureMag * len * 0.5;
                    addForce(nodeA, fx, fy, nodeA.position);
                    addForce(nodeB, fx, fy, nodeB.position);
                }
            }
        }
    }

    for (let g = 0; g < groups.length; g++) {
        limitInternalSpeed(groups[g]);
        keepRibbonUntwisted(groups[g]);
    }
}

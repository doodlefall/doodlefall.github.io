// Soft-body jelly: building it and keeping its springs and pressure going each step.
import { Bodies, Body, Composite, Constraint, REALISTIC_AIR_FRICTION, REALISTIC_DENSITY, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from './body-utils.js';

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

export function createSoftBodyJelly(cx, cy, size, color) {
    const cols = 4;
    const rows = 4;
    const spacing = Math.max(16, size * 1.15);
    // Overlapping perimeter circles eliminate gaps so nodes cannot mesh like gear teeth
    const nodeRadius = Math.max(8, spacing * 0.54);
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
const MAX_RIBBON_POINTS = 78;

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
    const step = Math.max(16, thickness * 0.95);
    const pts = resamplePolyline(rawPoints, step);
    if (pts.length < 2) return null;

    const halfW = Math.max(10, thickness * 0.55);
    // Overlap adjacent nodes along the ribbon so external shapes slide cleanly off the skin
    const nodeRadius = Math.max(7, Math.max(step, halfW * 2) * 0.52);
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

// Which beads of a jelly are joined by one of its own springs: those sit close together on purpose
function springLinks(jg) {
    if (jg.links) return jg.links;
    const own = new Set(jg.nodes);
    const links = new Map();
    const add = (a, b) => {
        if (!links.has(a.id)) links.set(a.id, new Set());
        links.get(a.id).add(b.id);
    };
    Composite.allConstraints(world).forEach(c => {
        if (own.has(c.bodyA) && own.has(c.bodyB)) {
            add(c.bodyA, c.bodyB);
            add(c.bodyB, c.bodyA);
        }
    });
    // Springs are added to the world just after the jelly is made: try again next step until they are there
    if (links.size > 0) jg.links = links;
    return links;
}

// A jelly's beads share a collision group so its springs can overlap them, which also let a jelly sink
// into itself. Beads that aren't joined push each other apart, so a folded ribbon lies on itself.
function resolveSelfContact(jg) {
    const nodes = jg.nodes;
    if (nodes.length < 4) return;
    const links = springLinks(jg);
    const minDist = jg.nodeRadius * 2 * 0.95;
    const sorted = nodes.slice().sort((a, b) => a.position.x - b.position.x);
    for (let i = 0; i < sorted.length; i++) {
        const a = sorted[i];
        const near = links.get(a.id);
        for (let j = i + 1; j < sorted.length; j++) {
            const b = sorted[j];
            const dx = b.position.x - a.position.x;
            if (dx >= minDist) break;
            const dy = b.position.y - a.position.y;
            if (dy >= minDist || dy <= -minDist) continue;
            const distSq = dx * dx + dy * dy;
            if (distSq >= minDist * minDist || (near && near.has(b.id))) continue;
            const dist = Math.sqrt(distSq) || 0.001;
            const nx = distSq > 0 ? dx / dist : 1;
            const ny = distSq > 0 ? dy / dist : 0;
            // Gentle, so a ribbon drawn across itself untangles instead of exploding
            const push = Math.min((minDist - dist) * 0.5, 4);
            Body.setPosition(a, { x: a.position.x - nx * push, y: a.position.y - ny * push });
            Body.setPosition(b, { x: b.position.x + nx * push, y: b.position.y + ny * push });
            // Stop them closing in on each other, like any other contact
            const closing = (b.velocity.x - a.velocity.x) * nx + (b.velocity.y - a.velocity.y) * ny;
            if (closing < 0) {
                const imp = -closing * 0.5;
                Body.setVelocity(a, { x: a.velocity.x - nx * imp, y: a.velocity.y - ny * imp });
                Body.setVelocity(b, { x: b.velocity.x + nx * imp, y: b.velocity.y + ny * imp });
            }
        }
    }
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

// Contacts only catch beads that overlap at the end of a step. A bead that moves further than a bead's
// width in one step can pass straight through another, and the jelly ends up tangled.

// A dragged bead moves towards the pointer by at most 0.9 of a bead's radius per step, so it can't jump through the jelly
function walkGrabbedBead() {
    const b = state.grabbedBody;
    const target = state.grabTarget;
    if (!b || !target || !(b.customMeta && b.customMeta.isJellyNode)) return;
    if (isGone(b)) {
        state.grabbedBody = null;
        state.grabTarget = null;
        return;
    }
    const jg = state.jellyGroups.find(g => g.nodes.includes(b));
    const maxStep = (jg ? jg.nodeRadius : 8) * 0.9;
    const dx = target.x - b.position.x;
    const dy = target.y - b.position.y;
    const dist = Math.hypot(dx, dy);
    const k = dist > maxStep ? maxStep / dist : 1;
    Body.setPosition(b, { x: b.position.x + dx * k, y: b.position.y + dy * k });
    Body.setVelocity(b, { x: 0, y: 0 });
    if (!state.gravityEnabled) recordPoseSnapshot(b);
}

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

// Continuous perimeter edge repulsion & hydrostatic area pressure so soft bodies never interlock or fold inside-out
export function stepSoftBodies() {
    const groups = state.jellyGroups;
    if (groups.length === 0) return;

    const boundsList = [];

    // 1. Hydrostatic internal area pressure & bounding-box calculation
    for (let g = 0; g < groups.length; g++) {
        const jg = groups[g];
        const perim = jg.perimeter;
        const n = perim.length;
        if (n < 3) {
            boundsList.push(null);
            continue;
        }

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < n; i++) {
            const p = perim[i].position;
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
        const pad = jg.nodeRadius * 2.2;
        boundsList.push({ minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad });

        // Restore internal volume if compressed or starting to invert: each piece of a bitten jelly on its own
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
                    Body.applyForce(nodeA, nodeA.position, { x: fx, y: fy });
                    Body.applyForce(nodeB, nodeB.position, { x: fx, y: fy });
                }
            }
        }
    }

    // 2. Continuous perimeter edge-to-node separation between colliding soft bodies
    const resolveEdgeVsNodes = (edgeGroup, nodeGroup) => {
        const outlines = outlinesOf(edgeGroup);
        for (let o = 0; o < outlines.length; o++) resolveOutlineVsNodes(outlines[o].perimeter, edgeGroup, nodeGroup);
    };
    const resolveOutlineVsNodes = (perimA, edgeGroup, nodeGroup) => {
        const perimB = nodeGroup.perimeter;
        const nA = perimA.length;
        const nB = perimB.length;
        const minDist = edgeGroup.nodeRadius + nodeGroup.nodeRadius - 1.0;
        const minDistSq = minDist * minDist;

        for (let i = 0; i < nA; i++) {
            const nodeA1 = perimA[i];
            const nodeA2 = perimA[(i + 1) % nA];
            const ax = nodeA1.position.x;
            const ay = nodeA1.position.y;
            const dx = nodeA2.position.x - ax;
            const dy = nodeA2.position.y - ay;
            const segLenSq = dx * dx + dy * dy;
            if (segLenSq < 0.001) continue;
            const segLen = Math.sqrt(segLenSq);
            const outNx = dy / segLen;
            const outNy = -dx / segLen;

            for (let j = 0; j < nB; j++) {
                const nodeP = perimB[j];
                const px = nodeP.position.x;
                const py = nodeP.position.y;

                let t = ((px - ax) * dx + (py - ay) * dy) / segLenSq;
                if (t < 0) t = 0;
                else if (t > 1) t = 1;

                const cx = ax + t * dx;
                const cy = ay + t * dy;
                const vx = px - cx;
                const vy = py - cy;
                const distSq = vx * vx + vy * vy;

                if (distSq < minDistSq) {
                    const dist = Math.sqrt(distSq) || 0.001;
                    // Prefer pushing along the outward edge normal if nodeP slipped slightly past the centerline
                    const sideDot = vx * outNx + vy * outNy;
                    const pushX = sideDot < 0 ? outNx : vx / dist;
                    const pushY = sideDot < 0 ? outNy : vy / dist;
                    const overlap = sideDot < 0 ? (minDist + Math.abs(sideDot)) : (minDist - dist);
                    const correction = Math.min(overlap * 0.42, 6.0);

                    const w1 = 1 - t;
                    const w2 = t;
                    Body.setPosition(nodeP, {
                        x: px + pushX * correction * 0.6,
                        y: py + pushY * correction * 0.6
                    });
                    Body.setPosition(nodeA1, {
                        x: ax - pushX * correction * 0.4 * w1,
                        y: ay - pushY * correction * 0.4 * w1
                    });
                    Body.setPosition(nodeA2, {
                        x: nodeA2.position.x - pushX * correction * 0.4 * w2,
                        y: nodeA2.position.y - pushY * correction * 0.4 * w2
                    });

                    // Dampen inward relative velocity along the surface normal so jellies glide cleanly
                    const edgeVx = nodeA1.velocity.x * w1 + nodeA2.velocity.x * w2;
                    const edgeVy = nodeA1.velocity.y * w1 + nodeA2.velocity.y * w2;
                    const relVn = (nodeP.velocity.x - edgeVx) * pushX + (nodeP.velocity.y - edgeVy) * pushY;
                    if (relVn < 0) {
                        const impulse = -relVn * 0.55;
                        Body.setVelocity(nodeP, {
                            x: nodeP.velocity.x + pushX * impulse,
                            y: nodeP.velocity.y + pushY * impulse
                        });
                    }
                }
            }
        }
    };

    walkGrabbedBead();
    for (let g = 0; g < groups.length; g++) {
        limitInternalSpeed(groups[g]);
        keepRibbonUntwisted(groups[g]);
        resolveSelfContact(groups[g]);
    }

    for (let a = 0; a < groups.length; a++) {
        const bA = boundsList[a];
        if (!bA) continue;
        for (let b = a + 1; b < groups.length; b++) {
            const bB = boundsList[b];
            if (!bB) continue;
            if (bA.maxX < bB.minX || bA.minX > bB.maxX || bA.maxY < bB.minY || bA.minY > bB.maxY) {
                continue;
            }
            resolveEdgeVsNodes(groups[a], groups[b]);
            resolveEdgeVsNodes(groups[b], groups[a]);
        }
    }
}

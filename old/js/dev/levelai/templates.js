// Level AI, stage 5 (docs/level-ai.md): templates, one per kind of puzzle, each a small layout with random sizes
// and places plus the tools that fit it. They make levels from scratch, where mutate() in generate.js only
// rearranges the campaign's. A template returns a level in the editor's format (v4) with no pieces counted yet:
// the generator keeps it only once the solver solves it, and sets pieces and par from that.
//     const t = await import('/js/dev/levelai/templates.js');
//     t.makeTemplate('gap', rand)   or   t.randomTemplate(rand)
const r1 = x => Math.round(x * 10) / 10;
const WALL = '#818cf8', CUP = '#a78bfa', SPIKES = '#ef4444';

// A fixed stroke through world points. Its x, y is where the game puts the body's centre: the stroke's segments'
// midpoints weighted by their lengths (what the body is built from), and its points are relative to that
function stroke(points, { thickness = 16, color = WALL, hazard = false } = {}) {
    let len = 0, cx = 0, cy = 0;
    for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1], [bx, by] = points[i];
        const l = Math.hypot(bx - ax, by - ay);
        len += l;
        cx += (ax + bx) / 2 * l;
        cy += (ay + by) / 2 * l;
    }
    cx /= len; cy /= len;
    return {
        x: r1(cx), y: r1(cy), angle: 0, isStatic: true, restitution: 0, friction: 1, group: 0, circleRadius: null,
        frictionStatic: 0.5, slop: 0.08,
        meta: { color, isStroke: true, thickness, localPoints: points.map(([x, y]) => ({ x: r1(x - cx), y: r1(y - cy) })), ...(hazard ? { hazard: true } : {}) }
    };
}
const spikes = (x1, x2, y) => stroke([[x1, y], [x2, y]], { thickness: 12, color: SPIKES, hazard: true });
const ball = (x, y) => ({
    x: r1(x), y: r1(y), angle: 0, isStatic: false, restitution: 0.25, friction: 0.25, group: 0, circleRadius: 15,
    frictionStatic: 0.5, slop: 0.05, meta: { color: '#facc15', isHero: true, acidProof: true, airFriction: 0.004 }
});
// A cup holding the goal: a floor under it and walls on the sides asked for ('left', 'right')
function cup(goal, sides = ['right']) {
    const { x, y, w, h } = goal;
    const floor = y + h + 7, top = y - 30;
    const pts = [];
    if (sides.includes('left')) pts.push([x - 10, top]);
    pts.push([x - 10, floor], [x + w + 10, floor]);
    if (sides.includes('right')) pts.push([x + w + 10, top]);
    return stroke(pts, { thickness: 14, color: CUP });
}

const between = (rand, lo, hi) => lo + rand() * (hi - lo);
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

const TEMPLATES = {
    // Roll down a ramp; a spiked pit lies between its foot and the goal's ledge
    gap(rand) {
        const rampTop = between(rand, 250, 420), footX = between(rand, 420, 620), footY = between(rand, 520, 640);
        const gapW = between(rand, 160, 380), ledgeY = footY + between(rand, -60, 60);
        const ledgeX = footX + gapW, gw = 110, gx = ledgeX + between(rand, 80, 260);
        const goal = { x: r1(gx), y: r1(ledgeY - 50), w: gw, h: 44 };
        return {
            tools: pick(rand, [['wall'], ['shape'], ['freehand'], ['jelly'], ['portal'], ['blackhole'], ['fluid']]),
            goal,
            bodies: [
                stroke([[footX - 300, rampTop], [footX, footY]]),
                stroke([[ledgeX, ledgeY], [gx - 10, ledgeY]]),
                cup(goal, ['right']),
                spikes(footX + 20, ledgeX - 20, 820),
                ball(footX - 280, rampTop - 30)
            ],
            pickups: rand() < 0.7 ? [{ x: r1(footX + gapW / 2), y: r1(Math.min(footY, ledgeY) - between(rand, 30, 140)) }] : []
        };
    },
    // The ball drops from a shelf onto spikes; the goal is off to one side
    drop(rand) {
        const sx = between(rand, 300, 700), sy = between(rand, 150, 300), side = rand() < 0.5 ? -1 : 1;
        const gx = sx + side * between(rand, 300, 650), gy = between(rand, 560, 720);
        const goal = { x: r1(Math.max(80, Math.min(1400, gx))), y: r1(gy), w: 110, h: 44 };
        return {
            tools: pick(rand, [['wall'], ['freehand'], ['jelly'], ['fan'], ['blackhole'], ['portal'], ['shape']]),
            goal,
            bodies: [
                stroke([[sx - 60, sy - 10], [sx + 20, sy + 10]]), // a tilted shelf the ball rolls off
                cup(goal, ['left', 'right']),
                spikes(60, 1540, 860),
                ball(sx - 40, sy - 40)
            ],
            pickups: rand() < 0.7 ? [{ x: r1((sx + goal.x) / 2 + between(rand, -80, 80)), y: r1(between(rand, sy + 100, gy - 60)) }] : []
        };
    },
    // A tall wall stands between the ball and the goal on the same floor
    wall(rand) {
        const fy = between(rand, 620, 760), bx = between(rand, 150, 400), wx = between(rand, 600, 950);
        const wh = between(rand, 180, 380), gx = wx + between(rand, 150, 450);
        const goal = { x: r1(Math.min(1430, gx)), y: r1(fy - 51), w: 110, h: 44 };
        return {
            tools: pick(rand, [['portal'], ['blackhole'], ['fan'], ['jelly'], ['shape'], ['wall'], ['bomb']]),
            goal,
            bodies: [
                stroke([[bx - 80, fy - 120], [bx + 100, fy], [wx - 10, fy]]), // a slope onto the floor
                stroke([[wx, fy], [wx, fy - wh]], { thickness: 20 }),
                stroke([[wx + 10, fy], [goal.x - 10, fy]]),
                cup(goal, ['right']),
                ball(bx - 60, fy - 150)
            ],
            pickups: rand() < 0.7 ? [{ x: r1(wx), y: r1(fy - wh - between(rand, 40, 120)) }] : []
        };
    },
    // The goal sits up on a high shelf; the ball rolls along the floor below it
    high(rand) {
        const fy = between(rand, 700, 800), gy = fy - between(rand, 200, 400), gx = between(rand, 900, 1300);
        const goal = { x: r1(gx), y: r1(gy), w: 110, h: 44 };
        return {
            tools: pick(rand, [['wall'], ['jelly'], ['fan'], ['blackhole'], ['shape'], ['freehand'], ['portal']]),
            goal,
            bodies: [
                stroke([[100, fy - 250], [400, fy], [1500, fy]]),
                cup(goal, ['left', 'right']),
                stroke([[gx + 55, gy + 51], [gx + 55, fy]], { thickness: 20 }), // the shelf's post
                ball(130, fy - 290)
            ],
            pickups: rand() < 0.7 ? [{ x: r1(gx - between(rand, 100, 300)), y: r1((gy + fy) / 2) }] : []
        };
    },
    // The ball rests in a dip on a high shelf behind a low lip; past the lip a ramp runs down to the goal, over
    // spikes. Nothing moves until something pushes the ball over the lip: a dispenser's stream, a fan, a bomb.
    nudge(rand) {
        const sy = between(rand, 260, 420), bx = between(rand, 220, 480), lip = between(rand, 10, 22);
        const rampEnd = bx + between(rand, 420, 700), gy = Math.min(760, sy + between(rand, 220, 380));
        const goal = { x: r1(Math.min(1400, rampEnd + 20)), y: r1(gy), w: 110, h: 44 };
        const tools = pick(rand, [['dispenser'], ['dispenser'], ['fan'], ['bomb'], ['dispenser', 'wall']]);
        return {
            tools,
            // A dispenser of water or sand, enough to keep pushing for a few seconds
            toolSettings: tools.includes('dispenser')
                ? { dispenserKind: pick(rand, ['water', 'sand']), dispenserRate: 40, dispenserCapacity: 200 }
                : null,
            goal,
            bodies: [
                stroke([[bx - 170, sy - 50], [bx - 30, sy], [bx + 30, sy], [bx + 80, sy - lip]]), // the dip and its lip
                stroke([[bx + 80, sy - lip], [goal.x - 10, goal.y + 40]]), // the ramp down
                cup(goal, ['right']),
                spikes(bx + 120, 1540, 860),
                ball(bx, sy - 24)
            ],
            pickups: rand() < 0.7 ? [{ x: r1((bx + goal.x) / 2), y: r1((sy + gy) / 2 - between(rand, 30, 90)) }] : []
        };
    }
};
export const TEMPLATE_NAMES = Object.keys(TEMPLATES);

export function makeTemplate(name, rand, id = `tpl-${name}`) {
    const t = TEMPLATES[name](rand);
    return {
        version: 4, frame: 'world', exact: true,
        level: {
            id, title: name[0].toUpperCase() + name.slice(1), hint: '', difficulty: 2, pieces: 3, par: 2,
            tools: t.tools, toolSettings: t.toolSettings || null, gravityDir: 'down', goal: t.goal, pickups: t.pickups
        },
        bodies: t.bodies, constraints: [], jellies: [], thrusters: [], attractors: [], portals: []
    };
}
export const randomTemplate = (rand, id) => makeTemplate(pick(rand, TEMPLATE_NAMES), rand, id);

// The liquid lab's scenes, as plain data both sides can build: the particle solver (solver.js) and, for the
// comparison, the game with its own drops (compare.js).
//   boxes: fixed boxes [cx, cy, w, h, angle]     (the world's floor and side walls are added by whoever builds it)
//   fills: blocks of drops at rest { x0, y0, x1, y1, kind, count }, in rows `spacing` px apart from the bottom up
//   pours: streams { x, y, vx, vy, kind, rate (drops a step), count, width }
// The floor's top is at y = 885, as in the game's benchmark scenes.
export const FLOOR = 885;
export const WORLD = { w: 1600, h: 900 };

// Two walls that hold a pool between x0 and x1 (bench.js's basin)
const basin = (x0, x1, height) => [[x0 - 8, 900 - height / 2, 16, height, 0], [x1 + 8, 900 - height / 2, 16, height, 0]];

export const SCENES = {
    // bench.js's deepPool: 1,000 drops between two walls 300 px apart
    pool: {
        boxes: basin(500, 800, 600),
        fills: [{ x0: 500, y0: 0, x1: 800, y1: FLOOR, kind: 'water', count: 1000 }]
    },
    // About the Liquids benchmark's size: 1,500 drops
    pool1500: {
        boxes: basin(400, 900, 700),
        fills: [{ x0: 400, y0: 0, x1: 900, y1: FLOOR, kind: 'water', count: 1500 }]
    },
    pool5000: {
        boxes: basin(200, 1400, 700),
        fills: [{ x0: 200, y0: 0, x1: 1400, y1: FLOOR, kind: 'water', count: 5000 }]
    },
    pool10000: {
        boxes: basin(100, 1500, 880),
        fills: [{ x0: 100, y0: 0, x1: 1500, y1: FLOOR, kind: 'water', count: 10000 }]
    },
    // A tall column let go at the left of a long tank: it falls, runs along the floor and sloshes back
    dam: {
        boxes: basin(100, 1500, 700),
        fills: [{ x0: 100, y0: 0, x1: 400, y1: FLOOR, kind: 'water', count: 2000 }]
    },
    // Two arms joined at the bottom, filled from the left: the right arm should rise to the same level
    utube: {
        boxes: [
            [392, 600, 16, 600, 0], [1008, 600, 16, 600, 0],        // the outer walls
            [700, 560, 300, 520, 0]                                  // the block between the arms, 80 px off the floor
        ],
        fills: [],
        pours: [{ x: 470, y: 250, vx: 0, vy: 3, kind: 'water', rate: 4, count: 3000, width: 60 }]
    },
    // A stream down three ramps into a tub
    ramps: {
        boxes: [
            [500, 260, 420, 14, 0.28], [860, 430, 420, 14, -0.28], [500, 600, 420, 14, 0.28],
            ...basin(560, 1100, 180)
        ],
        fills: [],
        pours: [{ x: 360, y: 120, vx: 1, vy: 2, kind: 'water', rate: 3, count: 2500, width: 40 }]
    },
    // Oil poured onto water, then sand onto both: the light one should float and the heavy one sink
    layers: {
        boxes: basin(500, 1100, 500),
        fills: [{ x0: 500, y0: 0, x1: 1100, y1: FLOOR, kind: 'water', count: 1500 }],
        pours: [
            { x: 650, y: 300, vx: 0, vy: 2, kind: 'oil', rate: 2, count: 700, width: 50, from: 120 },
            { x: 950, y: 300, vx: 0, vy: 2, kind: 'sand', rate: 2, count: 500, width: 50, from: 420 }
        ]
    },
    // Thick lava down a slope next to water down the same slope
    thick: {
        boxes: [[450, 500, 700, 14, 0.2], [1150, 500, 700, 14, 0.2], [800, 600, 16, 600, 0]],
        fills: [],
        pours: [
            { x: 160, y: 300, vx: 0, vy: 2, kind: 'water', rate: 2, count: 900, width: 40 },
            { x: 860, y: 300, vx: 0, vy: 2, kind: 'lava', rate: 2, count: 900, width: 40 }
        ]
    },
    // Rain of a liquid that pulls itself together (surface tension) onto a shelf
    dew: {
        boxes: [[800, 600, 900, 14, 0]],
        fills: [],
        pours: [{ x: 800, y: 150, vx: 0, vy: 1, kind: 'dew', rate: 1, count: 600, width: 700 }]
    }
};

// The world's own floor and side walls, as boxes
export const worldBoxes = () => [
    [WORLD.w / 2, FLOOR + 40, WORLD.w + 200, 80, 0],
    [-40, WORLD.h / 2 - 200, 80, WORLD.h + 800, 0],
    [WORLD.w + 40, WORLD.h / 2 - 200, 80, WORLD.h + 800, 0]
];

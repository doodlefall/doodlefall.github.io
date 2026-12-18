// Preset scenes that show off materials: press Gravity and watch them react (scene/presets.js loads them).
// Built with the level kit (challenges/levels.js) around the world's centre: points are [x, y] offsets.
// Road Trip is built with the Terrain tool's own generator instead, in world coordinates.
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape } from '../physics/factories.js';
import { MATERIALS, applyMaterial } from '../physics/materials.js';
import { kit, makeSpikes } from '../challenges/levels.js';
import { surfaceAt } from '../terrain/generate.js';
import { terrainStretch } from '../terrain/stretch.js';
import { buildCar, carDefaults } from '../tools/car.js';
import { addWell, builtWell } from '../toys/holes/core.js';

const CX = WORLD.w / 2;
const CY = WORLD.h / 2;
const P = (x, y) => ({ x: CX + x, y: CY + y });

function ball(x, y, r, material) {
    const c = P(x, y);
    const body = createPrimitiveShape('circle', c.x, c.y, r * 2, r * 2, MATERIALS[material].color, false);
    return applyMaterial(body, material);
}

// A floor or frame that blasts don't break (physics/blast.js): what a preset stands on
function proof(body) {
    body.customMeta.blastProof = true;
    return body;
}

function wood(K, x, y, w, h) {
    return K.block(x, y, w, h, 'wood');
}

export const MATERIAL_PRESETS = {
    // Lava lights the bottom of a wooden tower, the fire spreads up it and up a wooden pole, and when the
    // pole is gone the bucket of water it held up tips into the lava: steam and stone
    bonfire: {
        toast: 'Loaded Bonfire Tower — Turn On Gravity and watch the fire climb!',
        build() {
            const K = kit(P);
            const bodies = [
                K.plank([[-420, 300], [420, 300]], 'stone', true, 18),
                // The lava pit under the tower
                K.plank([[-110, 210], [-110, 292], [110, 292], [110, 210]], 'stone', true, 16),
                ...K.pool(-101, 199, 101, 284, 'lava')
            ];
            // The tower: floors of wooden planks on wooden posts, the first one lying on the lava
            let y = 195;
            for (let floor = 0; floor < 5; floor++) {
                const w = 240 - floor * 26;
                bodies.push(wood(K, 0, y, w, 14));
                bodies.push(wood(K, -w / 2 + 12, y - 37, 14, 60));
                bodies.push(wood(K, w / 2 - 12, y - 37, 14, 60));
                y -= 74;
            }
            bodies.push(wood(K, 0, y, 120, 14));
            // A stone bucket of water up top rests on a stone bracket and on a fixed wooden pole beside the
            // tower. The pole catches fire from the bottom floor; when it burns away, the bucket tips over
            // and pours into the lava.
            const floorY = y - 20;
            bodies.push(
                K.plank([[126, 188], [126, floorY + 9]], 'wood', true, 14),
                K.plank([[178, floorY + 8], [206, floorY + 8]], 'stone', true, 12),
                K.plank([[70, floorY - 80], [70, floorY - 4], [192, floorY - 4], [192, floorY - 80]], 'stone', false, 12),
                ...K.pool(78, floorY - 70, 184, floorY - 11, 'water')
            );
            return { bodies };
        }
    },

    // A drop of lava lights the first TNT; the row goes off one after another through glass, balloons
    // and a wooden fort
    demolition: {
        toast: 'Loaded Demolition Row — Turn On Gravity to light the fuse!',
        build() {
            const K = kit(P);
            const bodies = [proof(K.plank([[-560, 260], [560, 260]], 'stone', true, 18))];
            const xs = [-470, -360, -250, -140, -30, 80];
            xs.forEach((x, i) => {
                bodies.push(K.tnt(x, 233));
                // A glass pane after each one, and a balloon tied to the ground
                if (i < xs.length - 1) {
                    bodies.push(K.block(x + 55, 216, 10, 70, 'glass'));
                    bodies.push(...K.balloon(x + 55, 80, 18, null, { x: x + 55, y: 250 }));
                }
            });
            // A few drops of lava right over the first TNT
            bodies.push(...K.pool(-484, 150, -456, 205, 'lava'));
            // The wooden fort at the end, with a glass window and a stone on top
            const fx = 210;
            for (let row = 0; row < 4; row++) {
                for (let col = 0; col < 3; col++) {
                    const glass = row === 2 && col === 1;
                    bodies.push(K.block(fx - 60 + col * 60, 228 - row * 44, 56, 40, glass ? 'glass' : 'wood'));
                }
            }
            bodies.push(K.block(fx, 228 - 4 * 44 + 4, 70, 40, 'stone'));
            bodies.push(ball(fx + 160, 236, 18, 'rubber'), ball(fx + 210, 236, 18, 'rubber'));
            return { bodies };
        }
    },

    // One block of TNT and a panel of each material behind one another, the weakest nearest, each taller than the
    // one before so the blast reaches it over the top: glass and ice burst, paper shreds, wood splinters or
    // cracks, stone and metal stand
    demolitionYard: {
        toast: 'Loaded Demolition Yard — Turn On Gravity: what breaks, what cracks, what stands?',
        build() {
            const K = kit(P);
            const ground = 260;
            const bodies = [proof(K.plank([[-560, ground], [560, ground]], 'stone', true, 18))];
            const cx = -380;
            bodies.push(K.tnt(cx, ground - 9 - 18));
            bodies.push(...K.pool(cx - 12, ground - 110, cx + 12, ground - 60, 'lava'));
            const panels = [['glass', 14], ['ice', 14], ['paper', 8], ['charcoal', 14], ['wood', 14], ['coal', 14],
                ['stone', 30], ['metal', 8], ['rubber', 14]];
            panels.forEach(([material, w], i) => {
                const d = 70 + i * 52;
                const h = 50 + d * 0.5;
                bodies.push(K.block(cx + d, ground - 9 - h / 2, w, h, material));
            });
            return { bodies };
        }
    },

    // A fixed stone barrel closed at one end: the TNT at the bottom can only blow out of the open end, and throws
    // the iron ball in front of it at the glass and the wooden tower
    tntCannon: {
        toast: 'Loaded TNT Cannon — Turn On Gravity: the lava lights the charge!',
        build() {
            const K = kit(P);
            const ground = 260;
            const bodies = [proof(K.plank([[-560, ground], [560, ground]], 'stone', true, 18))];
            const B = { x: -470, y: 200 };
            const a = 20 * Math.PI / 180;
            const u = { x: Math.cos(a), y: -Math.sin(a) }; // along the barrel, to its mouth
            const n = { x: -Math.sin(a), y: -Math.cos(a) }; // across it, upwards
            const W = 37;
            const L = 240;
            const at = (s, t) => [B.x + u.x * s + n.x * t, B.y + u.y * s + n.y * t];
            bodies.push(proof(K.plank([at(L, W), at(0, W), at(0, -W), at(L, -W)], 'stone', true, 14)));
            const t = at(26, -8);
            bodies.push(K.tnt(t[0], t[1]));
            const lava = at(62, -10);
            bodies.push(...K.pool(lava[0] - 8, lava[1] - 8, lava[0] + 8, lava[1] + 8, 'lava'));
            const b = at(100, -10);
            bodies.push(ball(b[0], b[1], 18, 'metal'));
            // Down range: two glass panes and a wooden tower with a stone on top
            bodies.push(K.block(60, ground - 9 - 50, 10, 100, 'glass'), K.block(140, ground - 9 - 50, 10, 100, 'glass'));
            for (let row = 0; row < 5; row++) {
                for (let col = 0; col < 2; col++) bodies.push(K.block(200 + col * 52, ground - 9 - 20 - row * 42, 48, 40, 'wood'));
            }
            bodies.push(K.block(226, ground - 9 - 5 * 42 - 16, 60, 32, 'stone'));
            return { bodies };
        }
    },

    // One of every material slides down into a black hole: watch each break its own way
    buffet: {
        toast: 'Loaded Black Hole Buffet — Turn On Gravity: glass breaks first, metal last!',
        build() {
            const K = kit(P);
            const bodies = [
                K.plank([[-520, -150], [-150, 80]], 'stone', true, 16),
                K.plank([[520, -150], [150, 80]], 'stone', true, 16)
            ];
            // Left ramp, top to bottom; right ramp the same
            const left = [['glass', 70, 40], ['ice', 64, 44], ['coal', 54, 46], ['stone', 66, 44]];
            const right = [['wood', 90, 34], ['tnt', 44, 44], ['rubber', 72, 40], ['metal', 76, 36]];
            const along = (side, i, h) => {
                const t = 0.16 + i * 0.21;
                const x = side * (520 - 370 * t);
                const y = -150 + 230 * t - h / 2 - 12;
                return [x, y];
            };
            left.forEach(([m, w, h], i) => {
                const [x, y] = along(-1, i, h);
                const b = K.block(x, y, w, h, m);
                bodies.push(b);
            });
            right.forEach(([m, w, h], i) => {
                const [x, y] = along(1, i, h);
                bodies.push(K.block(x, y, w, h, m));
            });
            // A drawn stroke across the middle: the core bites through it and leaves torn ends
            bodies.push(K.plank([[-120, -230], [120, -230]], 'wood', false, 14));
            bodies.push(...K.balloon(0, -60, 20, null, { x: 0, y: 240 }));
            return {
                bodies,
                wells: [{ x: 0, y: 150, mode: 'pull', strength: 0.8 }]
            };
        }
    },

    // Ice on a hot metal grate over lava melts and drips into the lava, which hisses into stone; the hot
    // metal beam carries the heat across and sets wooden crates alight, and a coal furnace burns beside it
    fireAndIce: {
        toast: 'Loaded Fire & Ice — Turn On Gravity: ice melts, lava turns to stone, the crate catches fire!',
        build() {
            const K = kit(P);
            const bodies = [
                K.plank([[-460, 280], [460, 280]], 'stone', true, 18),
                // The lava tray
                K.plank([[-340, 170], [-340, 272], [-120, 272], [-120, 170]], 'metal', true, 14),
                ...K.pool(-332, 184, -128, 265, 'lava'),
                // The grate just over it, and the beam from it to the crate's shelf
                K.plank([[-330, 172], [-247, 172]], 'metal', true, 10),
                K.plank([[-219, 172], [-130, 172]], 'metal', true, 10),
                K.plank([[-130, 172], [200, 172]], 'metal', true, 10),
                K.plank([[200, 172], [330, 172]], 'stone', true, 14),
                K.block(-270, 140, 60, 50, 'ice'),
                K.block(-195, 140, 56, 50, 'ice'),
                K.block(-232, 92, 64, 40, 'ice'),
                wood(K, 160, 146, 54, 42),
                wood(K, 260, 146, 54, 42),
                // A coal furnace on the right: lava lights the coal, which burns long and hot
                K.plank([[330, 100], [330, 272], [440, 272], [440, 100]], 'stone', true, 12),
                K.block(360, 254, 40, 32, 'coal'),
                K.block(406, 254, 40, 32, 'coal'),
                ...K.pool(360, 210, 412, 236, 'lava')
            ];
            return { bodies };
        }
    },

    // Balloons lift a stone off a glass table up into the spikes; they pop, and the stone drops back through
    // the glass into the lava under it
    balloonRide: {
        toast: 'Loaded Balloon Ride — Turn On Gravity: up, up... and down!',
        build() {
            const K = kit(P);
            const cargo = K.block(-220, 102, 50, 40, 'stone');
            const bodies = [
                K.plank([[-460, 270], [460, 270]], 'stone', true, 18),
                // The glass table over the lava pit, with the stone on it
                K.plank([[-340, 140], [-340, 262], [-100, 262], [-100, 140]], 'stone', true, 14),
                ...K.pool(-332, 200, -108, 255, 'lava'),
                K.block(-220, 128, 290, 12, 'glass', true),
                cargo,
                // Two big balloons side by side, so they reach the spikes together
                ...K.balloon(-266, -30, 40, cargo, { x: -20, y: -20 }),
                ...K.balloon(-174, -30, 40, cargo, { x: 20, y: -20 }),
                wood(K, -310, 100, 36, 44),
                ball(-130, 102, 18, 'rubber'),
                // Spikes in the ceiling right over it
                makeSpikes([P(-330, -340), P(-110, -340)])
            ];
            return { bodies };
        }
    },

    // Hills, then a suspension bridge over a lava river, then dunes, with a monster truck at the start.
    // Built from a fixed seed, so it is the same every time.
    roadTrip: {
        toast: 'Loaded Road Trip — Turn On Gravity, then drive with A / D (S brakes)',
        build() {
            const carX = 120;
            const hills = terrainStretch('hills', -20, 460, 690, 620, 'earth', { height: 110, seed: 12, clear: [carX - 100, carX + 100] });
            const bridge = terrainStretch('bridge', 460, 1140, 620, 620, 'stone', { height: 160, seed: 4, lava: true });
            const dunes = terrainStretch('dunes', 1140, WORLD.w + 20, 620, 700, 'sand', { height: 90, seed: 9, loose: true });
            // The truck, wheels just over the ground (not in the material picked for drawing)
            const picked = state.material;
            state.material = null;
            const truck = buildCar(carDefaults('monster'), { x: carX, y: surfaceAt(hills.points, carX) - 13 - 46 }, 1);
            state.material = picked;
            return { bodies: [...hills.bodies, ...bridge.bodies, ...dunes.bodies, ...truck.bodies, ...truck.constraints] };
        }
    },

    // Lava burns through the wooden shelf holding a stone, the stone drops onto a beaker of acid and smashes
    // it, and the acid pours over the test samples: it eats wood fast, metal slowly, ice and rubber too,
    // and can't touch stone or glass
    acidLab: {
        toast: 'Loaded Acid Lab — Turn On Gravity: what can acid eat?',
        build() {
            const K = kit(P);
            const bodies = [
                K.plank([[-460, 290], [460, 290]], 'stone', true, 18),
                // The beaker on a narrow stand, and over it a stone on a wooden shelf with lava on it
                K.plank([[0, 40], [0, -100]], 'stone', true, 14),
                K.plank([[-46, -100], [46, -100]], 'stone', true, 14),
                K.plank([[-60, -200], [-60, -110], [60, -110], [60, -200]], 'glass', false, 8),
                ...K.pool(-53, -190, 53, -116, 'acid'),
                K.plank([[-85, -330], [102, -330]], 'wood', true, 12),
                K.block(0, -357, 150, 42, 'stone'),
                ...K.pool(78, -362, 98, -337, 'lava'),
                // What the acid falls on, in a stone trough
                K.plank([[-260, 180], [-260, 282], [260, 282], [260, 180]], 'stone', true, 14),
                wood(K, -200, 252, 56, 46),
                K.block(-130, 252, 56, 46, 'metal'),
                K.block(-60, 252, 56, 46, 'stone'),
                K.block(10, 252, 56, 46, 'ice'),
                K.block(80, 252, 56, 46, 'glass'),
                ball(150, 252, 22, 'rubber'),
                wood(K, 210, 252, 50, 46)
            ];
            return { bodies };
        }
    },

    // Three fires show what fire leaves and how it falls apart (buildEmbers, below)
    embers: {
        toast: 'Loaded Embers & Ash — Turn On Gravity: logs burn in from their edges and drop glowing embers, paper flies up, the beam burns back!',
        build: () => buildEmbers()
    }
};

// What fire leaves, and how it falls apart (physics/burning.js): three fires lit by lava.
// Left, a stack of logs: they burn in their cells (physics/grid.js), in from their outlines, and their char falls off
// as glowing embers, which crumble as they burn down.
// A sheet of paper over the stack's kindling tears into burning scraps that rise on the hot air.
// Middle, a thick beam with lava on it: it lights by its skin within seconds and burns back from its surface, its top
// rounding off first.
// Right, a wooden plank on two stone posts carrying a heap of charcoal and a stone: it chars, snaps under the stone,
// and falls; the charred halves break into blocks along their cracks and the glowing embers break where they land.
const EMBERS_GROUND = 271; // the top of the ground plank

// A heap of square blocks centred on x: rows of cols, cols - 1, ... on top
function heapOf(K, x, rows, cols, size, material, top = EMBERS_GROUND) {
    const out = [];
    for (let r = 0; r < rows; r++) {
        const n = cols - r;
        for (let c = 0; c < n; c++) out.push(K.block(x + (c - (n - 1) / 2) * size, top - size / 2 - r * size, size - 1, size - 1, material));
    }
    return out;
}

function buildEmbers() {
    const K = kit(P);
    const g = EMBERS_GROUND;
    const bodies = [K.plank([[-560, 280], [560, 280]], 'stone', true, 18)];
    // Left: four logs stacked, a heap of kindling at the foot of the bottom one with lava on it, and a sheet of paper on
    // a metal grate over the kindling
    for (let i = 0; i < 4; i++) bodies.push(wood(K, -330 + (i % 2) * 12, g - 15 - i * 30, 160, 29));
    bodies.push(...heapOf(K, -432, 2, 3, 13, 'wood'));
    bodies.push(...K.pool(-448, g - 70, -416, g - 34, 'lava'));
    bodies.push(K.plank([[-490, g - 110], [-466, g - 110]], 'metal', true, 8));
    bodies.push(K.plank([[-430, g - 110], [-410, g - 110]], 'metal', true, 8));
    bodies.push(K.block(-450, g - 117, 90, 5, 'paper'));
    // Middle: a thick beam with lava poured on it
    bodies.push(wood(K, -10, g - 60, 220, 120));
    bodies.push(...K.pool(-50, g - 170, 30, g - 128, 'lava'));
    // Right: a plank on two stone posts, charcoal and a stone on it, lava on the charcoal
    const shelf = -40;
    bodies.push(
        K.plank([[260, g], [260, shelf + 14]], 'stone', true, 16),
        K.plank([[440, g], [440, shelf + 14]], 'stone', true, 16),
        wood(K, 350, shelf, 220, 14)
    );
    bodies.push(...heapOf(K, 320, 2, 4, 18, 'charcoal', shelf - 7));
    bodies.push(K.block(405, shelf - 25, 36, 36, 'stone'));
    bodies.push(...K.pool(300, shelf - 90, 340, shelf - 50, 'lava'));
    return { bodies };
}

// A big block of one material with a layer of lava (big...) or acid (acid...) poured over its top (the scenes the
// material grid's big-block fixes were made against: docs/material-grid.md): how each material takes the heat, burns,
// melts or goes off, or what acid does to it
export const BIG_BLOCK_PRESETS = {
    bigWood: {
        toast: 'Loaded Big Wood in Lava — Turn On Gravity: it burns in from where the lava lies, its char falling away as glowing embers!',
        build: () => buildBigBlock('wood')
    },
    bigPaper: {
        toast: 'Loaded Big Paper in Lava — Turn On Gravity: it burns in fast behind a bright front and flakes away into ash!',
        build: () => buildBigBlock('paper')
    },
    bigCoal: {
        toast: 'Loaded Big Coal in Lava — Turn On Gravity: it catches slowly, glows under ash and drops burning lumps!',
        build: () => buildBigBlock('coal')
    },
    bigRubber: {
        toast: 'Loaded Big Rubber in Lava — Turn On Gravity: it softens, burns black and blistered and drips burning tar!',
        build: () => buildBigBlock('rubber')
    },
    bigCharcoal: {
        toast: 'Loaded Big Charcoal in Lava — Turn On Gravity: it glows hot all round under a film of ash!',
        build: () => buildBigBlock('charcoal')
    },
    bigMetal: {
        toast: 'Loaded Big Metal in Lava — Turn On Gravity: it heats red under the lava, the heat spreading down!',
        build: () => buildBigBlock('metal')
    },
    bigStone: {
        toast: 'Loaded Big Stone in Lava — Turn On Gravity: it only warms!',
        build: () => buildBigBlock('stone')
    },
    bigGlass: {
        toast: 'Loaded Big Glass in Lava — Turn On Gravity: its top melts and drips!',
        build: () => buildBigBlock('glass')
    },
    bigIce: {
        toast: 'Loaded Big Ice in Lava — Turn On Gravity: the lava melts a bowl into it and turns to stone!',
        build: () => buildBigBlock('ice')
    },
    bigTNT: {
        toast: 'Loaded Big TNT in Lava — Turn On Gravity: it goes off!',
        build: () => buildBigBlock('tnt')
    },
    bigBalloon: {
        toast: 'Loaded Big Balloon in Lava — Turn On Gravity: it pops!',
        build: () => buildBigBlock('balloon')
    },
    acidWood: {
        toast: 'Loaded Big Wood in Acid — Turn On Gravity: it is eaten away where the acid lies, blackening round the bite!',
        build: () => buildBigBlock('wood', 'acid')
    },
    acidPaper: {
        toast: 'Loaded Big Paper in Acid — Turn On Gravity: it is eaten away fast, blackening round the bite!',
        build: () => buildBigBlock('paper', 'acid')
    },
    acidCoal: {
        toast: 'Loaded Big Coal in Acid — Turn On Gravity: acid barely bites coal!',
        build: () => buildBigBlock('coal', 'acid')
    },
    acidCharcoal: {
        toast: 'Loaded Big Charcoal in Acid — Turn On Gravity: acid barely bites charcoal!',
        build: () => buildBigBlock('charcoal', 'acid')
    },
    acidRubber: {
        toast: 'Loaded Big Rubber in Acid — Turn On Gravity: acid barely bites rubber!',
        build: () => buildBigBlock('rubber', 'acid')
    },
    acidMetal: {
        toast: 'Loaded Big Metal in Acid — Turn On Gravity: it fizzes with hydrogen and is etched pit by pit!',
        build: () => buildBigBlock('metal', 'acid')
    },
    acidStone: {
        toast: 'Loaded Big Stone in Acid — Turn On Gravity: acid does nothing to stone!',
        build: () => buildBigBlock('stone', 'acid')
    },
    acidGlass: {
        toast: 'Loaded Big Glass in Acid — Turn On Gravity: acid does nothing to glass!',
        build: () => buildBigBlock('glass', 'acid')
    },
    acidIce: {
        toast: 'Loaded Big Ice in Acid — Turn On Gravity: it melts into water, which thins the acid!',
        build: () => buildBigBlock('ice', 'acid')
    },
    acidTNT: {
        toast: 'Loaded Big TNT in Acid — Turn On Gravity: it is eaten away without going off!',
        build: () => buildBigBlock('tnt', 'acid')
    },
    acidBalloon: {
        toast: 'Loaded Big Balloon in Acid — Turn On Gravity: it pops!',
        build: () => buildBigBlock('balloon', 'acid')
    },
};

const BIG_GROUND = 271; // the top of the ground plank
const BIG_W = 800;
const BIG_H = 420;
function buildBigBlock(material, liquid = 'lava') {
    const K = kit(P);
    const top = BIG_GROUND - BIG_H;
    return {
        bodies: [
            K.plank([[-560, 280], [560, 280]], 'stone', true, 18),
            K.block(0, BIG_GROUND - BIG_H / 2, BIG_W, BIG_H, material),
            ...K.pool(-BIG_W / 2 + 40, top - 40, BIG_W / 2 - 140, top - 4, liquid)
        ]
    };
}

// The black hole showcases: holes with the newer behaviours (toys/holes/), each doing its thing at once
export const HOLE_PRESETS = {
    // A hopper of mixed blocks feeds a growing black hole. Feeding fast, it fires jets sideways: one burns
    // down a wooden wall, the other hits stone. Everything it eats pours out of the white hole across the
    // way as splinters, shards, grit and drops, into a basin.
    shredder: {
        toast: 'Loaded Hole Shredder — Turn On Gravity: blocks go in, splinters come out of the white hole!',
        build() {
            const K = kit(P);
            const mix = ['wood', 'stone', 'glass', 'ice', 'metal', 'wood', 'rubber', 'coal'];
            const bodies = [
                // The hopper, open at the bottom over the hole
                K.plank([[-500, -330], [-500, -250], [-360, -120]], 'stone', true, 16),
                K.plank([[-100, -330], [-100, -250], [-240, -120]], 'stone', true, 16),
                // What the jets hit: stone on the left, a wooden wall on the right
                K.plank([[-700, -40], [-700, 200]], 'stone', true, 18),
                K.plank([[40, -60], [40, 220]], 'wood', true, 20),
                // The basin under the white hole, out to the world's edge
                K.plank([[200, 140], [200, 300], [800, 300]], 'stone', true, 16)
            ];
            for (let row = 0; row < 3; row++) {
                for (let i = 0; i < 6; i++) {
                    const m = mix[(row * 6 + i) % mix.length];
                    bodies.push(m === 'rubber' ? ball(-420 + i * 40, -280 - row * 44, 17, m)
                        : K.block(-420 + i * 40, -280 - row * 44, 34, 34, m));
                }
            }
            bodies.push(...K.pool(-440, -420, -160, -400, 'water'));
            return {
                bodies,
                wells: [
                    { x: -300, y: 60, strength: 1, grows: true, feeds: true, jets: true, jetAngle: 0 },
                    { x: 410, y: -60, mode: 'push', strength: 0.5 }
                ]
            };
        }
    },

    // Three holes with three habits. A water tank drains into a whirlpool and winds round it, steaming. A
    // hole patrols a rail through a stack of crates and mows it down. Two drifting holes pull each other
    // in and merge with a shockwave that scatters a heap of balls; the bigger hole then goes looking for
    // the others.
    holeZoo: {
        toast: 'Loaded Black Hole Zoo — Turn On Gravity: a whirlpool, a patrol and a merger!',
        build() {
            const K = kit(P);
            const bodies = [
                // The water tank, with a gap in its floor
                K.plank([[-700, -330], [-700, -200], [-580, -170]], 'stone', true, 14),
                K.plank([[-420, -330], [-420, -200], [-540, -170]], 'stone', true, 14),
                ...K.pool(-688, -320, -432, -210, 'water'),
                // The crate stack on its shelf, with the patrolling hole's rail through it
                K.plank([[-260, 330], [240, 330]], 'stone', true, 16)
            ];
            for (let row = 0; row < 4; row++) {
                for (let i = 0; i < 9; i++) bodies.push(K.crate(-220 + i * 50, 296 - row * 46, 44, 42));
            }
            // A heap of balls between the two drifting holes
            bodies.push(K.plank([[330, 300], [700, 300]], 'stone', true, 14));
            for (let i = 0; i < 14; i++) {
                bodies.push(ball(360 + (i % 7) * 46, 270 - Math.floor(i / 7) * 40, 16, i % 2 ? 'rubber' : 'metal'));
            }
            return {
                bodies,
                wells: [
                    { x: -560, y: 90, strength: 1.1, whirls: true },
                    { x: -240, y: 210, strength: 0.7, railX: 460, railY: 0, railSpeed: 1.2 },
                    { x: 450, y: -40, strength: 0.8, drifts: true },
                    { x: 590, y: -40, strength: 1, drifts: true }
                ]
            };
        }
    }
};

// Build a material preset into the world: returns the bodies and constraints, and places its black holes
export function buildMaterialPreset(name) {
    const preset = MATERIAL_PRESETS[name] || HOLE_PRESETS[name] || BIG_BLOCK_PRESETS[name];
    if (!preset) return null;
    const { bodies, wells = [] } = preset.build();
    wells.forEach(w => {
        const at = P(w.x, w.y);
        addWell(builtWell(w, at));
    });
    const list = bodies.filter(Boolean);
    list.forEach(b => { if (b.position) recordPoseSnapshot(b); });
    return { list, toast: preset.toast };
}

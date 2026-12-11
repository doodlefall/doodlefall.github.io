// The challenge levels: the first nine packs here, the later packs in challenges/levels/.
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';
import { carDefaults } from '../tools/car.js';
import { CUP_COLOR, LEVEL_COLOR, kit, makeHero } from './kit.js';
import { GRAND_TOUR } from './levels/grand-tour.js';
import { JELLY_JAM } from './levels/jelly-jam.js';
import { LIFTOFF } from './levels/liftoff.js';
import { MUSIC_BOX } from './levels/music-box.js';
import { OFF_ROAD } from './levels/off-road.js';
import { ROPE_PULLEY } from './levels/rope-pulley.js';
import { SINGULARITY } from './levels/singularity.js';
import { SKETCHBOOK } from './levels/sketchbook.js';
import { STUNT_SHOW } from './levels/stunt-show.js';
import { TOPSY_TURVY } from './levels/topsy-turvy.js';
import { WATER_SAND } from './levels/water-sand.js';

export * from './kit.js';

// Each level: id (stable, keys the saved progress), title, difficulty (1-5), hint, pieces (the most the
// player may use), par (use no more for a star), pickups (star pickups, [x, y] play-area offsets), tools
// (the only ones on the toolbar, with grab and the eraser), toolSettings (what the tools are set to, as the
// inspector is hidden in levels: fluidType, wellStrength...), and build(P), which returns the level's
// bodies, hero, goal, wells and portals.
const FIRST_PACKS = [
    {
        id: 'bridge-the-gap',
        title: 'Bridge the Gap',
        difficulty: 1,
        hint: 'Roll the golden ball into the cup.',
        pieces: 3,
        par: 2,
        pickups: [[-20, 58]],
        tools: ['wall'],
        build(P) {
            const leftLedge = createStrokeRigidBody([P(-330, -80), P(-120, -10)], 16, LEVEL_COLOR, true);
            const rightSide = createStrokeRigidBody([P(110, 80), P(205, 104), P(205, 144), P(275, 144), P(275, 84)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-300, -98).x, P(-300, -98).y);
            return { bodies: [leftLedge, rightSide, hero], hero, goal: { x: 209, y: 98, w: 62, h: 42 } };
        }
    },
    {
        id: 'over-the-wall',
        title: 'Over the Wall',
        difficulty: 1,
        hint: 'The wall is too tall to climb. Find another way in.',
        pieces: 3,
        par: 2,
        pickups: [[100, -70]],
        tools: ['portal'],
        build(P) {
            const slope = createStrokeRigidBody([P(-330, 80), P(-62, 110)], 16, LEVEL_COLOR, true);
            const wall = createStrokeRigidBody([P(-50, -110), P(-50, 132)], 18, LEVEL_COLOR, true);
            const cup = createStrokeRigidBody([P(60, 60), P(60, 120), P(150, 120), P(150, 60)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-300, 58).x, P(-300, 58).y);
            return { bodies: [slope, wall, cup, hero], hero, goal: { x: 66, y: 66, w: 78, h: 48 } };
        }
    },
    {
        id: 'the-vault',
        title: 'The Vault',
        difficulty: 2,
        hint: 'The cup is sealed shut. Think with portals.',
        pieces: 2,
        par: 1,
        pickups: [[-95, 10]],
        tools: ['portal'],
        build(P) {
            const slope = createStrokeRigidBody([P(-330, -120), P(-130, -60)], 16, LEVEL_COLOR, true);
            const vault = createStrokeRigidBody([P(80, 20), P(80, 140), P(260, 140), P(260, 20), P(80, 20)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-305, -143).x, P(-305, -143).y);
            return { bodies: [slope, vault, hero], hero, goal: { x: 90, y: 86, w: 160, h: 48 } };
        }
    },
    {
        id: 'push-off',
        title: 'Push Off',
        difficulty: 2,
        hint: 'The ball will not move on its own. Give it a path and a push.',
        pieces: 3,
        par: 2,
        pickups: [[-10, -45]],
        tools: ['wall', 'bomb'],
        build(P) {
            const shelf = createStrokeRigidBody([P(-330, 0), P(-170, 0)], 16, LEVEL_COLOR, true);
            const rightSide = createStrokeRigidBody([P(150, 0), P(230, 0), P(230, 50), P(300, 50), P(300, -10)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-290, -23).x, P(-290, -23).y);
            return { bodies: [shelf, rightSide, hero], hero, goal: { x: 234, y: 4, w: 62, h: 42 } };
        }
    },
    {
        id: 'melt-the-gate',
        title: 'Melt the Gate',
        difficulty: 2,
        hint: 'A wooden gate blocks the funnel. The golden ball is acid-proof.',
        pieces: 3,
        par: 2,
        pickups: [[42, 55]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'acid' },
        build(P) {
            const leftWall = createStrokeRigidBody([P(-200, -120), P(-35, 10)], 16, LEVEL_COLOR, true);
            const rightWall = createStrokeRigidBody([P(200, -120), P(35, 10)], 16, LEVEL_COLOR, true);
            const gatePos = P(0, -14);
            const gate = createPrimitiveShape('rectangle', gatePos.x, gatePos.y, 120, 18, '#b45309', false);
            gate.customMeta.isGate = true;
            const cup = createStrokeRigidBody([P(-60, 90), P(-60, 150), P(60, 150), P(60, 90)], 14, CUP_COLOR, true);
            const hero = makeHero(P(0, -48).x, P(0, -48).y);
            return { bodies: [leftWall, rightWall, gate, cup, hero], hero, goal: { x: -52, y: 98, w: 104, h: 46 } };
        }
    },
    {
        id: 'spike-alley',
        title: 'Spike Alley',
        difficulty: 2,
        hint: 'Red spikes pop the ball. Keep it off them.',
        pieces: 2,
        par: 1,
        pickups: [[0, -60]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -146);
            return {
                bodies: [
                    K.wall([[-330, -130], [-150, -50]]),
                    K.spikes([[-140, 110], [150, 110]]),
                    K.cup([[150, 20], [220, 34], [220, 84], [290, 84], [290, 24]]),
                    hero
                ],
                hero,
                goal: { x: 224, y: 38, w: 62, h: 42 }
            };
        }
    },
    {
        id: 'bank-shot',
        title: 'Bank Shot',
        difficulty: 2,
        hint: 'The ball drops straight down. Catch it and send it right.',
        pieces: 2,
        par: 1,
        pickups: [[-60, -40]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-310, -212);
            return {
                bodies: [
                    K.wall([[-330, -190], [-240, -160]]),
                    K.spikes([[-330, 190], [120, 190]]),
                    K.cup([[130, 90], [150, 150], [270, 150], [270, 80]]),
                    hero
                ],
                hero,
                goal: { x: 154, y: 100, w: 110, h: 46 }
            };
        }
    },
    {
        id: 'up-is-down',
        title: 'Up Is Down',
        difficulty: 2,
        hint: 'The cup sits high up. What goes in a portal comes out the other one.',
        pieces: 2,
        par: 1,
        pickups: [[-150, 80]],
        tools: ['portal'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -82);
            return {
                bodies: [
                    K.wall([[-330, -60], [-200, -30]]),
                    K.spikes([[-330, 200], [330, 200]]),
                    K.cup([[150, -200], [150, -120], [270, -120], [270, -200]]),
                    hero
                ],
                hero,
                goal: { x: 156, y: -176, w: 108, h: 50 }
            };
        }
    },
    {
        id: 'gravity-assist',
        title: 'Gravity Assist',
        difficulty: 2,
        hint: 'The jump falls short. Pull the ball into the nook. (It is too dense to be swallowed.)',
        pieces: 2,
        par: 1,
        pickups: [[20, -120]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-310, -222);
            return {
                bodies: [
                    K.wall([[-330, -200], [-180, -80], [-140, -90]]),
                    K.spikes([[-330, 200], [330, 200]]),
                    K.cup([[120, 140], [280, 140], [280, -20]]),
                    hero
                ],
                hero,
                goal: { x: 130, y: 80, w: 140, h: 54 }
            };
        }
    },
    {
        id: 'rock-out',
        title: 'Rock Out',
        difficulty: 3,
        hint: 'The ball is stuck in a dip. A white hole behind it shoves it over the hill: the closer, the harder.',
        pieces: 2,
        par: 1,
        pickups: [[-80, -50]],
        tools: ['blackhole'],
        toolSettings: { wellMode: 'push', wellStrength: 0.7 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-220, 4);
            return {
                bodies: [
                    K.wall([[-330, -70], [-220, 30], [-130, -10]]),
                    K.wall([[-130, -10], [170, 70]]),
                    K.cup([[170, 70], [170, 120], [260, 120], [260, 50]]),
                    hero
                ],
                hero,
                goal: { x: 174, y: 74, w: 82, h: 42 }
            };
        }
    },
    {
        id: 'under-the-spike',
        title: 'Under the Spike',
        difficulty: 3,
        hint: 'A spiked pillar hangs in the way. One straight ramp will not do.',
        pieces: 3,
        par: 2,
        pickups: [[-60, 105]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -192);
            return {
                bodies: [
                    K.wall([[-330, -170], [-230, -140]]),
                    K.spikes([[-60, -230], [-60, 60]]),
                    K.spikes([[-330, 210], [330, 210]]),
                    K.cup([[130, 150], [150, 190], [280, 190], [280, 120]]),
                    hero
                ],
                hero,
                goal: { x: 154, y: 144, w: 120, h: 42 }
            };
        }
    },
    {
        id: 'detour',
        title: 'Detour',
        difficulty: 3,
        hint: 'A black hole lurks below. Give the ball a road past it.',
        pieces: 2,
        par: 1,
        pickups: [[-20, 30]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -170);
            return {
                bodies: [
                    K.wall([[-330, -150], [-170, -90]]),
                    K.cup([[150, 60], [150, 130], [270, 130], [270, 60]]),
                    hero
                ],
                wells: [{ x: -20, y: 170, mode: 'pull', strength: 1 }],
                hero,
                goal: { x: 156, y: 80, w: 108, h: 46 }
            };
        }
    },
    {
        id: 'corrosion',
        title: 'Corrosion',
        difficulty: 3,
        hint: 'The ball sits on a stack of crates. Get it down to the bottom of the shaft.',
        pieces: 2,
        par: 1,
        pickups: [[0, 110]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'acid' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, 47);
            return {
                bodies: [
                    K.cup([[-38, -200], [-38, 140], [38, 140], [38, -200]]),
                    K.crate(0, 115, 56, 34, 2),
                    K.crate(0, 80, 56, 34, 2),
                    hero
                ],
                hero,
                goal: { x: -30, y: 90, w: 60, h: 42 }
            };
        }
    },
    {
        id: 'portal-relay',
        title: 'Portal Relay',
        difficulty: 3,
        hint: 'The level\'s own portals send the ball onto the spikes. Change where it lands.',
        pieces: 2,
        par: 1,
        pickups: [[130, -60]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -172);
            return {
                bodies: [
                    K.wall([[-330, -150], [-230, -120]]),
                    K.spikes([[90, 200], [330, 200]]),
                    K.spikes([[-330, 200], [-90, 200]]),
                    K.cup([[-60, 100], [-60, 160], [60, 160], [60, 100]]),
                    hero
                ],
                portals: [{ a: [-170, 60], b: [200, -150], r: 34 }],
                hero,
                goal: { x: -54, y: 110, w: 108, h: 44 }
            };
        }
    },
    {
        id: 'demolition',
        title: 'Demolition',
        difficulty: 4,
        hint: 'One blast to throw the ball over the wall. Blast it from the side, not from below.',
        pieces: 2,
        par: 1,
        pickups: [[-60, -120]],
        tools: ['bomb'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-260, -64);
            return {
                bodies: [
                    K.wall([[-330, -60], [-260, -40], [-200, -60]]),
                    K.wall([[-40, 60], [-40, 200]], 18),
                    K.spikes([[-330, 200], [-60, 200]]),
                    K.cup([[40, 90], [40, 140], [260, 140], [260, -230]]),
                    hero
                ],
                hero,
                goal: { x: 46, y: 94, w: 208, h: 42 }
            };
        }
    },
    {
        id: 'trapdoor',
        title: 'Trapdoor',
        difficulty: 4,
        hint: 'Open the trapdoor without dropping the ball on the spikes, and get it into the sealed vault.',
        pieces: 3,
        par: 2,
        pickups: [[0, 10]],
        tools: ['fluid', 'portal'],
        toolSettings: { fluidType: 'acid' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -119);
            return {
                bodies: [
                    K.wall([[-200, -80], [-60, -80]]),
                    K.wall([[60, -80], [140, -80]]),
                    K.crate(0, -96, 140, 16),
                    K.spikes([[-200, 200], [130, 200]]),
                    K.cup([[150, 40], [150, 160], [310, 160], [310, 40], [150, 40]]),
                    hero
                ],
                hero,
                goal: { x: 160, y: 100, w: 140, h: 54 }
            };
        }
    },
    {
        id: 'repulsor',
        title: 'Repulsor',
        difficulty: 4,
        hint: 'A white hole guards the cup and pushes the ball away. Out-pull it.',
        pieces: 2,
        par: 1,
        pickups: [[190, -70]],
        tools: ['blackhole'],
        toolSettings: { wellStrength: 2 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -172);
            return {
                bodies: [
                    K.wall([[-330, -150], [-150, -60], [110, -10]]),
                    K.cup([[130, 0], [130, 90], [270, 90], [270, -20]]),
                    K.spikes([[-330, 210], [330, 210]]),
                    hero
                ],
                wells: [{ x: 200, y: 70, mode: 'push', strength: 1 }],
                hero,
                goal: { x: 136, y: 30, w: 128, h: 54 }
            };
        }
    },
    {
        id: 'the-long-way',
        title: 'The Long Way',
        difficulty: 4,
        hint: 'A spiked column splits the room. No straight line gets the ball past it.',
        pieces: 3,
        par: 2,
        pickups: [[0, 150]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-310, -238);
            return {
                bodies: [
                    K.wall([[-330, -220], [-250, -150]]),
                    K.spikes([[0, -230], [0, 100]]),
                    K.spikes([[-330, 210], [330, 210]]),
                    K.cup([[130, 190], [300, 190], [300, 110]]),
                    hero
                ],
                hero,
                goal: { x: 140, y: 142, w: 150, h: 42 }
            };
        }
    },
    {
        id: 'vault-heist',
        title: 'Vault Heist',
        difficulty: 4,
        hint: 'A black hole waits below and the vault roof is spiked. Find a way inside.',
        pieces: 3,
        par: 2,
        pickups: [[-40, 40]],
        tools: ['wall', 'portal'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -190);
            return {
                bodies: [
                    K.wall([[-330, -170], [-170, -110]]),
                    K.cup([[150, 50], [150, 160], [300, 160], [300, 50]]),
                    K.spikes([[150, 40], [300, 40]]),
                    hero
                ],
                wells: [{ x: -20, y: 170, mode: 'pull', strength: 1.2 }],
                hero,
                goal: { x: 158, y: 100, w: 134, h: 54 }
            };
        }
    },
    {
        id: 'grand-finale',
        title: 'Grand Finale',
        difficulty: 5,
        hint: 'Trapdoor, spikes, and a white hole guarding the cup.',
        pieces: 4,
        par: 3,
        pickups: [[-100, 20], [220, 0]],
        tools: ['fluid', 'portal', 'blackhole'],
        toolSettings: { fluidType: 'acid', wellStrength: 2 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-100, -155);
            return {
                bodies: [
                    K.wall([[-250, -120], [-160, -120]]),
                    K.wall([[-40, -120], [50, -120]]),
                    K.wall([[-176, -146], [-176, -122]], 10),
                    K.wall([[-24, -146], [-24, -122]], 10),
                    K.crate(-100, -134, 140, 12, 4),
                    K.wall([[-150, -146], [-150, -200]]),
                    K.wall([[-50, -146], [-50, -200]]),
                    K.spikes([[-330, 200], [330, 200]]),
                    K.cup([[150, 60], [150, 140], [290, 140], [290, 60]]),
                    hero
                ],
                wells: [{ x: 220, y: 120, mode: 'push', strength: 1 }],
                hero,
                goal: { x: 156, y: 84, w: 128, h: 50 }
            };
        }
    },

    // ---- Event Horizon: a black hole bites whatever it touches into smaller pieces and eats them ----
    {
        id: 'bite-sized',
        title: 'Bite-Sized',
        difficulty: 3,
        hint: 'Crates clog the shaft. A black hole bites off whatever it touches, but never the golden ball.',
        pieces: 1,
        par: 1,
        pickups: [[0, -30]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -162);
            return {
                bodies: [
                    K.wall([[-330, -140], [-75, -62]]),
                    K.cup([[-55, -40], [-55, 150], [55, 150], [55, -40]]),
                    K.crate(0, 122, 90, 40),
                    K.crate(0, 80, 90, 40),
                    K.crate(0, 38, 90, 40),
                    hero
                ],
                hero,
                goal: { x: -46, y: 98, w: 92, h: 46 }
            };
        }
    },
    {
        id: 'rubble',
        title: 'Rubble',
        difficulty: 3,
        hint: 'A wall of crates blocks the road. Feed it to a black hole, a bite at a time.',
        pieces: 1,
        par: 1,
        pickups: [[70, 14]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -140);
            return {
                bodies: [
                    K.wall([[-330, -120], [-150, 40]]),
                    K.wall([[-150, 40], [130, 40]]),
                    K.wall([[-30, -104], [70, -104]], 14),
                    K.crate(20, 11, 60, 42),
                    K.crate(20, -31, 60, 42),
                    K.crate(20, -73, 60, 42),
                    K.cup([[130, 40], [130, 120], [280, 120], [280, -40]]),
                    hero
                ],
                hero,
                goal: { x: 137, y: 62, w: 136, h: 52 }
            };
        }
    },
    {
        id: 'heavy-lid',
        title: 'Heavy Lid',
        difficulty: 4,
        hint: 'The vault lid is far too heavy to lift. A black hole has to touch it to bite.',
        pieces: 1,
        par: 1,
        pickups: [[-40, 40]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -172);
            return {
                bodies: [
                    K.wall([[-330, -150], [-150, -70]]),
                    K.cup([[-100, -20], [-100, 140], [160, 140], [160, -20]]),
                    K.crate(30, -39, 300, 24),
                    K.wall([[200, -130], [200, -40]]),
                    K.spikes([[-330, 200], [330, 200]]),
                    hero
                ],
                hero,
                goal: { x: -92, y: -27, w: 244, h: 160 }
            };
        }
    },
    {
        id: 'cage-match',
        title: 'Cage Match',
        difficulty: 4,
        hint: 'The ball is locked in a wooden cage, on a road with a gap in it. Haul the whole cage over, and let it come apart in the cup.',
        pieces: 1,
        par: 1,
        pickups: [[-40, -70]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            // The road falls 76 in 260: the cage sits on it, tilted the same. Left alone it slides into the gap.
            const tilt = Math.atan2(76, 260);
            const x = -230 + Math.sin(tilt) * 58;
            const y = -100 + (100 * 76) / 260 - Math.cos(tilt) * 58;
            const hero = K.hero(x, y);
            return {
                bodies: [
                    K.wall([[-330, -100], [-70, -24]]),
                    K.wall([[-10, -6.5], [150, 40]]),
                    K.cage(x, y, 100, 14, tilt),
                    K.spikes([[-330, 200], [140, 200]]),
                    K.cup([[150, 40], [150, 140], [290, 140], [290, 20]]),
                    hero
                ],
                hero,
                // Tall: the ball circles the hole it is held by
                goal: { x: 157, y: 40, w: 126, h: 94 }
            };
        }
    },
    {
        id: 'big-crunch',
        title: 'Big Crunch',
        difficulty: 5,
        hint: 'Crates on the ledge, a lid on the cup, spikes below. One black hole in the right place eats through it all.',
        pieces: 2,
        par: 1,
        pickups: [[-40, -150], [160, 60]],
        tools: ['blackhole', 'wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -212);
            return {
                bodies: [
                    K.wall([[-330, -190], [-160, -130]]),
                    K.wall([[-160, -130], [-60, -130]]),
                    K.crate(-90, -152, 40, 40),
                    K.crate(-90, -192, 40, 40),
                    K.cup([[60, 20], [60, 150], [260, 150], [260, 20]]),
                    K.crate(160, 1, 240, 24),
                    K.spikes([[-330, 200], [50, 200]]),
                    K.spikes([[270, 200], [330, 200]]),
                    hero
                ],
                hero,
                goal: { x: 67, y: 13, w: 186, h: 132 }
            };
        }
    },

    // ---- Material World: one material's property each ----
    {
        id: 'kindling',
        title: 'Kindling',
        difficulty: 1,
        hint: 'The ball rests on a bridge of stone and wood. Stone shrugs off lava; wood burns.',
        pieces: 1,
        par: 1,
        pickups: [[45, 100]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'lava' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(45, 8);
            return {
                bodies: [
                    K.cup([[-70, 50], [-70, 150], [70, 150], [70, 50]]),
                    K.plank([[-110, 30], [-10, 30]], 'stone'),
                    K.plank([[-10, 30], [110, 30]], 'wood'),
                    hero
                ],
                hero,
                goal: { x: -63, y: 70, w: 126, h: 73 }
            };
        }
    },
    {
        id: 'raft',
        title: 'Raft',
        difficulty: 2,
        hint: 'The ball sinks in water, and so does metal. Your blocks are wood, and wood floats.',
        pieces: 2,
        par: 1,
        pickups: [[0, 10]],
        tools: ['shape'],
        toolSettings: { material: 'wood' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -103);
            return {
                bodies: [
                    K.wall([[-330, -90], [-150, 0]]),
                    K.wall([[-150, 0], [-150, 120], [150, 120], [150, 40], [210, 50]]),
                    ...K.pool(-142, 44, 142, 112, 'water'),
                    K.cup([[210, 50], [210, 140], [320, 140], [320, 30]]),
                    hero
                ],
                hero,
                goal: { x: 217, y: 70, w: 96, h: 63 }
            };
        }
    },
    {
        id: 'glass-floor',
        title: 'Glass Floor',
        difficulty: 2,
        hint: 'Two panes of glass hold the ball up. Glass breaks under a heavy blow, and your blocks are metal.',
        pieces: 2,
        par: 1,
        pickups: [[0, -5]],
        tools: ['shape'],
        toolSettings: { material: 'metal' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -81);
            return {
                bodies: [
                    K.cup([[-80, 60], [-80, 170], [80, 170], [80, 60]]),
                    K.block(0, 50, 200, 12, 'glass', true),
                    K.block(0, -60, 200, 12, 'glass', true),
                    hero
                ],
                hero,
                goal: { x: -73, y: 70, w: 146, h: 93 }
            };
        }
    },
    {
        id: 'bounce-house',
        title: 'Bounce House',
        difficulty: 3,
        hint: 'The wall is too tall to climb. Rubber bounces things back almost as high as they fell from.',
        pieces: 2,
        par: 1,
        pickups: [[-60, -60]],
        tools: ['wall'],
        toolSettings: { material: 'rubber' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -172);
            return {
                bodies: [
                    K.wall([[-330, -160], [-200, -100]]),
                    K.wall([[-330, 150], [60, 150]]),
                    K.wall([[60, 150], [60, -90]]),
                    K.cup([[60, 150], [290, 150], [290, 40]]),
                    hero
                ],
                hero,
                goal: { x: 68, y: 80, w: 215, h: 63 }
            };
        }
    },
    {
        id: 'thin-ice',
        title: 'Thin Ice',
        difficulty: 2,
        hint: 'A block of ice jams the funnel. Ice melts near heat, and the water runs away.',
        pieces: 1,
        par: 1,
        pickups: [[0, 15]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'lava' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -82);
            return {
                bodies: [
                    K.wall([[-150, -130], [-34, -10]]),
                    K.wall([[150, -130], [34, -10]]),
                    K.block(0, -52, 90, 30, 'ice'),
                    K.cup([[-70, 40], [-70, 150], [70, 150], [70, 40]]),
                    hero
                ],
                hero,
                goal: { x: -63, y: 60, w: 126, h: 83 }
            };
        }
    },

    // ---- Chain Reactions: one material sets off the next ----
    {
        id: 'hot-plate',
        title: 'Hot Plate',
        difficulty: 3,
        hint: 'Lava is sealed in a metal tray, and a wooden gate holds the ball. Metal carries heat; wood burns.',
        pieces: 2,
        par: 1,
        pickups: [[80, -20]],
        tools: ['wall'],
        toolSettings: { material: 'metal' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(290, -139);
            return {
                bodies: [
                    K.plank([[-310, -140], [-310, -70], [-200, -70], [-200, -140], [-310, -140]], 'metal', true, 12),
                    ...K.pool(-303, -133, -207, -77, 'lava'),
                    K.plank([[-330, -56], [-180, -56]], 'stone'),
                    K.wall([[310, -120], [130, -80]]),
                    K.plank([[118, -160], [118, -60]], 'wood'),
                    K.cup([[0, 40], [0, 150], [200, 150], [200, 40]]),
                    hero
                ],
                hero,
                goal: { x: 7, y: 60, w: 186, h: 83 }
            };
        }
    },
    {
        id: 'furnace',
        title: 'Furnace',
        difficulty: 4,
        hint: 'The plug under the ball is ice, in a sealed metal pot. Coal is hard to light, then burns long and hot.',
        pieces: 1,
        par: 1,
        pickups: [[100, 45]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'lava', brushSize: 8 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -54);
            return {
                bodies: [
                    K.plank([[-150, -160], [-150, -30], [-70, -30], [-34, 0]], 'metal', true, 12),
                    K.plank([[150, -160], [150, -30], [70, -30], [34, 0]], 'metal', true, 12),
                    K.plank([[-150, -160], [150, -160]], 'metal', true, 12),
                    K.block(0, -27, 80, 24, 'ice'),
                    K.plank([[-200, 26], [-60, 26]], 'stone'),
                    K.block(-170, 0, 40, 36, 'coal'),
                    K.block(-128, 0, 40, 36, 'coal'),
                    K.block(-86, 0, 40, 36, 'coal'),
                    K.wall([[-30, 40], [190, 90]]),
                    K.cup([[205, 100], [205, 170], [320, 170], [320, 80]]),
                    hero
                ],
                hero,
                goal: { x: 212, y: 115, w: 101, h: 48 }
            };
        }
    },
    {
        id: 'acid-bath',
        title: 'Acid Bath',
        difficulty: 4,
        hint: 'Acid stands in a glass beaker over the crates. Glass shatters in a blast; acid eats wood. Mind the spikes.',
        pieces: 1,
        par: 1,
        pickups: [[120, -10]],
        tools: ['bomb'],
        toolSettings: { brushSize: 8 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -59);
            return {
                bodies: [
                    K.wall([[-330, -40], [190, 30]]),
                    K.spikes([[-330, -150], [-220, -150]]),
                    K.plank([[-200, -120], [-30, -120]], 'stone'),
                    K.plank([[-180, -210], [-180, -131], [-70, -131], [-70, -210]], 'glass', true, 8),
                    ...K.pool(-175, -195, -75, -136, 'acid'),
                    K.crate(-60, -36, 40, 40),
                    K.crate(-60, -77, 40, 40),
                    K.cup([[205, 50], [205, 150], [320, 150], [320, 30]]),
                    hero
                ],
                hero,
                goal: { x: 212, y: 70, w: 101, h: 73 }
            };
        }
    },
    {
        id: 'powder-keg',
        title: 'Powder Keg',
        difficulty: 4,
        hint: 'Heat lights a fuse, and a blast sets off the next. The ball waits on a wooden lid.',
        pieces: 1,
        par: 1,
        pickups: [[250, -110]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'lava' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(240, -49);
            return {
                bodies: [
                    K.plank([[-320, -20], [60, -20]], 'stone'),
                    K.tnt(-280, -46),
                    K.tnt(-175, -46),
                    K.tnt(-70, -46),
                    K.tnt(35, -46),
                    K.cup([[90, -10], [90, 140], [290, 140], [290, -200]]),
                    // A guard over the cup's near wall, with a slot for the lid: thrown by the blast, or rolling
                    // along a lid left askew, the ball stays over the cup
                    K.wall([[90, -230], [90, -40]]),
                    K.wall([[268, -10], [290, -10]], 14),
                    K.block(182, -26, 190, 16, 'wood'),
                    K.tnt(120, -52),
                    hero
                ],
                hero,
                goal: { x: 97, y: 0, w: 186, h: 133 }
            };
        }
    },
    {
        id: 'up-up-and-away',
        title: 'Up, Up and Away',
        difficulty: 5,
        hint: 'The cup is up high. Balloons lift whatever they are tied to, and pop on spikes.',
        pieces: 4,
        par: 2,
        pickups: [[-100, -30]],
        tools: ['shape', 'joint'],
        toolSettings: { material: 'balloon', singleShapeType: 'circle' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-250, 127);
            return {
                bodies: [
                    K.wall([[-330, 150], [330, 150]]),
                    K.wall([[-330, -20], [150, -260]]),
                    K.spikes([[150, -262], [320, -262]]),
                    K.cup([[60, -40], [60, 40], [300, 40], [300, -60]]),
                    hero
                ],
                hero,
                goal: { x: 67, y: -20, w: 226, h: 53 }
            };
        }
    },
    // ---- Contraptions: one set-up, one push, and the whole thing goes ----
    {
        id: 'bucket-brigade',
        title: 'Bucket Brigade',
        difficulty: 2,
        hint: 'The bucket hangs on a pin, held level by a stone bracket and a wooden pole. Wood burns; stone does not. A splash of lava is enough.',
        pieces: 1,
        par: 1,
        pickups: [[120, 70]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'lava' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-30, -61);
            const bucket = K.plank([[-90, -110], [-90, -40], [30, -40], [30, -110]], 'stone', false, 12);
            return {
                bodies: [
                    bucket,
                    K.plank([[-112, -28], [-72, -28]], 'stone', true, 12),
                    K.plank([[-20, 104], [-20, -34]], 'wood', true, 14),
                    // The pole's foot stands in a small tray: lava poured there stays by it, and what is too
                    // much runs off to the left. The bucket swings down past the tray's right wall and tips
                    // the ball out onto the slope.
                    K.wall([[-48, 96], [-48, 110], [0, 110], [0, 80]]),
                    K.wall([[10, 90], [200, 140]]),
                    K.cup([[210, 150], [210, 230], [320, 230], [320, 130]]),
                    hero
                ],
                constraints: [K.pinAt(bucket, -50, -40)],
                hero,
                goal: { x: 217, y: 165, w: 96, h: 58 }
            };
        }
    },
    {
        id: 'short-fuse',
        title: 'Short Fuse',
        difficulty: 3,
        hint: 'The lava lights the first TNT on Go, but the gaps are too wide for the blasts to jump. Close them, all the way to the wooden gate.',
        pieces: 3,
        par: 2,
        pickups: [[195, 5]],
        tools: ['shape'],
        toolSettings: { material: 'tnt', singleShapeType: 'square' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(300, -103);
            return {
                bodies: [
                    K.plank([[-330, -20], [150, -20]], 'stone'),
                    K.tnt(-300, -45),
                    K.tnt(-60, -45),
                    ...K.pool(-314, -120, -286, -75, 'lava'),
                    K.wall([[330, -80], [215, -35]]),
                    // A cell around the ball: the blast that lights the gate can't throw it out
                    K.wall([[198, -135], [330, -135], [330, -80]], 12),
                    K.plank([[205, -120], [205, -30]], 'wood', true, 14),
                    K.cup([[130, 40], [130, 150], [250, 150], [250, 30]]),
                    hero
                ],
                hero,
                goal: { x: 137, y: 60, w: 106, h: 83 }
            };
        }
    },
    {
        id: 'glass-jar',
        title: 'Glass Jar',
        difficulty: 3,
        hint: 'The ball is sealed in a glass jar, too tall to pass under the metal bar. Close to a black hole, glass is the first thing to shatter.',
        pieces: 1,
        par: 1,
        pickups: [[-55, -35]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-215, -93);
            return {
                bodies: [
                    K.wall([[-330, -60], [-90, -60]]),
                    K.plank([[-260, -140], [-260, -74], [-170, -74], [-170, -140], [-260, -140]], 'glass', false, 8),
                    // The jar is too tall for the gap under the bar; the ball is not
                    K.block(-110, -137, 30, 50, 'metal', true),
                    K.spikes([[-330, 200], [-90, 200]]),
                    K.cup([[-70, -10], [-70, 100], [70, 100], [70, -30]]),
                    hero
                ],
                hero,
                // Tall: the ball circles the hole it is held by
                goal: { x: -63, y: 0, w: 126, h: 93 }
            };
        }
    },
    {
        id: 'lift-off',
        title: 'Lift Off',
        difficulty: 3,
        hint: 'A balloon is lifting a stone. Steer it under the spikes with a wall, and let the stone drop on the glass.',
        pieces: 1,
        par: 1,
        pickups: [[250, 135]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(250, 78);
            const stone = K.block(-250, 148, 44, 36, 'stone');
            const [balloon, string] = K.balloon(-250, 56, 60, stone, { x: 0, y: -18 });
            // A slick balloon: it slides along the wall it is steered with, and the air barely slows it
            balloon.friction = 0;
            balloon.frictionStatic = 0;
            balloon.customMeta.airFriction = 0.015;
            return {
                constraints: [string],
                bodies: [
                    K.wall([[-330, -260], [-330, 174], [40, 174]]),
                    stone,
                    balloon,
                    K.spikes([[-40, -232], [100, -232]]),
                    // The ball sits at the low end of the glass, clear of where the stone comes down
                    K.plank([[20, 88], [250, 97], [290, 92]], 'glass', true, 8),
                    K.cup([[170, 170], [170, 232], [310, 232], [310, 40]]),
                    hero
                ],
                hero,
                goal: { x: 177, y: 180, w: 126, h: 45 }
            };
        }
    },
    {
        id: 'etched',
        title: 'Etched',
        difficulty: 3,
        hint: 'The ball sits on a wooden hatch, under a sealed glass flask of acid. Acid eats wood. Glass breaks under a heavy blow, and your blocks are metal.',
        pieces: 2,
        par: 1,
        pickups: [[0, 62]],
        tools: ['shape'],
        toolSettings: { material: 'metal', singleShapeType: 'square' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, 8);
            return {
                bodies: [
                    K.cup([[-71, -30], [-71, 180], [71, 180], [71, -30]]),
                    // The hatch the ball sits on, wall to wall
                    K.plank([[-64, 30], [64, 30]], 'wood', true, 14),
                    // The flask over it, lid and all: only a blow lets the acid out
                    K.plank([[-56, -170], [-56, -96], [56, -96], [56, -170], [-56, -170]], 'glass', true, 8),
                    ...K.pool(-50, -164, 50, -102, 'acid'),
                    hero
                ],
                hero,
                goal: { x: -63, y: 50, w: 126, h: 123 }
            };
        }
    },
    // ---- Road Trip: drop a car in the green START area and drive it (A / D, S brakes, W boosts) ----
    {
        id: 'test-drive',
        title: 'Test Drive',
        difficulty: 1,
        hint: 'Drop the buggy in the green area, turn on gravity, and hold D to push the ball into the cup.',
        pieces: 2,
        par: 1,
        pickups: [[80, 127]],
        tools: ['car'],
        toolSettings: { car: carDefaults('buggy') },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-40, 127);
            return {
                bodies: [
                    K.wall([[-400, 40], [-400, 150], [180, 150]]),
                    K.cup([[200, 150], [200, 214], [320, 214], [320, 90]]),
                    hero
                ],
                hero,
                goal: { x: 207, y: 150, w: 106, h: 57 },
                carZone: { x: -390, y: 40, w: 220, h: 100 }
            };
        }
    },
    {
        id: 'hill-climb',
        title: 'Hill Climb',
        difficulty: 2,
        hint: 'The ball waits on top of the hill. Big wheels climb; give it the gas.',
        pieces: 2,
        par: 1,
        pickups: [[100, 95]],
        tools: ['car'],
        toolSettings: { car: carDefaults('monster') },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-10, 47);
            return {
                bodies: [
                    K.wall([[-420, 40], [-420, 150], [-190, 150], [-60, 70], [40, 70], [150, 150], [200, 150]]),
                    K.cup([[215, 150], [215, 214], [335, 214], [335, 80]]),
                    hero
                ],
                hero,
                goal: { x: 222, y: 150, w: 106, h: 57 },
                carZone: { x: -410, y: 30, w: 200, h: 110 }
            };
        }
    },
    {
        id: 'bulldozer',
        title: 'Bulldozer',
        difficulty: 2,
        hint: 'Crates are in the way. The bus is heavy and has a plow: shove the lot into the pit.',
        pieces: 2,
        par: 1,
        pickups: [[80, 127]],
        tools: ['car'],
        toolSettings: { car: { ...carDefaults('bus'), plow: true } },
        build(P) {
            const K = kit(P);
            const hero = K.hero(20, 127);
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 150], [120, 150]]),
                    K.cup([[140, 150], [140, 224], [330, 224], [330, 80]]),
                    K.crate(-140, 120, 44, 44),
                    K.crate(-140, 76, 44, 44),
                    K.crate(-90, 120, 44, 44),
                    hero
                ],
                hero,
                goal: { x: 147, y: 150, w: 176, h: 67 },
                carZone: { x: -410, y: 20, w: 200, h: 120 }
            };
        }
    },
    {
        id: 'rock-garden',
        title: 'Rock Garden',
        difficulty: 3,
        hint: 'Six wheels on springs crawl over rocks. Slow and steady.',
        pieces: 2,
        par: 1,
        pickups: [[165, 127]],
        tools: ['car'],
        toolSettings: { car: carDefaults('rover') },
        build(P) {
            const K = kit(P);
            const hero = K.hero(110, 127);
            // Fixed rocks of different heights, and a couple of loose stones between them
            const rocks = [[-215, 26, 14], [-165, 34, 22], [-110, 22, 16], [-60, 40, 26], [-5, 26, 18], [45, 30, 14]]
                .map(([x, w, h]) => K.block(x, 142 - h / 2, w, h, 'stone', true));
            return {
                bodies: [
                    K.wall([[-420, 40], [-420, 150], [200, 150]]),
                    ...rocks,
                    K.block(-138, 134, 16, 16, 'stone'),
                    K.block(20, 135, 18, 14, 'stone'),
                    K.cup([[215, 150], [215, 214], [335, 214], [335, 80]]),
                    hero
                ],
                hero,
                goal: { x: 222, y: 150, w: 106, h: 57 },
                carZone: { x: -410, y: 40, w: 160, h: 100 }
            };
        }
    },
    {
        id: 'rocket-jump',
        title: 'Rocket Jump',
        difficulty: 4,
        hint: 'Too far to jump on wheels alone. Hold W to fire the booster before the ramp.',
        pieces: 2,
        par: 1,
        pickups: [[170, 87]],
        tools: ['car'],
        toolSettings: { car: carDefaults('rocket') },
        build(P) {
            const K = kit(P);
            const hero = K.hero(120, 87);
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 130], [-170, 130], [-90, 90]]),
                    K.spikes([[-70, 230], [60, 230]]),
                    K.wall([[70, 110], [200, 110]]),
                    K.cup([[215, 110], [215, 174], [335, 174], [335, 50]]),
                    hero
                ],
                hero,
                goal: { x: 222, y: 110, w: 106, h: 57 },
                carZone: { x: -410, y: 10, w: 200, h: 110 }
            };
        }
    }
];

export const CHALLENGES = [
    ...FIRST_PACKS, ...WATER_SAND, ...SKETCHBOOK, ...ROPE_PULLEY, ...JELLY_JAM, ...LIFTOFF, ...TOPSY_TURVY,
    ...MUSIC_BOX, ...OFF_ROAD, ...STUNT_SHOW, ...GRAND_TOUR, ...SINGULARITY
];

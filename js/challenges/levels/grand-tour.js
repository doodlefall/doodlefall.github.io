// Grand Tour: the finale. Every level needs two or three tools working together.
import { carDefaults } from '../../tools/car.js';
import { kit } from '../kit.js';

export const GRAND_TOUR = [
    {
        id: 'bucket-line',
        title: 'Bucket Line',
        difficulty: 3,
        hint: 'Float the raft up the well, then give the ball a rope to roll down to the cup.',
        pieces: 3,
        par: 2,
        pickups: [[-20, 0]],
        tools: ['fluid', 'chain'],
        toolSettings: { fluidType: 'water', chainAnchor: true },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-250, 92);
            return {
                bodies: [
                    K.wall([[-300, -180], [-300, 130], [-180, 130], [-180, -20]]),
                    // The roof leads the rising ball over the low rim on the right
                    K.wall([[-300, -130], [-170, -78]]),
                    K.block(-240, 115, 90, 14, 'wood'),
                    K.spikes([[-170, 222], [330, 222]]),
                    K.cup([[150, 80], [150, 150], [260, 150], [260, 30]]),
                    hero
                ],
                hero,
                goal: { x: 157, y: 88, w: 96, h: 56 }
            };
        }
    },
    {
        id: 'rube',
        title: 'Rube',
        difficulty: 4,
        hint: 'Ink ramps and lay note bars so the ball rings all three chimes on its way down to the cup.',
        pieces: 5,
        par: 4,
        pickups: [[100, -130]],
        tools: ['freehand', 'note'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -188);
            return {
                bodies: [
                    K.wall([[-330, -170], [-220, -150]]),
                    K.chime([[-120, -90], [-40, -80]], 'C4'),
                    K.chime([[200, -60], [200, 40]], 'E4'),
                    K.chime([[60, 110], [-60, 130]], 'G4'),
                    K.cup([[-250, 130], [-250, 190], [-140, 190], [-140, 130]]),
                    K.spikes([[-330, 222], [330, 222]]),
                    hero
                ],
                hero,
                goal: { x: -243, y: 138, w: 96, h: 46 }
            };
        }
    },
    {
        id: 'fire-escape',
        title: 'Fire Escape',
        difficulty: 4,
        hint: 'The ball is boxed in on a wooden floor, and wood burns. The fall onto the glass would shatter it.',
        pieces: 3,
        par: 2,
        pickups: [[-60, -40]],
        tools: ['fluid', 'jelly'],
        toolSettings: { fluidType: 'lava', brushSize: 8, jellyFirmness: 'jiggly' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-200, -167);
            return {
                bodies: [
                    K.wall([[-260, -260], [-260, -150]]),
                    K.wall([[-140, -260], [-140, -150]]),
                    K.block(-200, -143, 200, 14, 'wood', true),
                    K.plank([[-300, 80], [120, 110]], 'glass', true, 12),
                    K.spikes([[-320, 222], [130, 222]]),
                    K.cup([[130, 110], [130, 180], [240, 180], [240, 60]]),
                    hero
                ],
                hero,
                goal: { x: 137, y: 118, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'space-station',
        title: 'Space Station',
        difficulty: 5,
        hint: 'No gravity, and a wall all the way across. Build a craft around the ball, put a rocket on it, and fly it through a portal.',
        pieces: 4,
        par: 3,
        pickups: [[-100, -120]],
        tools: ['shape', 'thruster', 'portal'],
        toolSettings: { material: 'wood' },
        gravityDir: 'zero',
        build(P) {
            const K = kit(P);
            const hero = K.hero(-250, 0);
            return {
                bodies: [
                    K.wall([[40, -500], [40, 420]], 18),
                    K.cup([[160, -70], [280, -70], [280, 50], [160, 50]]),
                    hero
                ],
                hero,
                goal: { x: 167, y: -62, w: 106, h: 104 }
            };
        }
    },
    {
        id: 'the-works',
        title: 'The Works',
        difficulty: 5,
        hint: 'Blast the stone wall, push the ball on, and rope the spiked pit so it rolls across to the cup.',
        pieces: 4,
        par: 3,
        pickups: [[50, 60]],
        tools: ['car', 'bomb', 'chain'],
        toolSettings: { car: carDefaults('buggy'), chainAnchor: true },
        build(P) {
            const K = kit(P);
            const land = K.terrain('road', -320, -40, 150, 150, { height: 60, seed: 3, props: false });
            const hero = K.hero(-100, land.groundY(-100) - 17);
            const stones = [];
            for (const x of [-220, -178]) {
                const y = land.groundY(x) - 22;
                for (let row = 0; row < 3; row++) stones.push(K.block(x, y - row * 44, 40, 44, 'stone'));
            }
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 150], [-320, 150]]),
                    ...land.bodies,
                    ...stones,
                    K.wall([[-40, 150], [-40, 240], [140, 240], [140, 150], [256, 150]]),
                    K.spikes([[-36, 232], [136, 232]]),
                    K.cup([[268, 150], [268, 214], [380, 214], [380, 90]]),
                    hero
                ],
                constraints: land.constraints,
                hero,
                goal: { x: 275, y: 150, w: 98, h: 57 },
                carZone: { x: -415, y: 20, w: 150, h: 125 }
            };
        }
    }
];

// Stunt Show: the car and one more tool. A stunt park, a kicker you build, a portal for the ball, a volcano
// to put out and a wall to blow up.
import { carDefaults } from '../../tools/car.js';
import { kit } from '../kit.js';

// Most Stunt Show levels: a flat start for the car on the left, the cup at the far right
const CAR_ZONE = { x: -415, y: 20, w: 150, h: 125 };
const CUP = [[268, 150], [268, 214], [380, 214], [380, 90]];
const GOAL = { x: 275, y: 150, w: 98, h: 57 };

export const STUNT_SHOW = [
    {
        id: 'stunt-park',
        title: 'Stunt Park',
        difficulty: 2,
        hint: 'Jump the pit, run the TNT, bounce the hump and smash the glass. The ball waits behind it. W boosts.',
        pieces: 2,
        par: 1,
        pickups: [[-150, 40]],
        tools: ['car'],
        toolSettings: { car: carDefaults('rocket') },
        build(P) {
            const K = kit(P);
            // The park is too short for its own TNT and glass: they go in by hand, one TNT on the landing flat
            const land = K.terrain('stunt', -320, 260, 150, 150, { height: 120, props: false });
            const hero = K.hero(242, land.groundY(242) - 17);
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 150], [-320, 150]]),
                    ...land.bodies,
                    K.tnt(40, land.groundY(40) - 18, 34),
                    K.block(208, land.groundY(208) - 48, 14, 96, 'glass'),
                    K.cup(CUP),
                    hero
                ],
                constraints: land.constraints,
                hero,
                goal: GOAL,
                carZone: CAR_ZONE
            };
        }
    },
    {
        id: 'ramp-builder',
        title: 'Ramp Builder',
        difficulty: 3,
        hint: 'A spiked pit and no way over. Build a kicker ramp, and come at it fast.',
        pieces: 3,
        par: 2,
        pickups: [[-40, 40]],
        tools: ['car', 'wall'],
        toolSettings: { car: carDefaults('buggy') },
        build(P) {
            const K = kit(P);
            const hero = K.hero(150, 133);
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 150], [-120, 150], [-120, 240], [40, 240], [40, 150], [256, 150]]),
                    K.spikes([[-116, 232], [36, 232]]),
                    K.cup(CUP),
                    hero
                ],
                hero,
                goal: GOAL,
                carZone: CAR_ZONE
            };
        }
    },
    {
        id: 'portal-drive',
        title: 'Portal Drive',
        difficulty: 3,
        hint: 'The cup is up on the cliff. Cars don\'t fit through portals, but the ball does, and it keeps its speed.',
        pieces: 3,
        par: 2,
        pickups: [[160, -170]],
        tools: ['car', 'portal'],
        toolSettings: { car: carDefaults('buggy') },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-120, 133);
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 150], [100, 150], [100, -100], [180, -100]]),
                    K.cup([[190, -100], [190, -36], [310, -36], [310, -160]]),
                    hero
                ],
                hero,
                goal: { x: 197, y: -100, w: 106, h: 57 },
                carZone: CAR_ZONE
            };
        }
    },
    {
        id: 'volcano-run',
        title: 'Volcano Run',
        difficulty: 4,
        hint: 'The road goes over the top, through a crater of lava. Water turns lava to stone.',
        pieces: 3,
        par: 2,
        pickups: [[-60, -120]],
        tools: ['car', 'fluid'],
        toolSettings: { car: carDefaults('monster'), fluidType: 'water' },
        build(P) {
            const K = kit(P);
            const land = K.terrain('volcano', -320, 260, 150, 150, { height: 150, seed: 2, clear: [[190, 260]] });
            const hero = K.hero(215, land.groundY(215) - 17);
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 150], [-320, 150]]),
                    ...land.bodies,
                    // A chock keeps the ball from rolling down the foot of the volcano on its own
                    K.block(236, land.groundY(236) - 13, 12, 26, 'stone', true),
                    K.cup(CUP),
                    hero
                ],
                constraints: land.constraints,
                hero,
                goal: GOAL,
                carZone: CAR_ZONE
            };
        }
    },
    {
        id: 'demolition-derby',
        title: 'Demolition Derby',
        difficulty: 5,
        hint: 'Stone blocks too heavy to shove, and TNT in front of them. Blast a way through, but not the car.',
        pieces: 3,
        par: 2,
        pickups: [[10, 60]],
        tools: ['car', 'bomb'],
        toolSettings: { car: carDefaults('buggy') },
        build(P) {
            const K = kit(P);
            const hero = K.hero(200, 133);
            const stones = [];
            for (let row = 0; row < 3; row++) {
                stones.push(K.block(60, 128 - row * 44, 40, 44, 'stone'), K.block(102, 128 - row * 44, 40, 44, 'stone'));
            }
            return {
                bodies: [
                    K.wall([[-420, 20], [-420, 150], [256, 150]]),
                    K.tnt(-60, 132),
                    K.tnt(-10, 132),
                    ...stones,
                    K.cup(CUP),
                    hero
                ],
                hero,
                goal: GOAL,
                carZone: CAR_ZONE
            };
        }
    }
];

// Water & Sand: the liquid tool pours water or sand. Wood floats, sand piles up and weighs, water cracks hot
// glass and turns the top of a lava pool into rock.
import { kit } from '../kit.js';

export const WATER_SAND = [
    {
        id: 'rising-tide',
        title: 'Rising Tide',
        difficulty: 1,
        hint: 'The ball sits on a wooden raft at the bottom of a well. Wood floats: pour water into the well.',
        pieces: 2,
        par: 1,
        pickups: [[130, 40]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'water' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-10, 152);
            return {
                bodies: [
                    K.wall([[-60, -120], [-60, 190], [60, 190], [60, 40]]),
                    // The roof leads the rising ball over the low rim on the right
                    K.wall([[-60, -70], [70, -18]]),
                    K.wall([[60, 40], [200, 110]]),
                    K.cup([[210, 110], [210, 180], [320, 180], [320, 60]]),
                    K.block(0, 175, 90, 14, 'wood'),
                    hero
                ],
                hero,
                goal: { x: 217, y: 118, w: 96, h: 56 }
            };
        }
    },
    {
        id: 'sandbag',
        title: 'Sandbag',
        difficulty: 2,
        hint: 'Spikes wait at the bottom of the pit. Fill it with sand and roll across.',
        pieces: 2,
        par: 1,
        pickups: [[0, 40]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'sand' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -70);
            return {
                bodies: [
                    K.wall([[-330, -60], [-60, 60]]),
                    K.wall([[-60, 60], [-60, 120], [60, 120], [60, 60], [180, 80]]),
                    K.spikes([[-48, 106], [48, 106]]),
                    K.cup([[190, 80], [190, 150], [300, 150], [300, 40]]),
                    hero
                ],
                hero,
                goal: { x: 197, y: 88, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'counterweight',
        title: 'Counterweight',
        difficulty: 3,
        hint: 'A heavy gate hangs from a seesaw across the road. Weigh down the bucket on its other end.',
        pieces: 2,
        par: 1,
        pickups: [[120, 40]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'sand' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-250, 21);
            // Plank, the bucket's two walls on its left end, and the gate hanging from its right end
            const seesaw = K.compound([
                [-55, -110, 240, 12],
                [-170, -135, 12, 50],
                [-108, -135, 12, 50],
                [50, -25, 14, 155]
            ], 'wood');
            return {
                bodies: [
                    K.wall([[-330, 40], [200, 70]]),
                    K.cup([[210, 70], [210, 140], [320, 140], [320, 30]]),
                    // Stops the bucket end once the gate is up
                    K.block(-160, -40, 30, 16, 'stone', true),
                    seesaw,
                    hero
                ],
                constraints: [K.pinAt(seesaw, -60, -110)],
                hero,
                goal: { x: 217, y: 78, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'quench',
        title: 'Quench',
        difficulty: 3,
        hint: 'Lava heats the glass under the ball. Hot glass cracks when water hits it.',
        pieces: 2,
        par: 1,
        pickups: [[100, 96]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'water' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(30, 1);
            return {
                bodies: [
                    K.plank([[-170, 28], [-170, 100], [-30, 100], [-30, 28]], 'stone', true, 12),
                    ...K.pool(-163, 30, -37, 94, 'lava'),
                    K.block(-45, 22, 230, 12, 'glass', true),
                    K.wall([[-70, -60], [-70, 14]]),
                    K.wall([[76, -60], [76, 14]]),
                    K.wall([[-15, 70], [170, 150]]),
                    K.cup([[180, 150], [180, 220], [290, 220], [290, 110]]),
                    hero
                ],
                hero,
                goal: { x: 187, y: 158, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'cool-it',
        title: 'Cool It',
        difficulty: 4,
        hint: 'A lava moat cuts the road, and this ball is heavy: it sinks in lava. Water turns the top of a lava pool into rock.',
        pieces: 3,
        par: 1,
        pickups: [[30, 70]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'water' },
        build(P) {
            const K = kit(P);
            // Twelve times the usual ball's weight: on lava the usual one floats across
            const hero = K.hero(-300, -69, 12);
            return {
                bodies: [
                    // The road ends over the moat: the ball drops in
                    K.wall([[-330, -60], [-75, 35]]),
                    // The far rim is level with the lava, so the ball rolls off the crust; the near one is
                    // higher, so spilt water runs off the far way
                    K.wall([[-70, 85], [-70, 150], [70, 150], [70, 114], [200, 144]]),
                    ...K.pool(-62, 90, 62, 142, 'lava', true),
                    K.cup([[210, 144], [210, 214], [320, 214], [320, 104]]),
                    hero
                ],
                hero,
                goal: { x: 217, y: 152, w: 96, h: 55 }
            };
        }
    }
];

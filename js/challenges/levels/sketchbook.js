// Sketchbook: freehand ink and the spray. Ink is solid but loose: whatever you draw falls when gravity is on.
import { kit } from '../kit.js';

export const SKETCHBOOK = [
    {
        id: 'doodle-bridge',
        title: 'Doodle Bridge',
        difficulty: 1,
        hint: 'Ink falls like anything else. Draw a plank that rests on both ledges.',
        pieces: 2,
        par: 1,
        pickups: [[0, 10]],
        tools: ['freehand'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -72);
            return {
                bodies: [
                    K.wall([[-330, -60], [-70, 40]]),
                    K.wall([[70, 40], [200, 70]]),
                    K.spikes([[-60, 220], [60, 220]]),
                    K.cup([[210, 70], [210, 140], [320, 140], [320, 30]]),
                    hero
                ],
                hero,
                goal: { x: 217, y: 78, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'rolling-stone',
        title: 'Rolling Stone',
        difficulty: 2,
        hint: 'The ball sits still behind a little lip. Draw something at the top of the slope and let it roll down.',
        pieces: 2,
        par: 1,
        pickups: [[118, -10]],
        tools: ['freehand'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(60, 37);
            return {
                bodies: [
                    K.wall([[-330, -160], [-60, 60], [100, 60], [112, 46]]),
                    K.cup([[125, 60], [125, 130], [235, 130], [235, 20]]),
                    hero
                ],
                hero,
                goal: { x: 132, y: 68, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'confetti',
        title: 'Confetti',
        difficulty: 2,
        hint: 'Spikes line the pit. Fill it with sprayed shapes and roll over them.',
        pieces: 2,
        par: 1,
        pickups: [[0, 20]],
        tools: ['spray'],
        toolSettings: { sprayShape: 'square' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -70);
            return {
                bodies: [
                    K.wall([[-330, -60], [-70, 50]]),
                    K.wall([[-70, 50], [-70, 120], [70, 120], [70, 50], [190, 70]]),
                    K.spikes([[-58, 106], [58, 106]]),
                    K.cup([[200, 70], [200, 140], [310, 140], [310, 30]]),
                    hero
                ],
                hero,
                goal: { x: 207, y: 78, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'lever',
        title: 'Lever',
        difficulty: 3,
        hint: 'Draw a lever over the post, its low end under the ball. The stone lands on its high end.',
        pieces: 2,
        par: 1,
        pickups: [[190, -40]],
        tools: ['freehand'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(130, 60);
            return {
                bodies: [
                    K.wall([[-330, 130], [230, 130]]),
                    K.wall([[0, 122], [0, 84]], 20),
                    K.wall([[175, 122], [175, 106]]),
                    K.cup([[230, 40], [230, 130], [350, 130], [350, 20]]),
                    K.block(-130, -200, 46, 46, 'stone'),
                    hero
                ],
                hero,
                goal: { x: 237, y: 62, w: 106, h: 61 }
            };
        }
    },
    {
        id: 'dominoes',
        title: 'Dominoes',
        difficulty: 3,
        hint: 'Ink a row of upright dominoes from the slope to the shelf. The crate starts them off.',
        pieces: 4,
        par: 3,
        pickups: [[175, 40]],
        tools: ['freehand'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(140, 47);
            return {
                bodies: [
                    K.wall([[-330, -60], [-200, 100], [-190, 120], [120, 120], [120, 70], [200, 70]]),
                    K.cup([[215, 70], [215, 150], [320, 150], [320, 40]]),
                    K.crate(-280, -150, 40, 40),
                    hero
                ],
                hero,
                goal: { x: 222, y: 78, w: 91, h: 65 }
            };
        }
    }
];

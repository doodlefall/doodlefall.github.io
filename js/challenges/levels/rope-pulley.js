// Rope & Pulley: ropes that tie onto what they are drawn from and to, and pins (some of them motors).
import { kit } from '../kit.js';

export const ROPE_PULLEY = [
    {
        id: 'rope-bridge',
        title: 'Rope Bridge',
        difficulty: 1,
        hint: 'Draw a rope from one ledge to the other: its ends tie on. Roll across the sag.',
        pieces: 2,
        par: 1,
        pickups: [[0, 25]],
        tools: ['chain'],
        toolSettings: { chainAnchor: true },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -72);
            return {
                bodies: [
                    K.wall([[-330, -60], [-90, 30]]),
                    K.wall([[90, 30], [200, 60]]),
                    K.spikes([[-70, 220], [70, 220]]),
                    K.cup([[210, 60], [210, 130], [320, 130], [320, 20]]),
                    hero
                ],
                hero,
                goal: { x: 217, y: 68, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'wrecking-ball',
        title: 'Wrecking Ball',
        difficulty: 2,
        hint: 'Tie the stone ball to the hook: draw a rope from one to the other. Let it swing into the golden ball.',
        pieces: 2,
        par: 1,
        pickups: [[130, -40]],
        tools: ['chain'],
        toolSettings: { chainAnchor: true },
        build(P) {
            const K = kit(P);
            const hero = K.hero(45, -50);
            return {
                bodies: [
                    K.block(0, -200, 20, 20, 'stone', true),
                    K.ball(-150, -200, 22, 'stone'),
                    K.wall([[30, -27], [90, -27]]),
                    K.wall([[110, 40], [240, 100]]),
                    K.cup([[250, 100], [250, 170], [350, 170], [350, 60]]),
                    hero
                ],
                hero,
                goal: { x: 257, y: 108, w: 86, h: 55 }
            };
        }
    },
    {
        id: 'cut-the-rope',
        title: 'Cut the Rope',
        difficulty: 2,
        hint: 'The ball rides on a stone tray hung from two wooden ropes. Wood burns: cut one, and the tray tips that way.',
        pieces: 2,
        par: 1,
        pickups: [[90, 110]],
        tools: ['fluid'],
        toolSettings: { fluidType: 'lava', brushSize: 8 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, 20);
            // Two low bumps keep the ball in the middle while the tray hangs level; tipped, it rolls over them
            const tray = K.compound([[0, 40, 160, 10], [-16, 33.5, 6, 3], [16, 33.5, 6, 3]], 'stone');
            const left = K.rope([[-70, -100], [-70, 22]], { material: 'wood', r: 5, ends: [[-70, -110], { body: tray, x: -70, y: 32 }] });
            const right = K.rope([[70, -100], [70, 22]], { material: 'wood', r: 5, ends: [[70, -110], { body: tray, x: 70, y: 32 }] });
            return {
                bodies: [
                    K.block(-70, -118, 16, 16, 'stone', true),
                    K.block(70, -118, 16, 16, 'stone', true),
                    // What the tray's loose end comes down on when a rope goes: a ramp to that side
                    K.block(-50, 140, 16, 16, 'stone', true),
                    K.block(50, 140, 16, 16, 'stone', true),
                    tray,
                    ...left.bodies,
                    ...right.bodies,
                    K.spikes([[-200, 215], [-10, 215]]),
                    K.cup([[40, 160], [40, 225], [180, 225], [180, 90]]),
                    hero
                ],
                constraints: [...left.constraints, ...right.constraints],
                hero,
                goal: { x: 47, y: 165, w: 126, h: 53 }
            };
        }
    },
    {
        id: 'seesaw',
        title: 'Seesaw',
        difficulty: 3,
        hint: 'The plank is loose. Pin it to its post, and the falling stone flings the ball.',
        pieces: 2,
        par: 1,
        pickups: [[230, -120]],
        tools: ['joint'],
        toolSettings: { jointType: 'pin', motorEnabled: false },
        build(P) {
            const K = kit(P);
            const hero = K.hero(130, 19);
            return {
                bodies: [
                    K.wall([[-330, 130], [180, 130]]),
                    K.wall([[0, 130], [0, 60]], 16),
                    K.block(140, 75, 20, 16, 'stone', true),
                    K.wall([[162, 64], [162, 48]], 10),
                    K.block(0, 40, 300, 12, 'wood'),
                    K.block(-120, -220, 40, 40, 'stone'),
                    K.cup([[200, 60], [200, 130], [360, 130], [360, -60]]),
                    hero
                ],
                hero,
                goal: { x: 207, y: 68, w: 146, h: 55 }
            };
        }
    },
    {
        id: 'kit-car',
        title: 'Kit Car',
        difficulty: 4,
        hint: 'A plank and two wheels. Click where a wheel overlaps the plank to pin it on as a motor, and drive the ball home.',
        pieces: 3,
        par: 2,
        pickups: [[100, 127]],
        tools: ['joint'],
        toolSettings: { jointType: 'pin', motorEnabled: true, motorSpeed: 3 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(40, 127);
            return {
                bodies: [
                    K.wall([[-330, 150], [150, 150]]),
                    K.cup([[160, 150], [160, 214], [280, 214], [280, 90]]),
                    K.block(-200, 100, 160, 14, 'metal'),
                    K.ball(-262, 108, 22, 'rubber'),
                    K.ball(-138, 108, 22, 'rubber'),
                    hero
                ],
                hero,
                goal: { x: 167, y: 150, w: 106, h: 57 }
            };
        }
    }
];

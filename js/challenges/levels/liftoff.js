// Liftoff: rocket thrusters. Draw something to carry the ball and mount rockets on it (never on the ball);
// some levels fire rockets on W instead of all the time, and one brings its own rocket sled.
import { kit } from '../kit.js';

export const LIFTOFF = [
    {
        id: 'push-start',
        title: 'Push Start',
        difficulty: 2,
        hint: 'Draw a block behind the ball, then mount a rocket on it that pushes right.',
        pieces: 3,
        par: 2,
        pickups: [[75, 80]],
        tools: ['shape', 'thruster'],
        toolSettings: { material: 'wood', singleShapeType: 'rectangle', thrusterAuto: true },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-150, 127);
            return {
                bodies: [
                    K.wall([[-330, 150], [0, 150], [150, 60], [200, 60]]),
                    K.cup([[210, 60], [210, 130], [320, 130], [320, 20]]),
                    hero
                ],
                hero,
                goal: { x: 217, y: 68, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'sled',
        title: 'Sled',
        difficulty: 3,
        hint: 'The rocket sled fires on Go, with the ball aboard. Build it a ramp to jump the spike pit.',
        pieces: 2,
        par: 1,
        pickups: [[40, 40]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-260, 120);
            const sled = K.compound([[-260, 140, 80, 10], [-296, 126, 8, 28], [-224, 126, 8, 28]], 'wood');
            return {
                bodies: [
                    K.wall([[-330, 150], [-40, 150]]),
                    K.spikes([[-30, 215], [110, 215]]),
                    K.wall([[120, 150], [230, 150]]),
                    K.cup([[240, 150], [240, 214], [350, 214], [350, 90]]),
                    sled,
                    hero
                ],
                thrusters: [{ body: sled, localPos: { x: -40, y: 0 }, localDir: { x: 1, y: 0 }, power: 1.2 }],
                hero,
                goal: { x: 247, y: 150, w: 96, h: 57 }
            };
        }
    },
    {
        id: 'hover',
        title: 'Hover',
        difficulty: 3,
        hint: 'Your rockets fire while you hold W. Mount them on the tray, fly it over the pit, and let go to land.',
        pieces: 3,
        par: 2,
        pickups: [[0, -80]],
        tools: ['thruster'],
        toolSettings: { thrusterAuto: false },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-230, 80);
            const tray = K.compound([[-230, 100, 120, 10], [-286, 88, 8, 20], [-174, 88, 8, 20]], 'wood');
            return {
                bodies: [
                    K.wall([[-330, 112], [-160, 112]]),
                    K.spikes([[-150, 215], [150, 215]]),
                    K.wall([[160, 112], [230, 112]]),
                    K.cup([[240, 112], [240, 180], [350, 180], [350, 60]]),
                    tray,
                    hero
                ],
                hero,
                goal: { x: 247, y: 118, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'moon-shot',
        title: 'Moon Shot',
        difficulty: 4,
        hint: 'Draw a plank under the floating ball and fly it up the shaft with rockets pointing up. Steer for the ledge.',
        pieces: 4,
        par: 3,
        pickups: [[0, -100]],
        tools: ['shape', 'thruster'],
        toolSettings: { material: 'wood', singleShapeType: 'rectangle', thrusterAuto: true, thrustPower: 1.6 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, 100);
            return {
                bodies: [
                    K.wall([[-70, -230], [-70, 150], [70, 150], [70, -150], [180, -130]]),
                    K.cup([[190, -130], [190, -60], [300, -60], [300, -170]]),
                    hero
                ],
                hero,
                goal: { x: 197, y: -122, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'retro-rocket',
        title: 'Retro Rocket',
        difficulty: 5,
        hint: 'Your rockets fire while you hold W. Brake the fall: the cup has a glass floor, and spikes wait under it.',
        pieces: 3,
        par: 2,
        pickups: [[0, -100]],
        tools: ['shape', 'thruster'],
        toolSettings: { material: 'wood', singleShapeType: 'rectangle', thrusterAuto: false, thrustPower: 1.6 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -280);
            return {
                bodies: [
                    K.cup([[-90, 60], [-90, 170]]),
                    K.cup([[90, 60], [90, 170]]),
                    K.plank([[-90, 160], [90, 160]], 'glass', true, 12),
                    K.spikes([[-80, 222], [80, 222]]),
                    hero
                ],
                hero,
                goal: { x: -83, y: 100, w: 166, h: 52 }
            };
        }
    }
];

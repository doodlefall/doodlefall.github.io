// Jelly Jam: the jelly brush. Jelly is bouncy and soft, loose like ink, and acid and lava can't touch it.
import { kit } from '../kit.js';

export const JELLY_JAM = [
    {
        id: 'jelly-trampoline',
        title: 'Trampoline',
        difficulty: 1,
        hint: 'Jelly is bouncy. Put some on the tilted pad and bounce the ball over to the cup.',
        pieces: 2,
        par: 1,
        pickups: [[-80, -100]],
        tools: ['jelly'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-200, -250);
            return {
                bodies: [
                    K.wall([[-260, 140], [-140, 160]]),
                    K.spikes([[-330, 222], [40, 222]]),
                    K.cup([[50, 80], [50, 160], [170, 160], [170, 30]]),
                    hero
                ],
                hero,
                goal: { x: 57, y: 90, w: 106, h: 63 }
            };
        }
    },
    {
        id: 'acid-crossing',
        title: 'Acid Crossing',
        difficulty: 2,
        hint: 'The ball would sink to the bottom of the acid. Acid can\'t touch jelly: lay a jelly bridge.',
        pieces: 2,
        par: 1,
        pickups: [[0, 10]],
        tools: ['jelly'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -69);
            return {
                bodies: [
                    K.wall([[-330, -60], [-110, 40]]),
                    K.wall([[-110, 40], [-110, 140], [110, 140], [110, 40], [200, 60]]),
                    ...K.pool(-102, 60, 102, 132, 'acid'),
                    K.cup([[210, 60], [210, 130], [320, 130], [320, 20]]),
                    hero
                ],
                hero,
                goal: { x: 217, y: 68, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'backstop',
        title: 'Backstop',
        difficulty: 2,
        hint: 'The ball flies clean over the cup and rolls on into the spikes. Put something soft in its way to send it back.',
        pieces: 2,
        par: 1,
        pickups: [[60, 60]],
        tools: ['jelly'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -188);
            return {
                bodies: [
                    K.wall([[-330, -200], [-160, 0], [-110, 5]]),
                    // The cup sits right under the launch, its right rim running on as a ledge to the spikes
                    K.cup([[-110, 80], [-110, 200], [-20, 200], [-20, 135]]),
                    K.wall([[-20, 135], [130, 135]]),
                    K.spikes([[140, 20], [140, 200]]),
                    hero
                ],
                hero,
                goal: { x: -103, y: 140, w: 76, h: 53 }
            };
        }
    },
    {
        id: 'cushion',
        title: 'Cushion',
        difficulty: 3,
        hint: 'A long fall onto glass shatters it. Soften the landing.',
        pieces: 2,
        par: 1,
        pickups: [[60, 70]],
        tools: ['jelly'],
        toolSettings: { jellyFirmness: 'jiggly' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-200, -280);
            return {
                bodies: [
                    K.plank([[-280, 80], [120, 110]], 'glass', true, 12),
                    K.spikes([[-300, 222], [130, 222]]),
                    K.cup([[130, 110], [130, 180], [240, 180], [240, 60]]),
                    hero
                ],
                hero,
                goal: { x: 137, y: 118, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'trampoline-act',
        title: 'Trampoline Act',
        difficulty: 4,
        hint: 'Bounce over the wall, then land softly: the cup has a glass floor.',
        pieces: 3,
        par: 2,
        pickups: [[-40, -150]],
        tools: ['jelly'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-250, -280);
            return {
                bodies: [
                    K.wall([[-300, 150], [-180, 168]]),
                    K.wall([[0, -40], [0, 222]], 18),
                    K.spikes([[-330, 222], [-16, 222]]),
                    // The cup's floor is the glass: under it, spikes
                    K.cup([[80, 80], [80, 150]]),
                    K.cup([[230, 20], [230, 150]]),
                    K.plank([[80, 140], [230, 140]], 'glass', true, 12),
                    K.spikes([[90, 215], [220, 215]]),
                    hero
                ],
                hero,
                goal: { x: 87, y: 88, w: 136, h: 45 }
            };
        }
    }
];

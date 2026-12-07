// Music Box: chimes. Every chime in a level has to ring before the goal counts (the bar shows how many have
// rung); in Do-Re-Mi they ring in order. Note bars from the Note tool are platforms that sing.
import { kit } from '../kit.js';

export const MUSIC_BOX = [
    {
        id: 'first-note',
        title: 'First Note',
        difficulty: 1,
        hint: 'Ring the chime on the way down: the goal only counts once it has rung.',
        pieces: 3,
        par: 2,
        pickups: [[0, 30]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -96);
            return {
                bodies: [
                    K.wall([[-330, -80], [-150, -40]]),
                    K.chime([[-40, 70], [60, 90]], 'E4'),
                    K.cup([[190, 110], [190, 180], [300, 180], [300, 60]]),
                    hero
                ],
                hero,
                goal: { x: 197, y: 118, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'staircase',
        title: 'Staircase',
        difficulty: 2,
        hint: 'Four chimes down a staircase with gaps between. Bridge them with note bars and ring every step.',
        pieces: 4,
        par: 3,
        pickups: [[-110, -70]],
        tools: ['note'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-290, -140);
            return {
                bodies: [
                    K.chime([[-310, -120], [-220, -110]], 'C4'),
                    K.chime([[-150, -50], [-70, -40]], 'E4'),
                    K.chime([[0, 20], [80, 30]], 'G4'),
                    K.chime([[150, 90], [230, 100]], 'C5'),
                    K.cup([[245, 110], [245, 180], [340, 180], [340, 60]]),
                    K.spikes([[-330, 222], [330, 222]]),
                    hero
                ],
                hero,
                goal: { x: 252, y: 118, w: 82, h: 55 }
            };
        }
    },
    {
        id: 'xylophone',
        title: 'Xylophone',
        difficulty: 3,
        hint: 'Roll the ball along all five bars of the xylophone. It starts too high, and there is a gap.',
        pieces: 3,
        par: 2,
        pickups: [[55, -20]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -154);
            return {
                bodies: [
                    K.wall([[-330, -140], [-200, -100]]),
                    K.chime([[-150, -10], [-100, -6]], 'C4'),
                    K.chime([[-90, -2], [-40, 2]], 'D4'),
                    K.chime([[-30, 6], [20, 10]], 'E4'),
                    K.chime([[90, 30], [140, 34]], 'G4'),
                    K.chime([[150, 38], [200, 42]], 'A4'),
                    K.cup([[210, 60], [210, 130], [320, 130], [320, 20]]),
                    K.spikes([[-330, 222], [330, 222]]),
                    hero
                ],
                hero,
                goal: { x: 217, y: 68, w: 96, h: 55 }
            };
        }
    },
    {
        id: 'drum-roll',
        title: 'Drum Roll',
        difficulty: 4,
        hint: 'Ring the high chime on the right, then the low one, then drop into the cup. Your walls are rubber.',
        pieces: 4,
        par: 3,
        pickups: [[60, -60]],
        tools: ['wall', 'note'],
        toolSettings: { material: 'rubber' },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-250, -250);
            return {
                bodies: [
                    K.chime([[150, -200], [150, -100]], 'G4'),
                    K.chime([[-60, 160], [40, 160]], 'C4'),
                    K.cup([[-330, 120], [-330, 200], [-220, 200], [-220, 120]]),
                    hero
                ],
                hero,
                goal: { x: -323, y: 128, w: 96, h: 65 }
            };
        }
    },
    {
        id: 'do-re-mi',
        title: 'Do-Re-Mi',
        difficulty: 5,
        hint: 'Ring the chimes in order: 1, 2, 3. A wrong one puts them all out again.',
        pieces: 4,
        par: 3,
        pickups: [[0, -150]],
        tools: ['note'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -260);
            return {
                bodies: [
                    K.chime([[-260, -80], [-180, -70]], 'C4', 1),
                    K.chime([[180, -10], [260, 0]], 'D4', 2),
                    K.chime([[60, 110], [-80, 140]], 'E4', 3),
                    K.cup([[-210, 160], [-210, 215], [-100, 215], [-100, 160]]),
                    K.spikes([[-90, 222], [330, 222]]),
                    K.spikes([[-330, 222], [-222, 222]]),
                    hero
                ],
                hero,
                goal: { x: -203, y: 168, w: 96, h: 40 }
            };
        }
    }
];

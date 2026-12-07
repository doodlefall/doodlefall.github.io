// Topsy-Turvy: levels that point gravity up, switch it off, or flip it over every few seconds.
import { kit } from '../kit.js';

export const TOPSY_TURVY = [
    {
        id: 'upside-down',
        title: 'Upside Down',
        difficulty: 1,
        hint: 'Gravity points up here. The ball falls to the ceiling, and the cup hangs from it.',
        pieces: 3,
        par: 2,
        pickups: [[-20, -58]],
        tools: ['wall'],
        gravityDir: 'up',
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, 98);
            return {
                bodies: [
                    K.wall([[-330, 80], [-120, 10]]),
                    K.cup([[110, -80], [205, -104], [205, -144], [275, -144], [275, -84]]),
                    hero
                ],
                hero,
                goal: { x: 209, y: -140, w: 62, h: 42 }
            };
        }
    },
    {
        id: 'drift',
        title: 'Drift',
        difficulty: 2,
        hint: 'No gravity: the ball floats, and keeps going once pushed. One blast sends it into the box.',
        pieces: 2,
        par: 1,
        pickups: [[0, 10]],
        tools: ['bomb'],
        gravityDir: 'zero',
        build(P) {
            const K = kit(P);
            const hero = K.hero(-220, 80);
            return {
                bodies: [
                    K.cup([[150, -80], [270, -80], [270, 40], [150, 40]]),
                    K.spikes([[-330, 220], [330, 220]]),
                    hero
                ],
                hero,
                goal: { x: 157, y: -72, w: 106, h: 104 }
            };
        }
    },
    {
        id: 'ceiling-run',
        title: 'Ceiling Run',
        difficulty: 3,
        hint: 'Gravity points up, and a wall blocks the ceiling. What goes in a portal comes out the other one.',
        pieces: 3,
        par: 2,
        pickups: [[100, 70]],
        tools: ['portal'],
        gravityDir: 'up',
        build(P) {
            const K = kit(P);
            const hero = K.hero(-300, -58);
            return {
                bodies: [
                    K.wall([[-330, -80], [-62, -110]]),
                    K.wall([[-50, 110], [-50, -132]], 18),
                    K.cup([[60, -60], [60, -120], [150, -120], [150, -60]]),
                    hero
                ],
                hero,
                goal: { x: 66, y: -114, w: 78, h: 48 }
            };
        }
    },
    {
        id: 'orbit',
        title: 'Orbit',
        difficulty: 4,
        hint: 'No gravity, and a white hole guards the box. Pull the ball past it with a strong black hole.',
        pieces: 2,
        par: 1,
        pickups: [[-60, -70]],
        tools: ['blackhole'],
        toolSettings: { wellStrength: 2 },
        gravityDir: 'zero',
        build(P) {
            const K = kit(P);
            const hero = K.hero(-250, 0);
            return {
                bodies: [
                    K.cup([[130, -60], [250, -60], [250, 60], [130, 60]]),
                    hero
                ],
                wells: [{ x: 50, y: 10, mode: 'push', strength: 1 }],
                hero,
                goal: { x: 137, y: -52, w: 106, h: 104 }
            };
        }
    },
    {
        id: 'flip-flop',
        title: 'Flip-Flop',
        difficulty: 5,
        hint: 'Gravity flips over every four seconds. Build a road that leads right both ways up.',
        pieces: 3,
        par: 2,
        pickups: [[0, 0]],
        tools: ['wall'],
        gravityDir: 'down',
        gravityFlip: 240,
        build(P) {
            const K = kit(P);
            const hero = K.hero(-262, 0);
            return {
                bodies: [
                    // The start pocket opens to the right, whichever way gravity points
                    K.wall([[-230, -40], [-300, -30], [-300, 30], [-230, 40]]),
                    K.cup([[150, -110], [270, -110], [270, 110], [150, 110]]),
                    K.spikes([[-330, 215], [330, 215]]),
                    K.spikes([[-330, -215], [330, -215]]),
                    hero
                ],
                hero,
                goal: { x: 157, y: -102, w: 106, h: 204 }
            };
        }
    }
];

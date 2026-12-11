// Singularity: what black holes have learnt since Event Horizon. A hole can be fed until it fires a jet, shot
// from the hole gun, starved until it fades away, made to slow time, or sent along a rail. Three of the levels
// have a feeding goal (challenges/feeding.js): the meter in the level bar says what the holes may eat.
import { kit } from '../kit.js';

export const SINGULARITY = [
    {
        id: 'dinner-bell',
        title: 'Dinner Bell',
        difficulty: 2,
        hint: 'Bridge the pit so the logs roll down to the black hole. A well-fed hole fires a jet, and the jet burns the trapdoor under the ball.',
        pieces: 2,
        par: 1,
        pickups: [[200, 10]],
        tools: ['wall'],
        feed: { atLeast: 4000 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(200, -82);
            return {
                bodies: [
                    // The shelf the logs lie on, and the pit they roll into
                    K.wall([[-340, -220], [-340, -150], [-140, -80]]),
                    K.wall([[-140, -80], [-140, 170], [40, 170]]),
                    K.cup([[40, -10], [40, 170], [300, 170], [300, -220]]),
                    // The ball's cell: its floor is a wooden trapdoor, right in the way of the jet
                    K.wall([[150, -130], [150, -66], [168, -66]]),
                    K.wall([[232, -66], [300, -66]]),
                    K.plank([[170, -60], [230, -60]], 'wood'),
                    K.ball(-302, -169, 22, 'wood'),
                    K.ball(-256, -153, 22, 'wood'),
                    K.ball(-210, -137, 22, 'wood'),
                    K.ball(-164, -121, 22, 'wood'),
                    hero
                ],
                hero,
                wells: [{ x: 200, y: 115, strength: 0.6, grows: true, jets: true, jetAngle: -90 }],
                goal: { x: 47, y: 0, w: 246, h: 163 }
            };
        }
    },
    {
        id: 'clean-cut',
        title: 'Clean Cut',
        difficulty: 3,
        hint: 'The hole gun shoots through walls, and every bite it takes counts. Cut across the beams, never along them: one shot straight down does both.',
        pieces: 3,
        par: 1,
        pickups: [[0, -40]],
        tools: ['holegun'],
        feed: { atMost: 1800 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -127);
            return {
                bodies: [
                    // The vault: closed all round
                    K.wall([[-130, -200], [130, -200], [130, 200], [-130, 200], [-130, -200]]),
                    // Two loose beams, each across a gap between two ledges
                    K.wall([[-130, -90], [-62, -90]]),
                    K.wall([[62, -90], [130, -90]]),
                    K.block(0, -105, 160, 14, 'wood'),
                    K.wall([[-130, 30], [-62, 30]]),
                    K.wall([[62, 30], [130, 30]]),
                    K.block(0, 15, 160, 14, 'wood'),
                    hero
                ],
                hero,
                goal: { x: -122, y: 120, w: 244, h: 72 }
            };
        }
    },
    {
        id: 'round-and-round',
        title: 'Round and Round',
        difficulty: 3,
        hint: 'What the black hole eats pours back out of the white one, so it never goes hungry. Draw a lid across the silo: starved, the hole fades away and lets go of the ball.',
        pieces: 2,
        par: 1,
        pickups: [[40, 105]],
        tools: ['wall'],
        feed: { starve: true },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-60, 98);
            return {
                bodies: [
                    // The silo: closed all round, the white hole at the top and the black one at the bottom
                    K.wall([[-120, 70], [-120, -235], [0, -235], [0, 70], [-120, 70]]),
                    // The water starts above these two nubs
                    K.wall([[-112, -130], [-96, -130]], 10),
                    K.wall([[-24, -130], [-8, -130]], 10),
                    ...K.pool(-112, -185, -8, -138, 'water'),
                    // The road under the silo, down to the cup
                    K.wall([[-180, 60], [-180, 104], [130, 150]]),
                    K.cup([[130, 150], [130, 228], [220, 228], [220, 110]]),
                    hero
                ],
                hero,
                wells: [
                    { x: -60, y: 28, strength: 0.3, feeds: true, evaporates: true },
                    { x: -60, y: -200, mode: 'push', strength: 0.4 }
                ],
                goal: { x: 138, y: 165, w: 74, h: 56 }
            };
        }
    },
    {
        id: 'slow-burn',
        title: 'Slow Burn',
        difficulty: 4,
        hint: 'The fuse is lit, and the glass bridge will be gone before the ball gets there. Time runs slow around your hole, slowest at its core: put it on the TNT.',
        pieces: 2,
        par: 1,
        pickups: [[-45, -75]],
        tools: ['blackhole'],
        // A faint hole that eats nothing: what it does here is slow the fuse
        toolSettings: { wellStrength: 0.2, wellSwallow: false, wellSpin: 0, wellTraits: { slowsTime: true } },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-225, -115);
            return {
                bodies: [
                    K.wall([[-250, -150], [-250, -98], [-110, -58]]),
                    // The pit under the glass bridge: spikes, and TNT built into its floor
                    K.wall([[-110, -58], [-110, 80], [24, 80], [24, -21]]),
                    K.plank([[-110, -58], [24, -21]], 'glass'),
                    K.spikes([[-54, 68], [12, 68]]),
                    K.block(-80, 54, 36, 36, 'tnt', true),
                    // Lava on the TNT lights the fuse on Go
                    ...K.pool(-94, 22, -66, 35, 'lava'),
                    K.cup([[24, -21], [24, 60], [150, 60], [150, -100]]),
                    hero
                ],
                hero,
                goal: { x: 32, y: -10, w: 110, h: 62 }
            };
        }
    },
    {
        id: 'night-ferry',
        title: 'Night Ferry',
        difficulty: 5,
        hint: 'The hole carries the ball along its rail. It passes through walls, the ball does not: draw one across the rail above the cup. And plug the pipe: a single drop of water is a meal.',
        pieces: 3,
        par: 2,
        pickups: [[-150, -20]],
        tools: ['wall'],
        feed: { atMost: 0 },
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -3);
            return {
                bodies: [
                    K.wall([[-330, -70], [-330, 20], [-255, 20]]),
                    // The tank, and the pipe that drips across the rail
                    K.wall([[-130, -240], [-130, -190], [-66, -190], [-66, -140]]),
                    K.wall([[40, -240], [40, -190], [-22, -190], [-22, -140]]),
                    ...K.pool(-122, -235, 32, -198, 'water'),
                    K.wall([[-340, 228], [340, 228]]),
                    K.spikes([[-330, 216], [52, 216]]),
                    K.spikes([[184, 216], [330, 216]]),
                    K.cup([[60, 60], [60, 228], [176, 228], [176, 60]]),
                    hero
                ],
                hero,
                wells: [{ x: -270, y: -20, strength: 0.4, spin: 0, railX: 500, railY: 0, railSpeed: 2.5 }],
                goal: { x: 67, y: 140, w: 102, h: 80 }
            };
        }
    }
];

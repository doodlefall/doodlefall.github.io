// Off-Road: car levels on terrain the level lays down (the same land every time): hills, dunes, an ice lake,
// a suspension bridge and a mountain with a tunnel through it. Push the ball to the cup at the far end.
import { carDefaults } from '../../tools/car.js';
import { kit } from '../kit.js';

// Every Off-Road level: land from the start area to the cup, which sits just past the land's far end
const LAND = [-420, 260];
const CAR_ZONE = { x: -415, y: 20, w: 170, h: 125 };
const CUP = [[268, 150], [268, 214], [380, 214], [380, 90]];
const GOAL = { x: 275, y: 150, w: 98, h: 57 };

function offRoad(K, kind, ballX, opts) {
    const land = K.terrain(kind, LAND[0], LAND[1], 150, 150, { clear: [[-420, -240], [ballX - 30, ballX + 30]], ...opts });
    const hero = K.hero(ballX, land.groundY(ballX) - 17);
    return {
        bodies: [...land.bodies, K.cup(CUP), hero],
        constraints: land.constraints,
        hero,
        goal: GOAL,
        carZone: CAR_ZONE
    };
}

export const OFF_ROAD = [
    {
        id: 'over-the-hills',
        title: 'Over the Hills',
        difficulty: 1,
        hint: 'Drop the buggy in the START area and push the ball over the hills to the cup at the far end.',
        pieces: 2,
        par: 1,
        pickups: [[100, 40]],
        tools: ['car'],
        toolSettings: { car: carDefaults('buggy') },
        build(P) {
            return offRoad(kit(P), 'hills', -170, { height: 110, seed: 7 });
        }
    },
    {
        id: 'dune-buggy',
        title: 'Dune Buggy',
        difficulty: 2,
        hint: 'Loose sand and steep lee faces. Keep the ball in front of the buggy.',
        pieces: 2,
        par: 1,
        pickups: [[0, 20]],
        tools: ['car'],
        toolSettings: { car: carDefaults('buggy') },
        build(P) {
            return offRoad(kit(P), 'dunes', -170, { height: 100, seed: 5, loose: true });
        }
    },
    {
        id: 'black-ice',
        title: 'Black Ice',
        difficulty: 3,
        hint: 'A frozen lake. The rover\'s grippy tyres hold on the banks; on the ice, everything slides.',
        pieces: 2,
        par: 1,
        pickups: [[-40, 60]],
        tools: ['car'],
        toolSettings: { car: { ...carDefaults('rover'), tyre: 'grippy' } },
        build(P) {
            return offRoad(kit(P), 'icelake', -190, { height: 110, seed: 3 });
        }
    },
    {
        id: 'bridge-out',
        title: 'Bridge Out',
        difficulty: 3,
        hint: 'The suspension bridge sags under weight, and its hangers snap if pulled too far. The racer is light.',
        pieces: 2,
        par: 1,
        pickups: [[-80, 60]],
        tools: ['car'],
        toolSettings: { car: carDefaults('racer') },
        build(P) {
            return offRoad(kit(P), 'bridge', -200, { height: 160, seed: 4 });
        }
    },
    {
        id: 'tunnel-vision',
        title: 'Tunnel Vision',
        difficulty: 4,
        hint: 'The peaks are far too steep to climb. The way through is lower down.',
        pieces: 2,
        par: 1,
        pickups: [[-60, 110]],
        tools: ['car'],
        toolSettings: { car: carDefaults('buggy') },
        build(P) {
            return offRoad(kit(P), 'mountains', -190, { height: 230, roughness: 0.6, seed: 1, tunnel: true });
        }
    }
];

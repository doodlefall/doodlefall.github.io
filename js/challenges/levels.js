// The challenge levels and the golden hero ball.
import { Bodies, Body, Constraint, REALISTIC_DENSITY } from '../core/engine.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';

// Offsets are in a ~700 x 480 box around the open middle of the screen (between the toolbars)
// Where a level's 700 x 480 box sits in the world frame: clear of the tool rail on the left, the
// toolbar on top and the inspector on the right. The same on every screen.
export function challengePlayArea() {
    const left = 80;
    const right = WORLD.w - 280;
    const top = 90;
    return { X: (left + right) / 2, Y: (top + WORLD.h) / 2, k: 1 };
}

const HERO_AIR_FRICTION = 0.004;

export function makeHero(x, y) {
    const hero = Bodies.circle(x, y, 15, {
        restitution: 0.25,
        friction: 0.25,
        frictionAir: state.gravityEnabled ? HERO_AIR_FRICTION : 0.14,
        density: REALISTIC_DENSITY,
        customMeta: { color: '#facc15', isHero: true, acidProof: true, airFriction: HERO_AIR_FRICTION }
    });
    // Roll like a real ball: the normal air drag and Matter's 4x spin inertia make balls crawl down slopes
    Body.setInertia(hero, (hero.mass * 15 * 15) / 2);
    hero.sleepThreshold = Infinity; // a slow start on a gentle slope must not put it to sleep
    recordPoseSnapshot(hero);
    return hero;
}

const LEVEL_COLOR = '#818cf8';
const CUP_COLOR = '#a78bfa';
const HAZARD_COLOR = '#ef4444';
const WOOD_COLOR = '#b45309';
export const SPIKE_THICKNESS = 12;

// Red spikes along a line of world points: they pop the ball
export function makeSpikes(points) {
    const body = createStrokeRigidBody(points, SPIKE_THICKNESS, HAZARD_COLOR, true);
    if (body) body.customMeta.hazard = true;
    return body;
}

// A wooden crate centred on (x, y): loose, and acid eats it (fragile times faster)
export function makeCrate(x, y, w, h, fragile = 1) {
    const body = createPrimitiveShape('rectangle', x, y, w, h, WOOD_COLOR, false);
    if (!body) return null;
    body.customMeta.isGate = true;
    if (fragile !== 1) body.customMeta.fragile = fragile;
    return body;
}

// Shorthands for building a level in play-area offsets: points are [x, y] pairs
function kit(P) {
    const at = ([x, y]) => P(x, y);
    return {
        wall: (pts, thickness = 16) => createStrokeRigidBody(pts.map(at), thickness, LEVEL_COLOR, true),
        cup: pts => createStrokeRigidBody(pts.map(at), 14, CUP_COLOR, true),
        spikes: pts => makeSpikes(pts.map(at)),
        crate(x, y, w, h, fragile = 1) {
            const c = P(x, y);
            return makeCrate(c.x, c.y, w, h, fragile);
        },
        hero(x, y) {
            const c = P(x, y);
            return makeHero(c.x, c.y);
        },
        // Pin a body's centre to a fixed point so it can only rotate (seesaws, flaps)
        pin(body) {
            const c = { x: body.position.x, y: body.position.y };
            return Constraint.create({
                bodyA: body,
                pointA: { x: 0, y: 0 },
                pointB: c,
                length: 0,
                stiffness: 1,
                customMeta: { jointType: 'pin', color: '#f43f5e' }
            });
        }
    };
}

// Each level: id (stable, keys the saved progress), title, difficulty (1-5), hint, pieces (the most the
// player may use), par (use no more for a star), pickups (star pickups, [x, y] play-area offsets), tools
// (only these are allowed, if set), and build(P), which returns the level's bodies, hero, goal, wells
// and portals.
export const CHALLENGES = [
    {
        id: 'bridge-the-gap',
        title: 'Bridge the Gap',
        difficulty: 1,
        hint: 'Roll the golden ball into the cup.',
        pieces: 3,
        par: 2,
        pickups: [[-20, 58]],
        build(P) {
            const leftLedge = createStrokeRigidBody([P(-330, -80), P(-120, -10)], 16, LEVEL_COLOR, true);
            const rightSide = createStrokeRigidBody([P(110, 80), P(205, 104), P(205, 144), P(275, 144), P(275, 84)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-300, -98).x, P(-300, -98).y);
            return { bodies: [leftLedge, rightSide, hero], hero, goal: { x: 209, y: 98, w: 62, h: 42 } };
        }
    },
    {
        id: 'over-the-wall',
        title: 'Over the Wall',
        difficulty: 1,
        hint: 'The wall is too tall to climb. Find another way in.',
        pieces: 3,
        par: 2,
        pickups: [[100, -70]],
        build(P) {
            const slope = createStrokeRigidBody([P(-330, 80), P(-62, 110)], 16, LEVEL_COLOR, true);
            const wall = createStrokeRigidBody([P(-50, -110), P(-50, 132)], 18, LEVEL_COLOR, true);
            const cup = createStrokeRigidBody([P(60, 60), P(60, 120), P(150, 120), P(150, 60)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-300, 58).x, P(-300, 58).y);
            return { bodies: [slope, wall, cup, hero], hero, goal: { x: 66, y: 66, w: 78, h: 48 } };
        }
    },
    {
        id: 'the-vault',
        title: 'The Vault',
        difficulty: 2,
        hint: 'The cup is sealed shut. Think with portals.',
        pieces: 2,
        par: 1,
        pickups: [[-95, 10]],
        build(P) {
            const slope = createStrokeRigidBody([P(-330, -120), P(-130, -60)], 16, LEVEL_COLOR, true);
            const vault = createStrokeRigidBody([P(80, 20), P(80, 140), P(260, 140), P(260, 20), P(80, 20)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-305, -143).x, P(-305, -143).y);
            return { bodies: [slope, vault, hero], hero, goal: { x: 90, y: 86, w: 160, h: 48 } };
        }
    },
    {
        id: 'push-off',
        title: 'Push Off',
        difficulty: 2,
        hint: 'The ball will not move on its own. Give it a path and a push.',
        pieces: 3,
        par: 2,
        pickups: [[-10, -45]],
        build(P) {
            const shelf = createStrokeRigidBody([P(-330, 0), P(-170, 0)], 16, LEVEL_COLOR, true);
            const rightSide = createStrokeRigidBody([P(150, 0), P(230, 0), P(230, 50), P(300, 50), P(300, -10)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-290, -23).x, P(-290, -23).y);
            return { bodies: [shelf, rightSide, hero], hero, goal: { x: 234, y: 4, w: 62, h: 42 } };
        }
    },
    {
        id: 'melt-the-gate',
        title: 'Melt the Gate',
        difficulty: 2,
        hint: 'A wooden gate blocks the funnel. The golden ball is acid-proof.',
        pieces: 3,
        par: 2,
        pickups: [[42, 55]],
        build(P) {
            const leftWall = createStrokeRigidBody([P(-200, -120), P(-35, 10)], 16, LEVEL_COLOR, true);
            const rightWall = createStrokeRigidBody([P(200, -120), P(35, 10)], 16, LEVEL_COLOR, true);
            const gatePos = P(0, -14);
            const gate = createPrimitiveShape('rectangle', gatePos.x, gatePos.y, 120, 18, '#b45309', false);
            gate.customMeta.isGate = true;
            const cup = createStrokeRigidBody([P(-60, 90), P(-60, 150), P(60, 150), P(60, 90)], 14, CUP_COLOR, true);
            const hero = makeHero(P(0, -48).x, P(0, -48).y);
            return { bodies: [leftWall, rightWall, gate, cup, hero], hero, goal: { x: -52, y: 98, w: 104, h: 46 } };
        }
    },
    {
        id: 'spike-alley',
        title: 'Spike Alley',
        difficulty: 2,
        hint: 'Red spikes pop the ball. Keep it off them.',
        pieces: 2,
        par: 1,
        pickups: [[0, -60]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -146);
            return {
                bodies: [
                    K.wall([[-330, -130], [-150, -50]]),
                    K.spikes([[-140, 110], [150, 110]]),
                    K.cup([[150, 20], [220, 34], [220, 84], [290, 84], [290, 24]]),
                    hero
                ],
                hero,
                goal: { x: 224, y: 38, w: 62, h: 42 }
            };
        }
    },
    {
        id: 'bank-shot',
        title: 'Bank Shot',
        difficulty: 2,
        hint: 'The ball drops straight down. Catch it and send it right.',
        pieces: 2,
        par: 1,
        pickups: [[-60, -40]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-310, -212);
            return {
                bodies: [
                    K.wall([[-330, -190], [-240, -160]]),
                    K.spikes([[-330, 190], [120, 190]]),
                    K.cup([[130, 90], [150, 150], [270, 150], [270, 80]]),
                    hero
                ],
                hero,
                goal: { x: 154, y: 100, w: 110, h: 46 }
            };
        }
    },
    {
        id: 'up-is-down',
        title: 'Up Is Down',
        difficulty: 2,
        hint: 'The cup sits high up. What goes in a portal comes out the other one.',
        pieces: 2,
        par: 1,
        pickups: [[-150, 80]],
        tools: ['portal'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -82);
            return {
                bodies: [
                    K.wall([[-330, -60], [-200, -30]]),
                    K.spikes([[-330, 200], [330, 200]]),
                    K.cup([[150, -200], [150, -120], [270, -120], [270, -200]]),
                    hero
                ],
                hero,
                goal: { x: 156, y: -176, w: 108, h: 50 }
            };
        }
    },
    {
        id: 'gravity-assist',
        title: 'Gravity Assist',
        difficulty: 2,
        hint: 'The jump falls short. Pull the ball into the nook. (It is too dense to be swallowed.)',
        pieces: 2,
        par: 1,
        pickups: [[20, -120]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-310, -222);
            return {
                bodies: [
                    K.wall([[-330, -200], [-180, -80], [-140, -90]]),
                    K.spikes([[-330, 200], [330, 200]]),
                    K.cup([[120, 140], [280, 140], [280, -20]]),
                    hero
                ],
                hero,
                goal: { x: 130, y: 80, w: 140, h: 54 }
            };
        }
    },
    {
        id: 'rock-out',
        title: 'Rock Out',
        difficulty: 3,
        hint: 'The ball is stuck in a dip. Shove it over the hill, but not too hard: try the Strength slider.',
        pieces: 2,
        par: 1,
        pickups: [[-80, -50]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-220, 4);
            return {
                bodies: [
                    K.wall([[-330, -70], [-220, 30], [-130, -10]]),
                    K.wall([[-130, -10], [170, 70]]),
                    K.cup([[170, 70], [170, 120], [260, 120], [260, 50]]),
                    hero
                ],
                hero,
                goal: { x: 174, y: 74, w: 82, h: 42 }
            };
        }
    },
    {
        id: 'under-the-spike',
        title: 'Under the Spike',
        difficulty: 3,
        hint: 'A spiked pillar hangs in the way. One straight ramp will not do.',
        pieces: 3,
        par: 2,
        pickups: [[-60, 105]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -192);
            return {
                bodies: [
                    K.wall([[-330, -170], [-230, -140]]),
                    K.spikes([[-60, -230], [-60, 60]]),
                    K.spikes([[-330, 210], [330, 210]]),
                    K.cup([[130, 150], [150, 190], [280, 190], [280, 120]]),
                    hero
                ],
                hero,
                goal: { x: 154, y: 144, w: 120, h: 42 }
            };
        }
    },
    {
        id: 'detour',
        title: 'Detour',
        difficulty: 3,
        hint: 'A black hole lurks below. Give the ball a road past it.',
        pieces: 2,
        par: 1,
        pickups: [[-20, 30]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -170);
            return {
                bodies: [
                    K.wall([[-330, -150], [-170, -90]]),
                    K.cup([[150, 60], [150, 130], [270, 130], [270, 60]]),
                    hero
                ],
                wells: [{ x: -20, y: 170, mode: 'pull', strength: 1 }],
                hero,
                goal: { x: 156, y: 80, w: 108, h: 46 }
            };
        }
    },
    {
        id: 'corrosion',
        title: 'Corrosion',
        difficulty: 3,
        hint: 'The ball sits on a stack of crates. Get it down to the bottom of the shaft.',
        pieces: 2,
        par: 1,
        pickups: [[0, 110]],
        tools: ['fluid'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, 47);
            return {
                bodies: [
                    K.cup([[-38, -200], [-38, 140], [38, 140], [38, -200]]),
                    K.crate(0, 115, 56, 34, 2),
                    K.crate(0, 80, 56, 34, 2),
                    hero
                ],
                hero,
                goal: { x: -30, y: 90, w: 60, h: 42 }
            };
        }
    },
    {
        id: 'portal-relay',
        title: 'Portal Relay',
        difficulty: 3,
        hint: 'The level\'s own portals send the ball onto the spikes. Change where it lands.',
        pieces: 2,
        par: 1,
        pickups: [[130, -60]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -172);
            return {
                bodies: [
                    K.wall([[-330, -150], [-230, -120]]),
                    K.spikes([[90, 200], [330, 200]]),
                    K.spikes([[-330, 200], [-90, 200]]),
                    K.cup([[-60, 100], [-60, 160], [60, 160], [60, 100]]),
                    hero
                ],
                portals: [{ a: [-170, 60], b: [200, -150], r: 34 }],
                hero,
                goal: { x: -54, y: 110, w: 108, h: 44 }
            };
        }
    },
    {
        id: 'demolition',
        title: 'Demolition',
        difficulty: 4,
        hint: 'One blast to throw the ball over the wall. Blast it from the side, not from below.',
        pieces: 2,
        par: 1,
        pickups: [[-60, -120]],
        tools: ['bomb'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-260, -64);
            return {
                bodies: [
                    K.wall([[-330, -60], [-260, -40], [-200, -60]]),
                    K.wall([[-40, 60], [-40, 200]], 18),
                    K.spikes([[-330, 200], [-60, 200]]),
                    K.cup([[40, 90], [40, 140], [260, 140], [260, -230]]),
                    hero
                ],
                hero,
                goal: { x: 46, y: 94, w: 208, h: 42 }
            };
        }
    },
    {
        id: 'trapdoor',
        title: 'Trapdoor',
        difficulty: 4,
        hint: 'Open the trapdoor without dropping the ball on the spikes, and get it into the sealed vault.',
        pieces: 3,
        par: 2,
        pickups: [[0, 10]],
        tools: ['fluid', 'portal'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(0, -119);
            return {
                bodies: [
                    K.wall([[-200, -80], [-60, -80]]),
                    K.wall([[60, -80], [140, -80]]),
                    K.crate(0, -96, 140, 16),
                    K.spikes([[-200, 200], [130, 200]]),
                    K.cup([[150, 40], [150, 160], [310, 160], [310, 40], [150, 40]]),
                    hero
                ],
                hero,
                goal: { x: 160, y: 100, w: 140, h: 54 }
            };
        }
    },
    {
        id: 'repulsor',
        title: 'Repulsor',
        difficulty: 4,
        hint: 'A white hole guards the cup and pushes the ball away. Out-pull it.',
        pieces: 2,
        par: 1,
        pickups: [[190, -70]],
        tools: ['blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -172);
            return {
                bodies: [
                    K.wall([[-330, -150], [-150, -60], [110, -10]]),
                    K.cup([[130, 0], [130, 90], [270, 90], [270, -20]]),
                    K.spikes([[-330, 210], [330, 210]]),
                    hero
                ],
                wells: [{ x: 200, y: 70, mode: 'push', strength: 1 }],
                hero,
                goal: { x: 136, y: 30, w: 128, h: 54 }
            };
        }
    },
    {
        id: 'the-long-way',
        title: 'The Long Way',
        difficulty: 4,
        hint: 'A spiked column splits the room. No straight line gets the ball past it.',
        pieces: 3,
        par: 2,
        pickups: [[0, 150]],
        tools: ['wall'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-310, -238);
            return {
                bodies: [
                    K.wall([[-330, -220], [-250, -150]]),
                    K.spikes([[0, -230], [0, 100]]),
                    K.spikes([[-330, 210], [330, 210]]),
                    K.cup([[130, 190], [300, 190], [300, 110]]),
                    hero
                ],
                hero,
                goal: { x: 140, y: 142, w: 150, h: 42 }
            };
        }
    },
    {
        id: 'vault-heist',
        title: 'Vault Heist',
        difficulty: 4,
        hint: 'A black hole waits below and the vault roof is spiked. Find a way inside.',
        pieces: 3,
        par: 2,
        pickups: [[-40, 40]],
        tools: ['wall', 'portal'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-305, -190);
            return {
                bodies: [
                    K.wall([[-330, -170], [-170, -110]]),
                    K.cup([[150, 50], [150, 160], [300, 160], [300, 50]]),
                    K.spikes([[150, 40], [300, 40]]),
                    hero
                ],
                wells: [{ x: -20, y: 170, mode: 'pull', strength: 1.2 }],
                hero,
                goal: { x: 158, y: 100, w: 134, h: 54 }
            };
        }
    },
    {
        id: 'grand-finale',
        title: 'Grand Finale',
        difficulty: 5,
        hint: 'Trapdoor, spikes, and a white hole guarding the cup.',
        pieces: 4,
        par: 3,
        pickups: [[-100, 20], [220, 0]],
        tools: ['fluid', 'portal', 'blackhole'],
        build(P) {
            const K = kit(P);
            const hero = K.hero(-100, -155);
            return {
                bodies: [
                    K.wall([[-250, -120], [-160, -120]]),
                    K.wall([[-40, -120], [50, -120]]),
                    K.wall([[-176, -146], [-176, -122]], 10),
                    K.wall([[-24, -146], [-24, -122]], 10),
                    K.crate(-100, -134, 140, 12, 4),
                    K.wall([[-150, -146], [-150, -200]]),
                    K.wall([[-50, -146], [-50, -200]]),
                    K.spikes([[-330, 200], [330, 200]]),
                    K.cup([[150, 60], [150, 140], [290, 140], [290, 60]]),
                    hero
                ],
                wells: [{ x: 220, y: 120, mode: 'push', strength: 1 }],
                hero,
                goal: { x: 156, y: 84, w: 128, h: 50 }
            };
        }
    }
];

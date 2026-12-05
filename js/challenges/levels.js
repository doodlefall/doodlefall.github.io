// The challenge levels and the golden hero ball.
import { Bodies, Body, REALISTIC_DENSITY } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';

// Offsets are in a ~700 x 480 box around the open middle of the screen (between the toolbars)
export function challengePlayArea() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const left = 80;
    const right = w > 900 ? w - 310 : w - 20;
    const top = 90;
    const k = Math.max(0.55, Math.min(1, (right - left) / 720, (h - top - 20) / 500));
    return { X: (left + right) / 2, Y: (top + h) / 2, k };
}

const HERO_AIR_FRICTION = 0.004;

function makeHero(x, y) {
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

export const CHALLENGES = [
    {
        title: 'Bridge the Gap',
        hint: 'Roll the golden ball into the cup.',
        pieces: 2,
        build(P) {
            const leftLedge = createStrokeRigidBody([P(-330, -80), P(-120, -10)], 16, LEVEL_COLOR, true);
            const rightSide = createStrokeRigidBody([P(110, 80), P(205, 104), P(205, 144), P(275, 144), P(275, 84)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-300, -98).x, P(-300, -98).y);
            return { bodies: [leftLedge, rightSide, hero], hero, goal: { x: 209, y: 98, w: 62, h: 42 } };
        }
    },
    {
        title: 'Over the Wall',
        hint: 'The wall is too tall to climb. Find another way in.',
        pieces: 2,
        build(P) {
            const slope = createStrokeRigidBody([P(-330, 80), P(-62, 110)], 16, LEVEL_COLOR, true);
            const wall = createStrokeRigidBody([P(-50, -110), P(-50, 132)], 18, LEVEL_COLOR, true);
            const cup = createStrokeRigidBody([P(60, 60), P(60, 120), P(150, 120), P(150, 60)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-300, 58).x, P(-300, 58).y);
            return { bodies: [slope, wall, cup, hero], hero, goal: { x: 66, y: 66, w: 78, h: 48 } };
        }
    },
    {
        title: 'The Vault',
        hint: 'The cup is sealed shut. One piece. Think with portals.',
        pieces: 1,
        build(P) {
            const slope = createStrokeRigidBody([P(-330, -120), P(-130, -60)], 16, LEVEL_COLOR, true);
            const vault = createStrokeRigidBody([P(80, 20), P(80, 140), P(260, 140), P(260, 20), P(80, 20)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-305, -143).x, P(-305, -143).y);
            return { bodies: [slope, vault, hero], hero, goal: { x: 90, y: 86, w: 160, h: 48 } };
        }
    },
    {
        title: 'Push Off',
        hint: 'The ball will not move on its own. Give it a path and a push.',
        pieces: 2,
        build(P) {
            const shelf = createStrokeRigidBody([P(-330, 0), P(-170, 0)], 16, LEVEL_COLOR, true);
            const rightSide = createStrokeRigidBody([P(150, 0), P(230, 0), P(230, 50), P(300, 50), P(300, -10)], 14, CUP_COLOR, true);
            const hero = makeHero(P(-290, -23).x, P(-290, -23).y);
            return { bodies: [shelf, rightSide, hero], hero, goal: { x: 234, y: 4, w: 62, h: 42 } };
        }
    },
    {
        title: 'Melt the Gate',
        hint: 'A wooden gate blocks the funnel. The golden ball is acid-proof.',
        pieces: 2,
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
    }
];

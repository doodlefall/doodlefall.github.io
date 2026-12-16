// The preset scenes in the gallery menu.
import { Bodies, Body, Constraint, REALISTIC_DENSITY, worldAdd } from '../core/engine.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';
import { createSoftBodyJelly } from '../physics/jelly.js';
import { linkCollisionGroups } from '../physics/queries.js';
import { clearCanvas } from './editing.js';
import { startBenchmark, stopBenchmark } from './benchmarks.js';
import { buildMaterialPreset } from './material-presets.js';
import { autoSaveScene } from './serialize.js';
import { setGravityState } from './simulation.js';
import { buildStressPreset } from './stress-presets.js';
import { showToast } from '../ui/toast.js';

// The presets, as the sandbox's pause menu lists them: [name, title] in groups. heavy: left out of the fingerprinted
// scenes (dev/simcheck.js, dev/holelab.js), for being slow to step; a benchmark:<name> preset runs a benchmark.
export const PRESET_GROUPS = [
    {
        title: 'Sandbox',
        presets: [
            ['starter', 'Fun Starter Bowl'],
            ['car', 'Motorized Car & Ramp'],
            ['cradle', "Musical Newton's Cradle"],
            ['catapult', 'Trebuchet Catapult']
        ]
    },
    {
        title: 'Materials',
        presets: [
            ['bonfire', 'Bonfire Tower'],
            ['demolition', 'Demolition Row'],
            ['demolitionYard', 'Demolition Yard'],
            ['tntCannon', 'TNT Cannon'],
            ['buffet', 'Black Hole Buffet'],
            ['fireAndIce', 'Fire & Ice'],
            ['balloonRide', 'Balloon Ride'],
            ['acidLab', 'Acid Lab'],
            ['embers', 'Embers & Ash'],
            ['roadTrip', 'Road Trip']
        ]
    },
    {
        // (heavy: big, and many drops of lava; out of the fingerprinted scenes)
        title: 'Big blocks in lava',
        heavy: true,
        presets: [
            ['bigWood', 'Big Wood'],
            ['bigPaper', 'Big Paper'],
            ['bigCoal', 'Big Coal'],
            ['bigRubber', 'Big Rubber'],
            ['bigCharcoal', 'Big Charcoal'],
            ['bigMetal', 'Big Metal'],
            ['bigStone', 'Big Stone'],
            ['bigGlass', 'Big Glass'],
            ['bigIce', 'Big Ice'],
            ['bigTNT', 'Big TNT'],
            ['bigBalloon', 'Big Balloon']
        ]
    },
    {
        title: 'Big blocks in acid',
        heavy: true,
        presets: [
            ['acidWood', 'Big Wood'],
            ['acidPaper', 'Big Paper'],
            ['acidCoal', 'Big Coal'],
            ['acidCharcoal', 'Big Charcoal'],
            ['acidRubber', 'Big Rubber'],
            ['acidMetal', 'Big Metal'],
            ['acidStone', 'Big Stone'],
            ['acidGlass', 'Big Glass'],
            ['acidIce', 'Big Ice'],
            ['acidTNT', 'Big TNT'],
            ['acidBalloon', 'Big Balloon']
        ]
    },
    {
        title: 'Black holes',
        presets: [
            ['shredder', 'Hole Shredder'],
            ['holeZoo', 'Black Hole Zoo']
        ]
    },
    {
        title: 'Stress tests',
        heavy: true,
        presets: [
            ['avalanche', 'Shape Avalanche'],
            ['pyramid', 'Brick Pyramid'],
            ['flood', 'Liquid Flood'],
            ['liquidMix', 'Water, Lava & Sand'],
            ['ropes', 'Rope Curtain'],
            ['jellies', 'Jelly Pile'],
            ['inferno', 'Inferno']
        ]
    },
    {
        title: 'Benchmarks: 10 seconds each',
        heavy: true,
        presets: [
            ['benchmark:shapes', 'Shapes'],
            ['benchmark:liquids', 'Liquids'],
            ['benchmark:ropes', 'Ropes'],
            ['benchmark:fire', 'Fire'],
            ['benchmark:all', 'All four (40 s)']
        ]
    }
];

export function loadPresetContraption(presetName) {
    stopBenchmark();
    if (presetName.startsWith('benchmark:')) {
        startBenchmark(presetName.slice('benchmark:'.length));
        return;
    }
    clearCanvas(true);
    setGravityState(false);
    const w = WORLD.w;
    const h = WORLD.h;
    const cx = w / 2;
    const cy = h / 2;

    const materials = buildMaterialPreset(presetName) || buildStressPreset(presetName);
    if (materials) {
        worldAdd(materials.list);
        showToast(materials.toast);
    } else if (presetName === 'car') {
        // Ramp & Landing
        const ramp = createStrokeRigidBody([
            { x: cx - 320, y: cy + 80 },
            { x: cx + 40, y: cy + 175 },
            { x: cx + 340, y: cy + 175 }
        ], 16, '#6366f1', true);

        // Car Chassis & Motorized Wheels
        const carX = cx - 220;
        const carY = cy + 15;
        const chassis = createPrimitiveShape('rectangle', carX, carY, 130, 26, '#38bdf8', false);
        const wheelBack = createPrimitiveShape('circle', carX - 42, carY + 18, 36, 36, '#f43f5e', false);
        const wheelFront = createPrimitiveShape('circle', carX + 42, carY + 18, 36, 36, '#f43f5e', false);

        linkCollisionGroups(chassis, wheelBack);
        linkCollisionGroups(chassis, wheelFront);
        linkCollisionGroups(wheelBack, wheelFront);

        const pinBack = Constraint.create({
            bodyA: chassis,
            pointA: { x: -42, y: 18 },
            bodyB: wheelBack,
            pointB: { x: 0, y: 0 },
            length: 0,
            stiffness: 0.95,
            customMeta: { jointType: 'pin', motorEnabled: true, motorSpeed: 4.5, color: '#10b981' }
        });
        const pinFront = Constraint.create({
            bodyA: chassis,
            pointA: { x: 42, y: 18 },
            bodyB: wheelFront,
            pointB: { x: 0, y: 0 },
            length: 0,
            stiffness: 0.95,
            customMeta: { jointType: 'pin', motorEnabled: true, motorSpeed: 4.5, color: '#10b981' }
        });

        // Stack of bouncy blocks at the end of the track
        const blocks = [
            createPrimitiveShape('square', cx + 260, cy + 145, 34, 34, '#fbbf24', false),
            createPrimitiveShape('square', cx + 260, cy + 108, 34, 34, '#a855f7', false),
            createPrimitiveShape('star-hull', cx + 260, cy + 70, 38, 38, '#10b981', false)
        ].filter(Boolean);

        worldAdd([ramp, chassis, wheelBack, wheelFront, pinBack, pinFront, ...blocks].filter(Boolean));
        showToast('Loaded Motorized Car & Ramp — Press Turn On Gravity!');
    } else if (presetName === 'cradle') {
        // Top crossbar
        const bar = createStrokeRigidBody([
            { x: cx - 150, y: cy - 140 },
            { x: cx + 150, y: cy - 140 }
        ], 14, '#818cf8', true);

        const count = 5;
        const radius = 21;
        const spacing = radius * 2.02;
        const ropeLen = 175;
        const entities = [bar];

        for (let i = 0; i < count; i++) {
            const anchorX = cx + (i - (count - 1) / 2) * spacing;
            const anchorY = cy - 140;
            const isPulled = i === 0;
            const ballX = isPulled ? anchorX - ropeLen : anchorX;
            const ballY = isPulled ? anchorY : anchorY + ropeLen;

            const ball = Bodies.circle(ballX, ballY, radius, {
                restitution: 0.99,
                friction: 0,
                frictionAir: 0.001,
                slop: 0.01,
                density: REALISTIC_DENSITY * 1.4,
                customMeta: { color: `hsl(${190 + i * 28}, 90%, 62%)` }
            });
            recordPoseSnapshot(ball);

            const rod = Constraint.create({
                bodyA: bar,
                pointA: { x: anchorX - bar.position.x, y: 0 },
                bodyB: ball,
                pointB: { x: 0, y: 0 },
                length: ropeLen,
                stiffness: 0.99,
                damping: 0,
                customMeta: { jointType: 'rod', color: '#cbd5e1' }
            });
            entities.push(ball, rod);
        }
        worldAdd(entities);
        showToast("Loaded Musical Newton's Cradle — Press Turn On Gravity!");
    } else if (presetName === 'catapult') {
        const ground = createStrokeRigidBody([
            { x: cx - 340, y: cy + 160 },
            { x: cx + 340, y: cy + 160 }
        ], 14, '#6366f1', true);

        // A triangle with its tip right at the arm's pivot, standing on the ground
        const pivotAt = { x: cx - 80, y: cy + 88 };
        const fulcrumSize = 76;
        const tip = fulcrumSize * 0.58; // centre-to-corner, as the factory makes it
        const fulcrum = createPrimitiveShape('triangle', pivotAt.x, pivotAt.y + tip, fulcrumSize, fulcrumSize, '#a855f7', true);
        Body.rotate(fulcrum, -Math.PI / 6); // a made triangle points sideways: turn a corner straight up
        recordPoseSnapshot(fulcrum);
        const arm = createPrimitiveShape('rectangle', pivotAt.x, pivotAt.y, 260, 14, '#f59e0b', false);
        // The arm turns on the tip: it must not collide with the fulcrum, or it jams against it
        const axleGroup = state.nextCollisionGroup--;
        fulcrum.collisionFilter.group = axleGroup;
        arm.collisionFilter.group = axleGroup;
        const pivot = Constraint.create({
            bodyA: fulcrum,
            pointA: { x: 0, y: -tip },
            bodyB: arm,
            pointB: { x: 0, y: 0 },
            length: 0,
            stiffness: 0.98,
            customMeta: { jointType: 'pin', color: '#f43f5e' }
        });

        const projectile = createPrimitiveShape('star-hull', cx - 190, cy + 62, 36, 36, '#38bdf8', false);
        // A heavy weight dropped from high up flings the star over to the targets
        const counterweight = createPrimitiveShape('square', cx + 30, cy - 160, 56, 56, '#ec4899', false);
        Body.setDensity(counterweight, counterweight.density * 10);
        const target1 = createPrimitiveShape('rectangle', cx + 110, cy + 125, 28, 56, '#10b981', false);
        const target2 = createPrimitiveShape('circle', cx + 110, cy + 80, 34, 34, '#fde047', false);

        worldAdd([ground, fulcrum, arm, pivot, projectile, counterweight, target1, target2].filter(Boolean));
        showToast('Loaded Trebuchet Catapult — Press Turn On Gravity to Launch!');
    } else {
        // Default Fun Starter Bowl
        const bowlPts = [];
        const bowlR = Math.min(240, w * 0.34);
        for (let a = Math.PI * 0.14; a <= Math.PI * 0.86; a += 0.12) {
            bowlPts.push({
                x: cx + Math.cos(a) * bowlR,
                y: cy + 30 + Math.sin(a) * (bowlR * 0.65)
            });
        }
        const bowl = createStrokeRigidBody(bowlPts, 16, '#818cf8', true);
        const jelly = createSoftBodyJelly(cx, cy - 75, 16, '#ec4899');
        const star = createPrimitiveShape('star-hull', cx - 75, cy - 110, 42, 42, '#fbbf24', false);
        const tri = createPrimitiveShape('triangle', cx + 75, cy - 110, 40, 40, '#34d399', false);
        const ball = createPrimitiveShape('circle', cx - 35, cy - 150, 32, 32, '#38bdf8', false);

        worldAdd([bowl, ...jelly.bodies, ...jelly.constraints, star, tri, ball].filter(Boolean));
        showToast('Loaded Starter Bowl — Draw more shapes or Turn On Gravity!');
    }
    autoSaveScene();
}

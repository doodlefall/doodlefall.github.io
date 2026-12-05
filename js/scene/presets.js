// The preset scenes in the gallery menu.
import { loadChallenge } from '../challenges/challenge.js';
import { Bodies, Composite, Constraint, REALISTIC_DENSITY, world } from '../core/engine.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';
import { createSoftBodyJelly } from '../physics/jelly.js';
import { linkCollisionGroups } from '../physics/queries.js';
import { clearCanvas } from './editing.js';
import { autoSaveScene } from './serialize.js';
import { setGravityState } from './simulation.js';
import { showToast } from '../ui/toast.js';

export function loadPresetContraption(presetName) {
    if (presetName && presetName.startsWith('challenge-')) {
        loadChallenge(parseInt(presetName.slice(10), 10) - 1);
        return;
    }
    clearCanvas(true);
    setGravityState(false);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w / 2;
    const cy = h / 2;

    if (presetName === 'car') {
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
            createPrimitiveShape('star', cx + 260, cy + 70, 38, 38, '#10b981', false)
        ].filter(Boolean);

        Composite.add(world, [ramp, chassis, wheelBack, wheelFront, pinBack, pinFront, ...blocks].filter(Boolean));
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
        Composite.add(world, entities);
        showToast("Loaded Musical Newton's Cradle — Press Turn On Gravity!");
    } else if (presetName === 'catapult') {
        const ground = createStrokeRigidBody([
            { x: cx - 340, y: cy + 160 },
            { x: cx + 340, y: cy + 160 }
        ], 14, '#6366f1', true);

        const fulcrum = createPrimitiveShape('triangle', cx - 80, cy + 125, 64, 64, '#a855f7', true);
        const arm = createPrimitiveShape('rectangle', cx - 80, cy + 88, 260, 14, '#f59e0b', false);
        const pivot = Constraint.create({
            bodyA: fulcrum,
            pointA: { x: 0, y: -24 },
            bodyB: arm,
            pointB: { x: 0, y: 0 },
            length: 0,
            stiffness: 0.98,
            customMeta: { jointType: 'pin', color: '#f43f5e' }
        });

        const projectile = createPrimitiveShape('star', cx - 190, cy + 62, 36, 36, '#38bdf8', false);
        const counterweight = createPrimitiveShape('square', cx + 30, cy - 80, 56, 56, '#ec4899', false);
        const target1 = createPrimitiveShape('rectangle', cx + 240, cy + 125, 28, 56, '#10b981', false);
        const target2 = createPrimitiveShape('circle', cx + 240, cy + 80, 34, 34, '#fde047', false);

        Composite.add(world, [ground, fulcrum, arm, pivot, projectile, counterweight, target1, target2].filter(Boolean));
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
        const star = createPrimitiveShape('star', cx - 75, cy - 110, 42, 42, '#fbbf24', false);
        const tri = createPrimitiveShape('triangle', cx + 75, cy - 110, 40, 40, '#34d399', false);
        const ball = createPrimitiveShape('circle', cx - 35, cy - 150, 32, 32, '#38bdf8', false);

        Composite.add(world, [bowl, ...jelly.bodies, ...jelly.constraints, star, tri, ball].filter(Boolean));
        showToast('Loaded Starter Bowl — Draw more shapes or Turn On Gravity!');
    }
    autoSaveScene();
}

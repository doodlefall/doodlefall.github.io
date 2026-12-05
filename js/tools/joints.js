// Creating joints, motors and breakable links between two bodies.
import { Composite, Constraint, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { getUserBodyAtPoint, linkCollisionGroups, worldToLocal } from '../physics/queries.js';
import { getNextColor } from '../ui/colors.js';
import { showToast } from '../ui/toast.js';

export function finalizeJointCreation(start, endPt) {
    const jType = state.jointType;
    const color = getNextColor();
    const breakStress = state.breakableJoint ? 18 : null;

    // Pin / Axle Motor mode (single click or short drag on overlapping shapes or world anchor)
    if (jType === 'pin') {
        const allBodies = Composite.allBodies(world).filter(b => !(b.customMeta && b.customMeta.isArenaBound));
        const hits = [];
        for (let i = allBodies.length - 1; i >= 0; i--) {
            const b = allBodies[i];
            if (Matter.Bounds.contains(b.bounds, endPt) && Matter.Query.point([b], endPt).length > 0) {
                hits.push(b);
                if (hits.length === 2) break;
            }
        }

        if (hits.length === 2) {
            const [bodyA, bodyB] = hits;
            linkCollisionGroups(bodyA, bodyB);
            const c = Constraint.create({
                bodyA,
                pointA: worldToLocal(bodyA, endPt),
                bodyB,
                pointB: worldToLocal(bodyB, endPt),
                length: 0,
                stiffness: 0.95,
                damping: 0.05,
                customMeta: {
                    color,
                    jointType: 'pin',
                    motorEnabled: state.motorEnabled,
                    motorSpeed: state.motorSpeed,
                    breakStress
                }
            });
            Composite.add(world, c);
            state.actionHistory.push({ bodies: [], constraints: [c] });
            showToast(state.motorEnabled ? 'Motorized Axle Pin Attached!' : 'Pivot Pin Attached!');
        } else if (hits.length === 1) {
            const bodyA = hits[0];
            if (bodyA.isStatic) {
                showToast('Cannot pin a static wall to empty space');
                return;
            }
            const c = Constraint.create({
                bodyA,
                pointA: worldToLocal(bodyA, endPt),
                pointB: { x: endPt.x, y: endPt.y },
                length: 0,
                stiffness: 0.95,
                damping: 0.05,
                customMeta: {
                    color,
                    jointType: 'pin',
                    motorEnabled: state.motorEnabled,
                    motorSpeed: state.motorSpeed,
                    breakStress
                }
            });
            Composite.add(world, c);
            state.actionHistory.push({ bodies: [], constraints: [c] });
            showToast(state.motorEnabled ? 'Motorized World Anchor Created!' : 'Pinned to World Pivot!');
        } else {
            showToast('Click on an object (or two overlapping objects) to place a Pin!');
        }
        return;
    }

    // Rigid Rod or Elastic Spring between start & endPt
    const endBody = getUserBodyAtPoint(endPt, true);
    const bodyA = start.body;
    const bodyB = endBody;

    if (!bodyA && !bodyB) {
        showToast('Start or end a joint on an object!');
        return;
    }
    if (bodyA && bodyB && bodyA === bodyB) {
        showToast('Drag between two different objects or to a world anchor!');
        return;
    }

    const dist = Math.hypot(endPt.x - start.x, endPt.y - start.y);
    if (dist < 10) return;

    if (bodyA && bodyB) {
        linkCollisionGroups(bodyA, bodyB);
    }

    const cOpts = {
        length: dist,
        stiffness: jType === 'spring' ? 0.035 : 0.95,
        damping: jType === 'spring' ? 0.03 : 0.05,
        customMeta: {
            color,
            jointType: jType,
            breakStress
        }
    };

    if (bodyA) {
        cOpts.bodyA = bodyA;
        cOpts.pointA = start.localPt;
    } else {
        cOpts.pointA = { x: start.x, y: start.y };
    }

    if (bodyB) {
        cOpts.bodyB = bodyB;
        cOpts.pointB = worldToLocal(bodyB, endPt);
    } else {
        cOpts.pointB = { x: endPt.x, y: endPt.y };
    }

    const constraint = Constraint.create(cOpts);
    Composite.add(world, constraint);
    state.actionHistory.push({ bodies: [], constraints: [constraint] });
    showToast(jType === 'spring' ? 'Elastic Spring Attached!' : 'Rigid Rod Connected!');
}

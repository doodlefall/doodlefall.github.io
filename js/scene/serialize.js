// Saving and loading scenes as JSON, and autosave.
import { Bodies, Body, Composite, Constraint, REALISTIC_DENSITY, mouseConstraint, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { rebuildArenaBoundaries } from '../physics/arena.js';
import { recordPoseSnapshot } from '../physics/body-utils.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';
import { FLUID_TYPES } from '../physics/fluids.js';
import { normalizeJellyPerimeter } from '../physics/jelly.js';
import { clearCanvas } from './editing.js';
import { setGravityState } from './simulation.js';
import { newPortalId } from '../toys/portals.js';

export const AUTOSAVE_KEY = 'gravity_sketch_autosave_v1';

export function serializeScene() {
    const bodies = Composite.allBodies(world).filter(b => !(b.customMeta && b.customMeta.isArenaBound));
    const bodyIndexMap = new Map();
    bodies.forEach((b, idx) => bodyIndexMap.set(b.id, idx));

    const serializedBodies = bodies.map(b => {
        const meta = b.customMeta || {};
        return {
            x: Math.round(b.position.x * 10) / 10,
            y: Math.round(b.position.y * 10) / 10,
            angle: Math.round(b.angle * 1000) / 1000,
            isStatic: b.isStatic,
            restitution: b.restitution,
            friction: b.friction,
            group: b.collisionFilter.group,
            circleRadius: b.circleRadius || null,
            meta
        };
    });

    const constraints = Composite.allConstraints(world).filter(c => c !== mouseConstraint.constraint);
    const serializedConstraints = constraints.map(c => ({
        idxA: c.bodyA ? bodyIndexMap.get(c.bodyA.id) : null,
        pointA: c.pointA,
        idxB: c.bodyB ? bodyIndexMap.get(c.bodyB.id) : null,
        pointB: c.pointB,
        length: c.length,
        stiffness: c.stiffness,
        damping: c.damping,
        meta: c.customMeta || {}
    }));

    const serializedJellies = state.jellyGroups.map(jg => ({
        nodeIndices: jg.nodes.map(n => bodyIndexMap.get(n.id)).filter(idx => idx !== undefined),
        perimIndices: jg.perimeter.map(n => bodyIndexMap.get(n.id)).filter(idx => idx !== undefined),
        nodeRadius: jg.nodeRadius,
        color: jg.color
    }));

    const serializedThrusters = state.thrusters
        .map(t => ({
            bodyIdx: bodyIndexMap.get(t.body.id),
            localPos: t.localPos,
            localDir: t.localDir,
            power: t.power,
            autoFire: t.autoFire,
            color: t.color
        }))
        .filter(t => t.bodyIdx !== undefined);

    return {
        version: 3,
        floorEnabled: state.floorEnabled,
        bodies: serializedBodies,
        constraints: serializedConstraints,
        jellies: serializedJellies,
        thrusters: serializedThrusters,
        attractors: state.attractors.map(w => ({ x: w.x, y: w.y, mode: w.mode, strength: w.strength, swallow: w.swallow })),
        portals: state.portals.map(pp => ({ a: pp.a, b: pp.b, r: pp.r }))
    };
}

export function deserializeScene(data) {
    if (!data || !Array.isArray(data.bodies)) return false;
    clearCanvas(true);
    setGravityState(false);

    if (typeof data.floorEnabled === 'boolean') {
        state.floorEnabled = data.floorEnabled;
        document.getElementById('floorToggle').checked = data.floorEnabled;
        rebuildArenaBoundaries();
    }

    const createdBodies = data.bodies.map(sb => {
        const meta = sb.meta || {};
        const color = meta.color || '#818cf8';
        let body = null;

        if (meta.isStroke && Array.isArray(meta.localPoints) && meta.localPoints.length >= 2) {
            const cos = Math.cos(sb.angle);
            const sin = Math.sin(sb.angle);
            const worldPts = meta.localPoints.map(lp => ({
                x: sb.x + (lp.x * cos - lp.y * sin),
                y: sb.y + (lp.x * sin + lp.y * cos)
            }));
            body = createStrokeRigidBody(worldPts, meta.thickness || 14, color, sb.isStatic);
        } else if (sb.circleRadius) {
            body = Bodies.circle(sb.x, sb.y, sb.circleRadius, {
                isStatic: sb.isStatic,
                restitution: sb.restitution ?? 0.65,
                friction: sb.friction ?? 0.15,
                frictionAir: 0.14,
                density: REALISTIC_DENSITY,
                customMeta: meta
            });
        } else if (meta.shapeKind) {
            body = createPrimitiveShape(meta.shapeKind, sb.x, sb.y, meta.width || 32, meta.height || 32, color, sb.isStatic);
        } else {
            body = Bodies.rectangle(sb.x, sb.y, 28, 28, {
                isStatic: sb.isStatic,
                restitution: sb.restitution ?? 0.65,
                friction: sb.friction ?? 0.15,
                customMeta: meta
            });
        }

        if (body) {
            // Factories rebuild customMeta: carry over the flags the new toys rely on
            ['note', 'levelLocked', 'isHero', 'isGate', 'acidProof'].forEach(key => {
                if (meta[key] !== undefined) body.customMeta[key] = meta[key];
            });
            if (meta.fluidKind && FLUID_TYPES[meta.fluidKind] && FLUID_TYPES[meta.fluidKind].alwaysAwake) {
                body.sleepThreshold = Infinity;
            }
            Body.setPosition(body, { x: sb.x, y: sb.y });
            Body.setAngle(body, sb.angle || 0);
            if (sb.group && sb.group < 0) {
                body.collisionFilter.group = sb.group;
                if (body.parts) body.parts.forEach(p => { p.collisionFilter.group = sb.group; });
            }
            recordPoseSnapshot(body);
        }
        return body;
    });

    const validBodies = createdBodies.filter(Boolean);
    if (validBodies.length > 0) {
        Composite.add(world, validBodies);
    }

    if (Array.isArray(data.constraints)) {
        const createdConstraints = [];
        data.constraints.forEach(sc => {
            const bA = sc.idxA !== null && sc.idxA !== undefined ? createdBodies[sc.idxA] : null;
            const bB = sc.idxB !== null && sc.idxB !== undefined ? createdBodies[sc.idxB] : null;
            if ((sc.idxA !== null && !bA) || (sc.idxB !== null && !bB)) return;
            createdConstraints.push(Constraint.create({
                bodyA: bA || undefined,
                pointA: sc.pointA,
                bodyB: bB || undefined,
                pointB: sc.pointB,
                length: sc.length,
                stiffness: sc.stiffness,
                damping: sc.damping,
                customMeta: sc.meta || {}
            }));
        });
        if (createdConstraints.length > 0) {
            Composite.add(world, createdConstraints);
        }
    }

    if (Array.isArray(data.jellies)) {
        data.jellies.forEach(sj => {
            const nodes = sj.nodeIndices.map(i => createdBodies[i]).filter(Boolean);
            const perimeter = sj.perimIndices.map(i => createdBodies[i]).filter(Boolean);
            if (nodes.length > 0 && perimeter.length >= 3) {
                const restArea = normalizeJellyPerimeter(perimeter);
                state.jellyGroups.push({
                    nodes,
                    perimeter,
                    nodeRadius: sj.nodeRadius || 8,
                    color: sj.color || '#ec4899',
                    restArea
                });
            }
        });
    }

    if (Array.isArray(data.attractors)) {
        data.attractors.forEach(w => {
            if (typeof w.x === 'number' && typeof w.y === 'number') {
                state.attractors.push({
                    x: w.x,
                    y: w.y,
                    mode: w.mode === 'push' ? 'push' : 'pull',
                    strength: w.strength || 1,
                    swallow: w.swallow !== false
                });
            }
        });
    }
    if (Array.isArray(data.portals)) {
        data.portals.forEach(pp => {
            if (pp.a && pp.b) state.portals.push({ id: newPortalId(), a: pp.a, b: pp.b, r: pp.r || 36 });
        });
    }

    if (Array.isArray(data.thrusters)) {
        data.thrusters.forEach(st => {
            const body = createdBodies[st.bodyIdx];
            if (body) {
                state.thrusters.push({
                    body,
                    localPos: st.localPos,
                    localDir: st.localDir,
                    power: st.power || 1.0,
                    autoFire: st.autoFire !== false,
                    color: st.color || '#f97316'
                });
            }
        });
    }

    return true;
}

export function autoSaveScene() {
    if (state.challenge) return; // a level is not your sandbox: keep the saved sandbox as it was
    try {
        const json = JSON.stringify(serializeScene());
        localStorage.setItem(AUTOSAVE_KEY, json);
    } catch (e) {
        // Ignore storage quota issues
    }
}

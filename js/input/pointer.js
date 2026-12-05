// Pointer handling: what each tool does on press, drag and release.
import { audioReady } from '../audio/audio.js';
import {
    challengeAllowsNewPiece, challengeAllowsTool, finishChallengeStroke, isLockedInChallenge, nextChallengeStrokeId
} from '../challenges/challenge.js';
import { canvas } from '../core/canvas.js';
import { Bodies, Body, Composite, Constraint, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { recordPoseSnapshot, wakeBodiesAround, wakeBody } from '../physics/body-utils.js';
import { createPrimitiveShape, createStrokeRigidBody } from '../physics/factories.js';
import { spawnFluidParticles } from '../physics/fluids.js';
import { createSoftBodyJelly, createSoftBodyJellyStroke } from '../physics/jelly.js';
import { computeSymmetryPoints, getUserBodyAtPoint, worldToLocal } from '../physics/queries.js';
import { eraseAtPoint } from '../scene/editing.js';
import { autoSaveScene } from '../scene/serialize.js';
import { finalizeJointCreation } from '../tools/joints.js';
import { finalizeThrusterCreation } from '../tools/thrusters.js';
import { detonateBomb } from '../toys/bomb.js';
import { createNoteBlock, ringNoteBlock } from '../toys/notes.js';
import { handlePortalClick } from '../toys/portals.js';
import { placeAttractor } from '../toys/wells.js';
import { getNextColor } from '../ui/colors.js';
import { showToast } from '../ui/toast.js';
import { TOOL_META } from '../ui/tools.js';

function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
        x: clientX - rect.left,
        y: clientY - rect.top
    };
}

function handlePointerDown(e) {
    if (e.button === 2 || e.button === 1) {
        e.preventDefault();
    }
    audioReady(); // browsers only allow sound to start from a click
    const pt = getCanvasCoords(e);
    state.pointerPos = pt;

    // Right-click or middle-click quick-grab in ANY tool
    if (e.button === 2 || e.button === 1) {
        const target = getUserBodyAtPoint(pt, false);
        if (target && !isLockedInChallenge(target)) {
            wakeBody(target);
            state.isQuickGrabbing = true;
            state.grabbedBody = target;
            state.grabOffset = { x: pt.x - target.position.x, y: pt.y - target.position.y };
            state.grabPrevPos = { x: target.position.x, y: target.position.y };
            state.grabVelocity = { x: 0, y: 0 };
            canvas.style.cursor = 'grabbing';
        }
        return;
    }

    const tool = state.activeTool;

    if (tool === 'grab') {
        const target = getUserBodyAtPoint(pt, false);
        if (target && !isLockedInChallenge(target)) {
            wakeBody(target);
            state.grabbedBody = target;
            state.grabOffset = { x: pt.x - target.position.x, y: pt.y - target.position.y };
            state.grabPrevPos = { x: target.position.x, y: target.position.y };
            state.grabVelocity = { x: 0, y: 0 };
            canvas.style.cursor = 'grabbing';
        }
        return;
    }

    if (tool === 'eraser') {
        state.isDrawing = true;
        eraseAtPoint(pt);
        return;
    }

    // Everything below creates something: in challenge mode that costs a piece
    if (!challengeAllowsTool(tool) || !challengeAllowsNewPiece()) return;
    if (state.challenge) {
        state.challengeStroke = { histLen: state.actionHistory.length, id: nextChallengeStrokeId() };
    }

    if (tool === 'bomb') {
        detonateBomb(pt);
        return;
    }
    if (tool === 'blackhole') {
        placeAttractor(pt, state.shiftHeld || e.shiftKey);
        return;
    }
    if (tool === 'portal') {
        handlePortalClick(pt);
        return;
    }

    if (tool === 'joint') {
        const hit = getUserBodyAtPoint(pt, true);
        state.jointStart = {
            x: pt.x,
            y: pt.y,
            body: hit,
            localPt: hit ? worldToLocal(hit, pt) : null
        };
        return;
    }

    if (tool === 'thruster') {
        const hit = getUserBodyAtPoint(pt, false);
        if (!hit) {
            showToast('Click directly on a dynamic shape to mount a rocket thruster!');
            return;
        }
        state.thrusterStart = {
            x: pt.x,
            y: pt.y,
            body: hit,
            localPos: worldToLocal(hit, pt)
        };
        return;
    }

    state.isDrawing = true;
    state.activeStrokeColor = getNextColor();

    if (tool === 'freehand') {
        state.currentPoints = [pt];
    } else if (tool === 'symmetry') {
        state.symmetryPoints = computeSymmetryPoints(pt, state.symmetryAxes).map(p => [p]);
    } else if (tool === 'jelly') {
        state.currentPoints = [pt];
    } else if (tool === 'fluid') {
        state.currentPoints = [pt];
        spawnFluidParticles(pt.x, pt.y);
    } else if (tool === 'spray') {
        spawnSprayItem(pt);
    } else if (tool === 'wall') {
        state.wallStart = pt;
    } else if (tool === 'shape') {
        state.shapeStart = pt;
    } else if (tool === 'note') {
        state.noteStart = pt;
    } else if (tool === 'chain') {
        const node = Bodies.circle(pt.x, pt.y, Math.max(5, state.brushSize * 0.42), {
            ...getCommonBodyOptions(state.activeStrokeColor, false),
            customMeta: { color: state.activeStrokeColor, isChainNode: true }
        });
        recordPoseSnapshot(node);
        state.chainNodes = [node];
        Composite.add(world, node);
    }
}

function spawnSprayItem(pt) {
    const mix = ['circle', 'square', 'triangle', 'star'];
    const kind = state.sprayShape === 'mixed'
        ? mix[Math.floor(Math.random() * mix.length)]
        : state.sprayShape;
    const color = getNextColor();
    const sz = state.brushSize * (1.2 + Math.random() * 0.7);
    const ox = pt.x + (Math.random() - 0.5) * 18;
    const oy = pt.y + (Math.random() - 0.5) * 18;
    const body = createPrimitiveShape(kind, ox, oy, sz, sz, color, false);
    if (body) {
        Body.setAngle(body, Math.random() * Math.PI * 2);
        recordPoseSnapshot(body);
        Composite.add(world, body);
        state.actionHistory.push({ bodies: [body], constraints: [] });
    }
}

function handlePointerMove(e) {
    const pt = getCanvasCoords(e);
    state.pointerPos = pt;
    state.pointerInCanvas = e.target === canvas;

    // Active object grabbing (either Grab tool or right-click quick-grab)
    if (state.grabbedBody) {
        const targetX = pt.x - state.grabOffset.x;
        const targetY = pt.y - state.grabOffset.y;
        state.grabVelocity = {
            x: (targetX - state.grabPrevPos.x) * 0.65,
            y: (targetY - state.grabPrevPos.y) * 0.65
        };
        state.grabPrevPos = { x: targetX, y: targetY };

        wakeBody(state.grabbedBody);
        Body.setPosition(state.grabbedBody, { x: targetX, y: targetY });
        Body.setVelocity(state.grabbedBody, { x: 0, y: 0 });
        Body.setAngularVelocity(state.grabbedBody, 0);
        // A dragged body has zero velocity, so Matter wouldn't wake what it shoves into
        wakeBodiesAround(state.grabbedBody);

        if (!state.gravityEnabled) {
            recordPoseSnapshot(state.grabbedBody);
        }
        return;
    }

    if (!state.isDrawing) return;
    const tool = state.activeTool;

    if (tool === 'eraser') {
        eraseAtPoint(pt);
        return;
    }

    if (tool === 'freehand') {
        const last = state.currentPoints[state.currentPoints.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 5) {
            state.currentPoints.push(pt);
        }
    } else if (tool === 'symmetry') {
        const mirrored = computeSymmetryPoints(pt, state.symmetryAxes);
        for (let i = 0; i < state.symmetryAxes; i++) {
            const branch = state.symmetryPoints[i];
            const last = branch[branch.length - 1];
            if (!last || Math.hypot(mirrored[i].x - last.x, mirrored[i].y - last.y) >= 5) {
                branch.push(mirrored[i]);
            }
        }
    } else if (tool === 'jelly') {
        const last = state.currentPoints[state.currentPoints.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 6) {
            state.currentPoints.push(pt);
        }
    } else if (tool === 'fluid') {
        // Space pours by particle size so big particles don't stack on every pointer move
        const last = state.currentPoints[0];
        const minGap = Math.max(4, state.brushSize * 0.45);
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= minGap) {
            state.currentPoints = [pt];
            spawnFluidParticles(pt.x, pt.y);
        }
    } else if (tool === 'spray') {
        const last = state.currentPoints[0];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 24) {
            state.currentPoints = [pt];
            spawnSprayItem(pt);
        }
    } else if (tool === 'chain') {
        const prevNode = state.chainNodes[state.chainNodes.length - 1];
        const step = Math.max(14, state.brushSize * 1.15);
        if (prevNode && Math.hypot(pt.x - prevNode.position.x, pt.y - prevNode.position.y) >= step) {
            const newNode = Bodies.circle(pt.x, pt.y, Math.max(5, state.brushSize * 0.42), {
                ...getCommonBodyOptions(state.activeStrokeColor, false),
                customMeta: { color: state.activeStrokeColor, isChainNode: true }
            });
            recordPoseSnapshot(newNode);
            const link = Constraint.create({
                bodyA: prevNode,
                bodyB: newNode,
                length: step,
                stiffness: 0.85,
                damping: 0.05,
                customMeta: { color: state.activeStrokeColor, jointType: 'chain' }
            });
            Composite.add(world, [newNode, link]);
            state.chainNodes.push(newNode);
        }
    }
}

function handlePointerUp(e) {
    handlePointerUpInner(e);
    finishChallengeStroke();
}

function handlePointerUpInner(e) {
    const pt = e ? getCanvasCoords(e) : state.pointerPos;

    // Release grabbed object (with throw velocity if gravity is live!)
    if (state.grabbedBody) {
        wakeBody(state.grabbedBody);
        if (state.gravityEnabled) {
            const maxThrow = 22;
            const vx = Math.max(-maxThrow, Math.min(maxThrow, state.grabVelocity.x));
            const vy = Math.max(-maxThrow, Math.min(maxThrow, state.grabVelocity.y));
            Body.setVelocity(state.grabbedBody, { x: vx, y: vy });
        } else {
            recordPoseSnapshot(state.grabbedBody);
        }
        state.grabbedBody = null;
        state.isQuickGrabbing = false;
        canvas.style.cursor = TOOL_META[state.activeTool].cursor;
        autoSaveScene();
        return;
    }

    // Finalize Joint / Spring / Pin connector
    if (state.jointStart) {
        finalizeJointCreation(state.jointStart, pt);
        state.jointStart = null;
        autoSaveScene();
        return;
    }

    // Finalize Rocket Thruster attachment
    if (state.thrusterStart) {
        finalizeThrusterCreation(state.thrusterStart, pt);
        state.thrusterStart = null;
        autoSaveScene();
        return;
    }

    if (!state.isDrawing) return;
    state.isDrawing = false;
    const tool = state.activeTool;

    if (tool === 'freehand') {
        if (state.currentPoints.length >= 2) {
            const body = createStrokeRigidBody(state.currentPoints, state.brushSize, state.activeStrokeColor, false);
            if (body) {
                Composite.add(world, body);
                state.actionHistory.push({ bodies: [body], constraints: [] });
            }
        } else if (state.currentPoints.length === 1) {
            const dot = createPrimitiveShape('circle', pt.x, pt.y, state.brushSize, state.brushSize, state.activeStrokeColor, false);
            if (dot) {
                Composite.add(world, dot);
                state.actionHistory.push({ bodies: [dot], constraints: [] });
            }
        }
        state.currentPoints = [];
    } else if (tool === 'symmetry') {
        const created = [];
        state.symmetryPoints.forEach(branch => {
            if (branch.length >= 2) {
                const body = createStrokeRigidBody(branch, Math.max(8, state.brushSize * 0.75), state.activeStrokeColor, false);
                if (body) created.push(body);
            }
        });
        if (created.length > 0) {
            Composite.add(world, created);
            state.actionHistory.push({ bodies: created, constraints: [] });
        }
        state.symmetryPoints = [];
    } else if (tool === 'jelly') {
        const pts = state.currentPoints;
        const totalDist = pts.length >= 2
            ? Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y)
            : 0;
        let res = null;
        if (pts.length >= 3 && totalDist > 26) {
            res = createSoftBodyJellyStroke(pts, state.brushSize * 1.35, state.activeStrokeColor);
        } else {
            const origin = pts[0] || pt;
            res = createSoftBodyJelly(origin.x, origin.y, state.brushSize * 1.15, state.activeStrokeColor);
        }
        if (res) {
            Composite.add(world, [...res.bodies, ...res.constraints]);
            state.actionHistory.push({
                bodies: res.bodies,
                constraints: res.constraints,
                jellyGroup: res.jellyGroup
            });
        }
        state.currentPoints = [];
    } else if (tool === 'wall' && state.wallStart) {
        const dist = Math.hypot(pt.x - state.wallStart.x, pt.y - state.wallStart.y);
        if (dist >= 12) {
            const wallBody = createStrokeRigidBody([state.wallStart, pt], Math.max(10, state.brushSize), state.activeStrokeColor, true);
            if (wallBody) {
                Composite.add(world, wallBody);
                state.actionHistory.push({ bodies: [wallBody], constraints: [] });
            }
        }
        state.wallStart = null;
    } else if (tool === 'shape' && state.shapeStart) {
        let dx = pt.x - state.shapeStart.x;
        let dy = pt.y - state.shapeStart.y;
        if (state.shiftHeld) {
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            dx = Math.sign(dx || 1) * side;
            dy = Math.sign(dy || 1) * side;
        }
        const w = Math.abs(dx);
        const h = Math.abs(dy);
        const cx = state.shapeStart.x + dx / 2;
        const cy = state.shapeStart.y + dy / 2;
        if (w >= 10 || h >= 10) {
            const shapeBody = createPrimitiveShape(
                state.singleShapeType,
                cx,
                cy,
                Math.max(14, w),
                Math.max(14, h),
                state.activeStrokeColor,
                state.singleShapeStatic
            );
            if (shapeBody) {
                Composite.add(world, shapeBody);
                state.actionHistory.push({ bodies: [shapeBody], constraints: [] });
            }
        }
        state.shapeStart = null;
    } else if (tool === 'note' && state.noteStart) {
        const noteBlock = createNoteBlock(state.noteStart, pt);
        if (noteBlock) {
            Composite.add(world, noteBlock);
            state.actionHistory.push({ bodies: [noteBlock], constraints: [] });
            ringNoteBlock(noteBlock, 5);
        }
        state.noteStart = null;
    } else if (tool === 'chain') {
        if (state.chainNodes.length > 0) {
            const chainConstraints = Composite.allConstraints(world).filter(c =>
                state.chainNodes.includes(c.bodyA) && state.chainNodes.includes(c.bodyB)
            );
            state.actionHistory.push({
                bodies: [...state.chainNodes],
                constraints: chainConstraints
            });
        }
        state.chainNodes = [];
    }

    autoSaveScene();
}

export function initPointerInput() {
    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
}

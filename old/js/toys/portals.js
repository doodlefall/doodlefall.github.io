// Linked portal pairs that keep momentum.
import { playFxNote } from '../audio/audio.js';
import { Body } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from '../physics/body-utils.js';
import { autoSaveScene } from '../scene/serialize.js';
import { showToast } from '../ui/toast.js';

let nextPortalId = 1;

export function newPortalId() {
    return nextPortalId++;
}
// ---- Portals ----------------------------------------------------------
export function handlePortalClick(pt) {
    const r = 22 + state.brushSize;
    if (!state.portalPending) {
        state.portalPending = { x: pt.x, y: pt.y, r };
        showToast('Orange portal placed — click again for the blue one');
        return;
    }
    const first = state.portalPending;
    if (Math.hypot(pt.x - first.x, pt.y - first.y) < first.r + r) {
        showToast('Put the blue portal a bit further away');
        return;
    }
    const pair = {
        id: newPortalId(),
        a: { x: first.x, y: first.y },
        b: { x: pt.x, y: pt.y },
        r: Math.max(first.r, r)
    };
    state.portals.push(pair);
    state.portalPending = null;
    state.actionHistory.push({ bodies: [], constraints: [], portal: pair });
    showToast('Portals linked!');
    autoSaveScene();
}

// A jelly can't go through one bead at a time: its springs would stretch right across the screen.
// As soon as part of it reaches a portal, the whole jelly goes through, keeping its shape and speed.
function stepJellyPortals() {
    let teleported = false;
    for (const jg of state.jellyGroups) {
        const nodes = jg.nodes;
        if (nodes.length === 0 || nodes.some(n => n.isStatic) || nodes.includes(state.grabbedBody)) continue;
        // After a jump, ignore the exit portal until the whole jelly has left it
        const lock = jg.portalLock;
        if (lock) {
            const end = lock.pair[lock.end];
            const reach = lock.pair.r * 1.1 + jg.nodeRadius;
            if (state.portals.includes(lock.pair) && nodes.some(n => Math.hypot(n.position.x - end.x, n.position.y - end.y) <= reach)) continue;
            jg.portalLock = null;
        }
        let jump = null;
        for (let k = 0; k < state.portals.length && !jump; k++) {
            const pair = state.portals[k];
            for (const [fromKey, toKey] of [['a', 'b'], ['b', 'a']]) {
                const from = pair[fromKey];
                if (nodes.some(n => Math.hypot(n.position.x - from.x, n.position.y - from.y) < pair.r)) {
                    jump = { pair, from, to: pair[toKey], toKey };
                    break;
                }
            }
        }
        if (!jump) continue;
        const dx = jump.to.x - jump.from.x;
        const dy = jump.to.y - jump.from.y;
        nodes.forEach(n => {
            wakeBody(n);
            Body.setPosition(n, { x: n.position.x + dx, y: n.position.y + dy });
            state.trails.delete(n.id);
        });
        jg.portalLock = { pair: jump.pair, end: jump.toKey };
        teleported = true;
    }
    return teleported;
}

export function stepPortals(bodies, constrained) {
    let teleported = stepJellyPortals();
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.isStatic || constrained.has(b)) continue;
        if (b.customMeta && b.customMeta.isJellyNode) continue;

        // After a jump, ignore the exit portal until the body has left it
        const lock = b._portalLock;
        if (lock) {
            const end = lock.pair[lock.end];
            if (state.portals.includes(lock.pair) && Math.hypot(b.position.x - end.x, b.position.y - end.y) <= lock.pair.r * 1.1) {
                continue;
            }
            b._portalLock = null;
        }

        for (let k = 0; k < state.portals.length; k++) {
            const pair = state.portals[k];
            const r2 = pair.r * pair.r;
            let from = null;
            let to = null;
            let toKey = null;
            const dax = b.position.x - pair.a.x;
            const day = b.position.y - pair.a.y;
            if (dax * dax + day * day < r2) {
                from = pair.a; to = pair.b; toKey = 'b';
            } else {
                const dbx = b.position.x - pair.b.x;
                const dby = b.position.y - pair.b.y;
                if (dbx * dbx + dby * dby < r2) {
                    from = pair.b; to = pair.a; toKey = 'a';
                }
            }
            if (!from) continue;
            wakeBody(b);
            // setPosition keeps the velocity, so things fly out as fast as they went in
            Body.setPosition(b, { x: to.x + (b.position.x - from.x), y: to.y + (b.position.y - from.y) });
            b._portalLock = { pair, end: toKey };
            state.trails.delete(b.id);
            teleported = true;
            break;
        }
    }
    if (teleported) playFxNote('A5', 0.22, 90);
}

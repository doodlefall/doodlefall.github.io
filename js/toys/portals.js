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

export function stepPortals(bodies, constrained) {
    let teleported = false;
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

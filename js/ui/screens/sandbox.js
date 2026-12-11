// The sandbox: every tool, toy and preset, with the scene kept in the browser between visits.
import { state } from '../../core/state.js';
import { clearCanvas } from '../../scene/editing.js';
import { loadPresetContraption } from '../../scene/presets.js';
import { AUTOSAVE_KEY, autoSaveScene, deserializeScene } from '../../scene/serialize.js';
import { applySandboxPhysics } from '../bindings.js';
import { showToast } from '../toast.js';

let loadedShareHash = null; // a share link is loaded once; after that the autosave has the latest

function loadSharedScene() {
    const hash = location.hash;
    if (!hash.startsWith('#scene=') || hash === loadedShareHash) return false;
    loadedShareHash = hash;
    try {
        if (deserializeScene(JSON.parse(decodeURIComponent(hash.slice(7))))) {
            showToast('Loaded Shared Scene from URL!');
            return true;
        }
    } catch (err) {
        showToast('That share link could not be read');
    }
    return false;
}

// A kept scene with nothing in it gives way to the starter scene; one with only black holes or portals is kept
function loadAutosave() {
    try {
        const parsed = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || 'null');
        const some = list => Array.isArray(list) && list.length > 0;
        const kept = parsed && Array.isArray(parsed.bodies) && (some(parsed.bodies) || some(parsed.attractors) || some(parsed.portals));
        return !!(kept && deserializeScene(parsed));
    } catch (err) {
        return false;
    }
}

export const sandboxScreen = {
    mode: 'sandbox',
    pausesWorld: true,
    mount() {
        applySandboxPhysics(); // before the scene, whose own floor setting then wins
        if (!loadSharedScene() && !loadAutosave()) loadPresetContraption('starter');
        return () => {
            autoSaveScene(); // still in sandbox mode here, so it saves
            if (state.timePaused) state.timePaused = false;
            clearCanvas(true);
        };
    }
};

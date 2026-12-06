// Entry point: starts everything in order and loads the first scene.
import { renderLoop } from './loop.js';
import { refreshChallengeOptions } from './challenges/challenge.js';
import { initMatterPatches } from './core/matter-patches.js';
import { initPointerInput } from './input/pointer.js';
import { initArena } from './physics/arena.js';
import { initCollisions } from './physics/collisions.js';
import { loadPresetContraption } from './scene/presets.js';
import { AUTOSAVE_KEY, deserializeScene } from './scene/serialize.js';
import { initRewind } from './toys/rewind.js';
import { applyStartupSettings, initUiBindings } from './ui/bindings.js';
import { initScreens, registerScreen } from './ui/screens.js';
import { optionsScreen } from './ui/screens/options.js';
import { showToast } from './ui/toast.js';
import { selectTool } from './ui/tools.js';

function bootstrap() {
    refreshChallengeOptions();
    lucide.createIcons();
    selectTool('freehand');
    applyStartupSettings(); // before the first scene, whose own floor setting then wins

    // 1. Check URL hash for shared scene
    let loadedInitial = false;
    if (window.location.hash && window.location.hash.startsWith('#scene=')) {
        try {
            const raw = decodeURIComponent(window.location.hash.slice(7));
            loadedInitial = deserializeScene(JSON.parse(raw));
            if (loadedInitial) showToast('Loaded Shared Scene from URL!');
        } catch (err) {
            loadedInitial = false;
        }
    }

    // 2. Otherwise check browser localStorage autosave
    if (!loadedInitial) {
        try {
            const saved = localStorage.getItem(AUTOSAVE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed && Array.isArray(parsed.bodies) && parsed.bodies.length > 0) {
                    loadedInitial = deserializeScene(parsed);
                }
            }
        } catch (err) {
            loadedInitial = false;
        }
    }

    // 3. Fallback to the Fun Starter Bowl preset
    if (!loadedInitial) {
        loadPresetContraption('starter');
    }

    registerScreen('options', optionsScreen);
    initScreens();
    requestAnimationFrame(renderLoop);
}

// Wire everything up in the order the original single script ran it, then load the first scene
initMatterPatches();
initArena();
initRewind();
initPointerInput();
initCollisions();
initUiBindings();
window.addEventListener('load', bootstrap);

// Entry point: starts everything in order, then the screen the address bar asks for.
import { renderLoop } from './loop.js';
import { initMatterPatches } from './core/matter-patches.js';
import { initPointerInput } from './input/pointer.js';
import { initArena } from './physics/arena.js';
import { initCollisions } from './physics/collisions.js';
import { initRewind } from './toys/rewind.js';
import { applyStartupSettings, initUiBindings } from './ui/bindings.js';
import { initScreens, registerScreen } from './ui/screens.js';
import { editorScreen } from './ui/screens/editor.js';
import { levelsScreen } from './ui/screens/levels.js';
import { menuScreen } from './ui/screens/menu.js';
import { optionsScreen } from './ui/screens/options.js';
import { pauseScreen } from './ui/screens/pause.js';
import { playScreen } from './ui/screens/play.js';
import { sandboxScreen } from './ui/screens/sandbox.js';
import { testScreen } from './ui/screens/test.js';
import { selectTool } from './ui/tools.js';

function bootstrap() {
    lucide.createIcons();
    selectTool('freehand');
    applyStartupSettings();

    registerScreen('menu', menuScreen);
    registerScreen('levels', levelsScreen);
    registerScreen('play', playScreen);
    registerScreen('sandbox', sandboxScreen);
    registerScreen('editor', editorScreen);
    registerScreen('test', testScreen);
    registerScreen('options', optionsScreen);
    registerScreen('pause', pauseScreen);
    initScreens();
    requestAnimationFrame(renderLoop);
}

// Wire everything up in the order the original single script ran it, then open the first screen
initMatterPatches();
initArena();
initRewind();
initPointerInput();
initCollisions();
initUiBindings();
window.addEventListener('load', bootstrap);

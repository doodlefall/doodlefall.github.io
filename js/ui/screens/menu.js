// The main menu, over the live demo scene.
import { solvedLevels } from '../../challenges/challenge.js';
import { CHALLENGES } from '../../challenges/levels.js';
import { startMenuDemo, stopMenuDemo } from '../../scene/demo.js';
import { goTo } from '../screens.js';
import { BTN, BTN_DISABLED, BTN_PRIMARY, drawIcons, icon } from './kit.js';

const SOON = '<span class="absolute right-3 px-1.5 py-0.5 rounded-md bg-white/5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Soon</span>';

export const menuScreen = {
    mode: 'menu',
    blocksWorld: true,
    menuDemo: true,
    mount(layer) {
        startMenuDemo();
        const solved = solvedLevels().size;
        const root = document.createElement('div');
        root.className = 'absolute inset-0 flex items-center justify-center p-6 pointer-events-auto';
        root.innerHTML = `
        <div class="flex flex-col items-center gap-8 w-[min(340px,100%)] screen-enter">
            <div class="flex flex-col items-center gap-3 text-center">
                <div class="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-pink-500 shadow-xl shadow-fuchsia-500/30 flex items-center justify-center">
                    ${icon('sparkles', 'w-8 h-8 text-white')}
                </div>
                <h1 class="text-4xl sm:text-5xl font-bold tracking-tight bg-gradient-to-r from-indigo-200 via-white to-pink-200 bg-clip-text text-transparent">Gravity Sketch</h1>
                <p class="text-sm text-zinc-400">Draw it. Drop it. Watch it go.</p>
            </div>
            <nav class="flex flex-col gap-2.5 w-full">
                <button data-go="levels" class="${BTN_PRIMARY}">${icon('play', 'w-5 h-5')}Play</button>
                <button data-go="sandbox" class="${BTN}">${icon('shapes', 'w-4 h-4 text-sky-300')}Sandbox</button>
                <button disabled class="${BTN_DISABLED}" title="Coming soon">${icon('pencil-ruler', 'w-4 h-4')}Level Editor${SOON}</button>
                <button disabled class="${BTN_DISABLED}" title="Coming soon">${icon('folder-heart', 'w-4 h-4')}My Levels${SOON}</button>
                <button data-go="options" class="${BTN}">${icon('settings', 'w-4 h-4 text-zinc-300')}Options</button>
            </nav>
            <div class="flex items-center gap-2 px-3 py-1.5 rounded-full glass-panel text-xs text-zinc-300">
                ${icon('trophy', 'w-3.5 h-3.5 text-amber-400')}
                <span><strong class="text-white">${solved}</strong> of ${CHALLENGES.length} levels solved</span>
            </div>
        </div>`;
        layer.appendChild(root);
        drawIcons();
        root.querySelectorAll('[data-go]').forEach(btn => btn.addEventListener('click', () => goTo(btn.dataset.go)));
        return next => {
            if (!next || !next.menuDemo) stopMenuDemo();
        };
    }
};

// The main menu, over the live demo scene.
import { CHALLENGES } from '../../challenges/levels.js';
import { totalStars } from '../../challenges/progress.js';
import { startMenuDemo, stopMenuDemo } from '../../scene/demo.js';
import { goTo } from '../screens.js';
import { BTN, BTN_PRIMARY, drawIcons, icon } from './kit.js';

export const menuScreen = {
    mode: 'menu',
    blocksWorld: true,
    menuDemo: true,
    mount(layer) {
        startMenuDemo();
        const stars = totalStars();
        const root = document.createElement('div');
        root.className = 'absolute inset-0 flex p-6 overflow-y-auto no-scrollbar pointer-events-auto';
        root.innerHTML = `
        <div class="m-auto flex flex-col items-center gap-8 [@media(max-height:520px)]:gap-4 w-[min(340px,100%)] screen-enter">
            <div class="flex flex-col items-center gap-3 [@media(max-height:520px)]:gap-1 text-center">
                <div class="[@media(max-height:520px)]:hidden w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-pink-500 shadow-xl shadow-fuchsia-500/30 flex items-center justify-center">
                    ${icon('sparkles', 'w-8 h-8 text-white')}
                </div>
                <h1 class="text-4xl sm:text-5xl [@media(max-height:520px)]:text-3xl font-bold tracking-tight bg-gradient-to-r from-indigo-200 via-white to-pink-200 bg-clip-text text-transparent">Gravity Sketch</h1>
                <p class="text-sm text-zinc-400">Draw it. Drop it. Watch it go.</p>
            </div>
            <nav class="flex flex-col gap-2.5 [@media(max-height:520px)]:gap-1.5 w-full">
                <button data-go="levels" class="${BTN_PRIMARY}">${icon('play', 'w-5 h-5')}Play</button>
                <button data-go="sandbox" class="${BTN}">${icon('shapes', 'w-4 h-4 text-sky-300')}Sandbox</button>
                <button data-go="editor" class="${BTN}">${icon('pencil-ruler', 'w-4 h-4 text-emerald-300')}Level Editor</button>
                <button data-go="mylevels" class="${BTN}">${icon('folder-heart', 'w-4 h-4 text-pink-300')}My Levels</button>
                <button data-go="options" class="${BTN}">${icon('settings', 'w-4 h-4 text-zinc-300')}Options</button>
            </nav>
            <div class="flex items-center gap-2 px-3 py-1.5 rounded-full glass-panel text-xs text-zinc-300">
                <span class="text-amber-300">★</span>
                <span><strong class="text-white">${stars}</strong> of ${CHALLENGES.length * 3} stars</span>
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

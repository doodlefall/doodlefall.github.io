// The pause menu over a level or the sandbox (Esc, or the menu button).
import { loadChallenge } from '../../challenges/challenge.js';
import { state } from '../../core/state.js';
import { closeScreen, currentBase, goTo } from '../screens.js';
import { BTN, BTN_PRIMARY, drawIcons, escapeHtml, icon } from './kit.js';

export const pauseScreen = {
    overlay: true,
    mount(layer) {
        const where = currentBase();
        if (where !== 'play' && where !== 'sandbox') {
            goTo('menu', { replace: true }); // nothing to pause
            return null;
        }
        const inLevel = where === 'play' && state.challenge;
        layer.innerHTML = `
        <div class="absolute inset-0 bg-black/55 backdrop-blur-sm" data-act="resume"></div>
        <div class="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
            <div class="pointer-events-auto glass-panel rounded-3xl w-[min(320px,100%)] p-6 flex flex-col gap-4 screen-pop">
                <div class="flex flex-col items-center gap-1 text-center">
                    <h2 class="text-2xl font-bold text-white">Paused</h2>
                    <p class="text-xs text-zinc-400">${inLevel ? `Level ${state.challenge.index + 1}: ${escapeHtml(state.challenge.level.title)}` : 'Sandbox'}</p>
                </div>
                <div class="flex flex-col gap-2.5">
                    <button data-act="resume" class="${BTN_PRIMARY}">${icon('play', 'w-5 h-5')}Resume</button>
                    ${inLevel ? `<button data-act="restart" class="${BTN}">${icon('rotate-ccw', 'w-4 h-4')}Restart level</button>` : ''}
                    <button data-act="options" class="${BTN}">${icon('settings', 'w-4 h-4')}Options</button>
                    ${inLevel ? `<button data-act="levels" class="${BTN}">${icon('layout-grid', 'w-4 h-4')}Level select</button>` : ''}
                    <button data-act="menu" class="${BTN}">${icon('house', 'w-4 h-4')}Main menu</button>
                </div>
            </div>
        </div>`;
        drawIcons();
        layer.querySelectorAll('[data-act]').forEach(el => el.addEventListener('click', () => {
            const act = el.dataset.act;
            if (act === 'resume') closeScreen();
            else if (act === 'restart') {
                const index = state.challenge.index;
                closeScreen();
                loadChallenge(index);
            } else if (act === 'options') goTo('options');
            else goTo(act, { replace: true });
        }));
        return null;
    }
};

// The pause menu over a level or the sandbox (Esc, or the menu button).
import { restartChallenge } from '../../challenges/challenge.js';
import { leaveLevel } from './custom-play.js';
import { state } from '../../core/state.js';
import { closeScreen, currentBase, goTo } from '../screens.js';
import { BTN, BTN_PRIMARY, drawIcons, escapeHtml, icon } from './kit.js';

export const pauseScreen = {
    overlay: true,
    mount(layer) {
        const where = currentBase();
        if (!['play', 'sandbox', 'test', 'editor', 'mine', 'playlevel'].includes(where)) {
            goTo('menu', { replace: true }); // nothing to pause
            return null;
        }
        const inLevel = where !== 'sandbox' && where !== 'editor' && state.challenge;
        const testing = inLevel && state.challenge.custom && leaveLevel;
        let subtitle = where === 'editor' ? 'Level editor' : 'Sandbox';
        if (testing) subtitle = escapeHtml(`${state.challenge.level.prefix || ''}${state.challenge.level.title}`);
        else if (inLevel) subtitle = `Level ${state.challenge.index + 1}: ${escapeHtml(state.challenge.level.title)}`;
        layer.innerHTML = `
        <div class="absolute inset-0 bg-black/55 backdrop-blur-sm" data-act="resume"></div>
        <div class="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
            <div class="pointer-events-auto glass-panel rounded-3xl w-[min(320px,100%)] max-h-[94vh] overflow-y-auto no-scrollbar p-6 [@media(max-height:520px)]:p-4 flex flex-col gap-4 [@media(max-height:520px)]:gap-3 screen-pop">
                <div class="flex flex-col items-center gap-1 text-center">
                    <h2 class="text-2xl font-bold text-white">Paused</h2>
                    <p class="text-xs text-zinc-400">${subtitle}</p>
                </div>
                <div class="flex flex-col gap-2.5">
                    <button data-act="resume" class="${BTN_PRIMARY}">${icon('play', 'w-5 h-5')}Resume</button>
                    ${inLevel ? `<button data-act="restart" class="${BTN}">${icon('rotate-ccw', 'w-4 h-4')}Restart level</button>` : ''}
                    <button data-act="options" class="${BTN}">${icon('settings', 'w-4 h-4')}Options</button>
                    ${inLevel && !testing ? `<button data-act="levels" class="${BTN}">${icon('layout-grid', 'w-4 h-4')}Level select</button>` : ''}
                    ${testing ? `<button data-act="leave" class="${BTN}">${icon(leaveLevel.icon, 'w-4 h-4')}${leaveLevel.label}</button>` : ''}
                    <button data-act="menu" class="${BTN}">${icon('house', 'w-4 h-4')}Main menu</button>
                </div>
            </div>
        </div>`;
        drawIcons();
        layer.querySelectorAll('[data-act]').forEach(el => el.addEventListener('click', () => {
            const act = el.dataset.act;
            if (act === 'resume') closeScreen();
            else if (act === 'restart') {
                closeScreen();
                restartChallenge();
            } else if (act === 'leave') goTo(leaveLevel.route, { replace: true });
            else if (act === 'options') goTo('options');
            else goTo(act, { replace: true });
        }));
        return null;
    }
};

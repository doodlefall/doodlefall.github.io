// Playing a campaign level (#play/<n>, counted from 1), and the results card when it is solved.
import { loadChallenge, solvedLevels } from '../../challenges/challenge.js';
import { CHALLENGES } from '../../challenges/levels.js';
import { levelUnlocked, packOf, packTitle } from '../../challenges/packs.js';
import { state } from '../../core/state.js';
import { clearCanvas } from '../../scene/editing.js';
import { goTo } from '../screens.js';
import { showToast } from '../toast.js';
import { BTN, BTN_PRIMARY, BTN_SMALL, drawIcons, escapeHtml, icon } from './kit.js';

const RESULTS_DELAY_MS = 1100; // let the celebration play first

function resultsCard(detail) {
    const { index, used, maxPieces } = detail;
    const level = CHALLENGES[index];
    const next = index + 1;
    const hasNext = next < CHALLENGES.length;
    const nextOpen = hasNext && levelUnlocked(next, solvedLevels());
    let nextButton = '';
    if (nextOpen) {
        nextButton = `<button data-act="next" class="${BTN_PRIMARY}">Next level${icon('arrow-right', 'w-5 h-5')}</button>`;
    } else if (hasNext) {
        nextButton = `<p class="text-xs text-center text-zinc-400">Solve more of ${escapeHtml(packTitle(packOf(index)))} to open the next pack.</p>`;
    } else {
        nextButton = '<p class="text-sm text-center text-amber-200">That was the last level. Well played!</p>';
    }
    return `
    <div class="absolute inset-0 bg-black/45 backdrop-blur-[2px] pointer-events-auto" data-dismiss></div>
    <div class="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
        <div class="pointer-events-auto glass-panel rounded-3xl w-[min(380px,100%)] p-6 flex flex-col items-center gap-5 text-center screen-pop">
            <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shadow-lg shadow-emerald-500/30">
                ${icon('trophy', 'w-7 h-7 text-white')}
            </div>
            <div class="flex flex-col gap-1">
                <span class="text-xs font-semibold uppercase tracking-wider text-emerald-300">Level ${index + 1} solved</span>
                <h2 class="text-2xl font-bold text-white">${escapeHtml(level.title)}</h2>
            </div>
            <div class="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 text-xs text-zinc-300">
                ${icon('pen-tool', 'w-3.5 h-3.5 text-amber-300')}
                <span>Pieces used: <strong class="text-white">${used}</strong> of ${maxPieces}</span>
            </div>
            <div class="flex flex-col gap-2.5 w-full">
                ${nextButton}
                <div class="grid grid-cols-2 gap-2.5">
                    <button data-act="replay" class="${BTN}">${icon('rotate-ccw', 'w-4 h-4')}Replay</button>
                    <button data-act="levels" class="${BTN}">${icon('layout-grid', 'w-4 h-4')}Levels</button>
                </div>
                <button data-dismiss class="${BTN_SMALL} self-center bg-transparent text-zinc-400">Look at my solution</button>
            </div>
        </div>
    </div>`;
}

export const playScreen = {
    mode: 'campaign',
    pausesWorld: true,
    mount(layer, arg) {
        const index = parseInt(arg, 10) - 1;
        if (!(index >= 0 && index < CHALLENGES.length)) {
            goTo('levels', { replace: true });
            return null;
        }
        if (!levelUnlocked(index, solvedLevels())) {
            showToast('That level is still locked');
            goTo('levels', { replace: true });
            return null;
        }
        loadChallenge(index);

        let resultsTimer = null;
        const card = document.createElement('div');
        card.className = 'absolute inset-0 hidden';
        layer.appendChild(card);
        const hideResults = () => {
            card.classList.add('hidden');
            card.replaceChildren();
        };
        const onSolved = e => {
            clearTimeout(resultsTimer);
            resultsTimer = setTimeout(() => {
                if (!state.challenge || !state.challenge.solved) return; // retried in the meantime
                card.innerHTML = resultsCard(e.detail);
                card.classList.remove('hidden');
                drawIcons();
                card.querySelectorAll('[data-dismiss]').forEach(el => el.addEventListener('click', hideResults));
                card.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', () => {
                    const act = btn.dataset.act;
                    hideResults();
                    if (act === 'next') goTo(`play/${index + 2}`, { replace: true });
                    else if (act === 'replay') loadChallenge(index);
                    else goTo('levels');
                }));
            }, RESULTS_DELAY_MS);
        };
        const onReset = () => {
            clearTimeout(resultsTimer);
            hideResults();
        };
        window.addEventListener('gravity-sketch:level-solved', onSolved);
        window.addEventListener('gravity-sketch:level-reset', onReset);
        return () => {
            clearTimeout(resultsTimer);
            window.removeEventListener('gravity-sketch:level-solved', onSolved);
            window.removeEventListener('gravity-sketch:level-reset', onReset);
            clearCanvas(true); // also leaves the challenge
        };
    }
};

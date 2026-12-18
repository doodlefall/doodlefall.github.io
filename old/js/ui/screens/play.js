// Playing a campaign level (#play/<n>, counted from 1), and the results card when it is solved.
import { loadChallenge } from '../../challenges/challenge.js';
import { CHALLENGES } from '../../challenges/levels.js';
import { levelUnlocked, packOf, packTitle, starsToOpen } from '../../challenges/packs.js';
import { formatTime } from '../../challenges/scoring.js';
import { playUiSound } from '../../audio/audio.js';
import { state } from '../../core/state.js';
import { clearCanvas } from '../../scene/editing.js';
import { goTo } from '../screens.js';
import { showToast } from '../toast.js';
import { BTN, BTN_PRIMARY, BTN_SMALL, drawIcons, escapeHtml, icon } from './kit.js';

const RESULTS_DELAY_MS = 1100; // let the celebration play first

function breakdownRow(label, detail, points, cls = 'text-zinc-300') {
    return `<div class="flex items-center justify-between gap-3 text-xs">
        <span class="${cls}">${label}${detail ? ` <span class="text-zinc-500">${detail}</span>` : ''}</span>
        <span class="font-mono-code ${points > 0 ? 'text-white' : 'text-zinc-600'}">+${points.toLocaleString('en-US')}</span>
    </div>`;
}

// One star of the three: earned ones pop in one after another
function resultStar(earned, i, why) {
    return `<div class="flex flex-col items-center gap-1 w-20">
        <span class="text-4xl leading-none ${earned ? 'text-amber-300 drop-shadow-[0_0_12px_rgba(250,204,21,0.7)] star-pop' : 'text-zinc-700'}"
            style="animation-delay:${0.25 + i * 0.28}s">★</span>
        <span class="text-[10px] leading-tight text-center ${earned ? 'text-zinc-300' : 'text-zinc-600'}">${why}</span>
    </div>`;
}

// The results card after a solve. kicker: the small line above the title; actions: the buttons
// (data-act="..."), above Look at my solution
export function resultsCard(detail, { kicker, title, actions }) {
    const { run, score, time, record, newBest, withSolution } = detail;
    const spare = Math.max(0, run.maxPieces - run.used);
    let pickupWhy = 'No pickups';
    if (run.pickupsTotal === 1) pickupWhy = 'Star pickup';
    else if (run.pickupsTotal > 1) pickupWhy = `All ${run.pickupsTotal} pickups`;
    return `
    <div class="absolute inset-0 bg-black/45 backdrop-blur-[2px] pointer-events-auto" data-dismiss></div>
    <div class="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
        <div class="pointer-events-auto glass-panel rounded-3xl w-[min(400px,100%)] max-h-[94vh] overflow-y-auto no-scrollbar p-6 [@media(max-height:520px)]:p-4 flex flex-col items-center gap-4 [@media(max-height:520px)]:gap-2.5 text-center screen-pop">
            <div class="flex flex-col gap-1">
                <span class="text-xs font-semibold uppercase tracking-wider text-emerald-300">${kicker}${withSolution ? ' with the solution' : ''}</span>
                <h2 class="text-2xl font-bold text-white">${escapeHtml(title)}</h2>
            </div>
            ${withSolution ? `<p class="text-sm text-zinc-300">No stars or score when the solution does it. Restart and solve it your own way to earn them.</p>` : `
            <div class="flex items-start justify-center gap-1">
                ${resultStar(true, 0, 'Solved')}
                ${resultStar(score.metPar, 1, `Par: ${run.par} piece${run.par === 1 ? '' : 's'}`)}
                ${resultStar(score.allPickups, 2, pickupWhy)}
            </div>
            <div class="w-full flex flex-col gap-1.5 p-3 rounded-2xl bg-white/[0.03] border border-white/5">
                ${breakdownRow('Solved', '', score.parts.solve)}
                ${breakdownRow('Pieces left', `${spare} × 250`, score.parts.pieces)}
                ${breakdownRow('Star pickups', `${run.pickupsTaken}/${run.pickupsTotal} × 300`, score.parts.pickups)}
                ${breakdownRow('Time bonus', formatTime(time), score.parts.time)}
                <div class="flex items-center justify-between gap-3 pt-1.5 mt-0.5 border-t border-white/10">
                    <span class="text-sm font-semibold text-white">Score</span>
                    <span class="flex items-center gap-2">
                        ${newBest ? '<span class="px-1.5 py-0.5 rounded-md bg-amber-400/20 text-[10px] font-bold uppercase tracking-wider text-amber-200">New best</span>' : ''}
                        <span class="text-lg font-bold font-mono-code text-white">${score.points.toLocaleString('en-US')}</span>
                    </span>
                </div>
                ${record && !newBest ? `<div class="text-[11px] text-right text-zinc-500">Best: ${record.best.toLocaleString('en-US')}</div>` : ''}
            </div>`}
            <div class="flex flex-col gap-2.5 w-full">
                ${actions}
                <button data-dismiss class="${BTN_SMALL} self-center bg-transparent text-zinc-400">Look at my solution</button>
            </div>
        </div>
    </div>`;
}

// Shows a results card a moment after each solve, and hides it when the level is retried.
// render(detail) -> the card; onAct(act, detail) for its buttons. Returns the cleanup.
export function showResultsOnSolve(layer, render, onAct) {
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
            card.innerHTML = render(e.detail);
            card.classList.remove('hidden');
            const stars = card.querySelectorAll('.star-pop').length;
            ['C5', 'E5', 'G5'].slice(0, stars).forEach((note, i) => {
                setTimeout(() => playUiSound('star', note), 250 + i * 280); // with each star's pop
            });
            drawIcons();
            card.querySelectorAll('[data-dismiss]').forEach(el => el.addEventListener('click', hideResults));
            card.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', () => {
                hideResults();
                onAct(btn.dataset.act, e.detail);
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
    };
}

function campaignActions(index) {
    const next = index + 1;
    const hasNext = next < CHALLENGES.length;
    let nextButton = '';
    if (hasNext && levelUnlocked(next)) {
        nextButton = `<button data-act="next" class="${BTN_PRIMARY}">Next level${icon('arrow-right', 'w-5 h-5')}</button>`;
    } else if (hasNext) {
        nextButton = `<p class="text-xs text-center text-zinc-400">Earn <span class="text-amber-300">★</span> ${starsToOpen(packOf(next))} in total to open ${escapeHtml(packTitle(packOf(next)))}.</p>`;
    } else {
        nextButton = '<p class="text-sm text-center text-amber-200">That was the last level. Well played!</p>';
    }
    return `${nextButton}
        <div class="grid grid-cols-2 gap-2.5">
            <button data-act="replay" class="${BTN}">${icon('rotate-ccw', 'w-4 h-4')}Replay</button>
            <button data-act="levels" class="${BTN}">${icon('layout-grid', 'w-4 h-4')}Levels</button>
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
        if (!levelUnlocked(index)) {
            showToast('That level is still locked');
            goTo('levels', { replace: true });
            return null;
        }
        loadChallenge(index);
        const stopResults = showResultsOnSolve(
            layer,
            detail => resultsCard(detail, {
                kicker: `Level ${index + 1} solved`,
                title: CHALLENGES[index].title,
                actions: campaignActions(index)
            }),
            act => {
                if (act === 'next') goTo(`play/${index + 2}`, { replace: true });
                else if (act === 'replay') loadChallenge(index);
                else goTo('levels');
            }
        );
        return () => {
            stopResults();
            clearCanvas(true); // also leaves the challenge
        };
    }
};

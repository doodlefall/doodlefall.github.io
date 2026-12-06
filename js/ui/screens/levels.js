// The level select: levels grouped in packs, with what is solved and what is still locked.
import { solvedLevels } from '../../challenges/challenge.js';
import { CHALLENGES } from '../../challenges/levels.js';
import {
    SOLVES_TO_UNLOCK, packCount, packLevels, packTitle, packUnlocked, solvedInPack
} from '../../challenges/packs.js';
import { startMenuDemo, stopMenuDemo } from '../../scene/demo.js';
import { goTo } from '../screens.js';
import { BTN_SMALL, difficultyStars, drawIcons, escapeHtml, icon } from './kit.js';

function levelCard(i, solved, open) {
    const level = CHALLENGES[i];
    const done = solved.has(i);
    if (!open) {
        return `<div class="relative flex flex-col gap-2 p-3 rounded-2xl bg-white/[0.02] border border-white/5 text-zinc-600 min-h-[92px]">
            <span class="text-xs font-mono-code">${String(i + 1).padStart(2, '0')}</span>
            <span class="flex-1 flex items-center justify-center">${icon('lock', 'w-5 h-5')}</span>
        </div>`;
    }
    return `<button data-level="${i + 1}" class="group relative flex flex-col gap-1.5 p-3 rounded-2xl text-left min-h-[92px] cursor-pointer transition-all active:scale-[0.97]
        ${done ? 'bg-emerald-500/10 border border-emerald-400/30 hover:border-emerald-300/60' : 'bg-white/5 border border-white/10 hover:border-indigo-400/50 hover:bg-white/10'}">
        <span class="flex items-center justify-between">
            <span class="text-xs font-mono-code ${done ? 'text-emerald-300' : 'text-zinc-400'}">${String(i + 1).padStart(2, '0')}</span>
            ${done ? icon('circle-check', 'w-4 h-4 text-emerald-400') : ''}
        </span>
        <span class="text-sm font-semibold text-white leading-tight">${escapeHtml(level.title)}</span>
        ${difficultyStars(level.difficulty || 1, 'text-[11px] tracking-tight mt-auto')}
    </button>`;
}

function packSection(pack, solved) {
    const open = packUnlocked(pack, solved);
    const done = solvedInPack(pack, solved);
    const levels = packLevels(pack);
    const lockNote = open ? '' : `<span class="text-[11px] text-zinc-500">Solve ${SOLVES_TO_UNLOCK} in ${escapeHtml(packTitle(pack - 1))} to open</span>`;
    return `<section class="flex flex-col gap-2.5">
        <header class="flex items-center justify-between gap-3">
            <h2 class="flex items-center gap-2 text-sm font-semibold ${open ? 'text-zinc-100' : 'text-zinc-500'}">
                ${icon(open ? 'package-open' : 'package', `w-4 h-4 ${open ? 'text-indigo-300' : ''}`)}${escapeHtml(packTitle(pack))}
            </h2>
            ${open ? `<span class="text-[11px] font-mono-code text-zinc-400">${done}/${levels.length}</span>` : lockNote}
        </header>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">${levels.map(i => levelCard(i, solved, open)).join('')}</div>
    </section>`;
}

export const levelsScreen = {
    mode: 'menu',
    blocksWorld: true,
    menuDemo: true,
    mount(layer) {
        startMenuDemo();
        const solved = solvedLevels();
        const packs = [];
        for (let p = 0; p < packCount(); p++) packs.push(packSection(p, solved));
        const root = document.createElement('div');
        root.className = 'absolute inset-0 flex items-center justify-center p-4 pointer-events-auto';
        root.innerHTML = `
        <div class="glass-panel rounded-3xl w-[min(760px,100%)] max-h-[94vh] flex flex-col screen-enter">
            <header class="flex items-center gap-3 px-5 pt-5 pb-3">
                <button data-back class="${BTN_SMALL}" title="Main menu">${icon('arrow-left', 'w-4 h-4')}</button>
                <h1 class="flex-1 text-lg font-semibold text-white">Choose a level</h1>
                <span class="flex items-center gap-1.5 text-xs text-zinc-300">
                    ${icon('trophy', 'w-3.5 h-3.5 text-amber-400')}<strong class="text-white">${solved.size}</strong>/${CHALLENGES.length}
                </span>
            </header>
            <div class="flex flex-col gap-5 px-5 pb-5 overflow-y-auto no-scrollbar">${packs.join('')}</div>
        </div>`;
        layer.appendChild(root);
        drawIcons();
        root.querySelector('[data-back]').addEventListener('click', () => goTo('menu'));
        root.querySelectorAll('[data-level]').forEach(btn => btn.addEventListener('click', () => goTo(`play/${btn.dataset.level}`)));
        return next => {
            if (!next || !next.menuDemo) stopMenuDemo();
        };
    }
};

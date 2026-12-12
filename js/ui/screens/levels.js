// The level select: levels grouped in packs, with the stars and best score of each and what is still locked.
// On localhost its Edit switch opens levels in the level editor instead, locked ones too.
import { CHALLENGES } from '../../challenges/levels.js';
import { isDevHost } from '../../editor/level-file.js';
import {
    levelUnlocked, packCount, packLevels, packStars, packTitle, packUnlocked, starsToOpen
} from '../../challenges/packs.js';
import { levelRecord, loadProgress, totalStars } from '../../challenges/progress.js';
import { startMenuDemo, stopMenuDemo } from '../../scene/demo.js';
import { goTo } from '../screens.js';
import { BTN_SMALL, difficultyStars, drawIcons, escapeHtml, icon } from './kit.js';

// Earned stars: filled gold, the rest dim
export function earnedStars(n, cls = 'text-base') {
    return `<span class="${cls} tracking-tight leading-none"><span class="text-amber-300 drop-shadow-[0_0_6px_rgba(250,204,21,0.5)]">${'★'.repeat(n)}</span><span class="text-zinc-700">${'★'.repeat(3 - n)}</span></span>`;
}

const EDIT_KEY = 'gravity_sketch_edit_levels'; // the Edit switch, for this tab only
let editing = false;

function editCard(i) {
    const level = CHALLENGES[i];
    return `<button data-edit="${escapeHtml(level.id)}" class="group relative flex flex-col gap-1.5 p-3 rounded-2xl text-left min-h-[104px] cursor-pointer transition-all active:scale-[0.97] bg-amber-400/5 border border-dashed border-amber-300/40 hover:border-amber-200/80 hover:bg-amber-400/10">
        <span class="flex items-center justify-between gap-2">
            <span class="text-xs font-mono-code text-amber-200">${String(i + 1).padStart(2, '0')}</span>
            ${difficultyStars(level.difficulty || 1, 'text-[9px] tracking-tighter opacity-70')}
        </span>
        <span class="text-sm font-semibold text-white leading-tight">${escapeHtml(level.title)}</span>
        <span class="mt-auto flex items-center gap-1 text-[10px] text-amber-200/80">${icon('pencil-ruler', 'w-3 h-3')}${escapeHtml(level.id)}.json</span>
    </button>`;
}

function levelCard(i, progress) {
    if (editing) return editCard(i);
    const level = CHALLENGES[i];
    const record = levelRecord(i, progress);
    if (!levelUnlocked(i, progress)) {
        return `<div class="relative flex flex-col gap-2 p-3 rounded-2xl bg-white/[0.02] border border-white/5 text-zinc-600 min-h-[104px]">
            <span class="text-xs font-mono-code">${String(i + 1).padStart(2, '0')}</span>
            <span class="flex-1 flex items-center justify-center">${icon('lock', 'w-5 h-5')}</span>
        </div>`;
    }
    const perfect = record && record.stars === 3;
    const look = perfect
        ? 'bg-amber-400/10 border border-amber-300/40 hover:border-amber-200/70'
        : record
            ? 'bg-emerald-500/10 border border-emerald-400/30 hover:border-emerald-300/60'
            : 'bg-white/5 border border-white/10 hover:border-indigo-400/50 hover:bg-white/10';
    return `<button data-level="${i + 1}" class="group relative flex flex-col gap-1.5 p-3 rounded-2xl text-left min-h-[104px] cursor-pointer transition-all active:scale-[0.97] ${look}">
        <span class="flex items-center justify-between gap-2">
            <span class="text-xs font-mono-code ${record ? 'text-emerald-300' : 'text-zinc-400'}">${String(i + 1).padStart(2, '0')}</span>
            ${difficultyStars(level.difficulty || 1, 'text-[9px] tracking-tighter opacity-70')}
        </span>
        <span class="text-sm font-semibold text-white leading-tight">${escapeHtml(level.title)}</span>
        <span class="mt-auto flex items-end justify-between gap-1">
            ${earnedStars(record ? record.stars : 0)}
            ${record && record.best ? `<span class="text-[10px] font-mono-code text-zinc-400">${record.best.toLocaleString('en-US')}</span>` : ''}
        </span>
    </button>`;
}

function packSection(pack, progress) {
    const open = packUnlocked(pack, progress);
    const levels = packLevels(pack);
    const need = starsToOpen(pack);
    const status = open
        ? `<span class="text-[11px] font-mono-code text-zinc-400"><span class="text-amber-300">★</span> ${packStars(pack, progress)}/${levels.length * 3}</span>`
        : `<span class="text-[11px] text-zinc-500">Earn <span class="text-amber-300">★</span> ${need} to open</span>`;
    return `<section class="flex flex-col gap-2.5">
        <header class="flex items-center justify-between gap-3">
            <h2 class="flex items-center gap-2 text-sm font-semibold ${open ? 'text-zinc-100' : 'text-zinc-500'}">
                ${icon(open ? 'package-open' : 'package', `w-4 h-4 ${open ? 'text-indigo-300' : ''}`)}${escapeHtml(packTitle(pack))}
            </h2>
            ${status}
        </header>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">${levels.map(i => levelCard(i, progress)).join('')}</div>
    </section>`;
}

export const levelsScreen = {
    mode: 'menu',
    blocksWorld: true,
    menuDemo: true,
    mount(layer) {
        startMenuDemo();
        const progress = loadProgress();
        const dev = isDevHost();
        editing = dev && sessionStorage.getItem(EDIT_KEY) === '1';
        const packsHtml = () => {
            const packs = [];
            for (let p = 0; p < packCount(); p++) packs.push(packSection(p, progress));
            return packs.join('');
        };
        const editSwitch = dev
            ? `<button data-edit-switch class="${BTN_SMALL}" title="Open levels in the level editor; changes are saved to levels/">${icon('pencil-ruler', 'w-4 h-4')}<span>Edit</span></button>`
            : '';
        const root = document.createElement('div');
        root.className = 'absolute inset-0 flex items-center justify-center p-4 pointer-events-auto';
        root.innerHTML = `
        <div class="glass-panel rounded-3xl w-[min(800px,100%)] max-h-[94vh] flex flex-col screen-enter">
            <header class="flex items-center gap-3 px-5 pt-5 pb-3">
                <button data-back class="${BTN_SMALL}" title="Main menu">${icon('arrow-left', 'w-4 h-4')}</button>
                <h1 class="flex-1 text-lg font-semibold text-white">Choose a level</h1>
                ${editSwitch}
                <span class="flex items-center gap-1.5 text-sm text-zinc-300">
                    <span class="text-amber-300">★</span><strong class="text-white">${totalStars(progress)}</strong>/${CHALLENGES.length * 3}
                </span>
            </header>
            <div data-packs class="flex flex-col gap-5 px-5 pb-5 overflow-y-auto no-scrollbar"></div>
        </div>`;
        layer.appendChild(root);
        const packs = root.querySelector('[data-packs]');
        const show = () => {
            packs.innerHTML = packsHtml();
            const toggle = root.querySelector('[data-edit-switch]');
            if (toggle) {
                toggle.classList.toggle('ring-1', editing);
                toggle.classList.toggle('ring-amber-300/70', editing);
                toggle.classList.toggle('text-amber-200', editing);
                toggle.setAttribute('aria-pressed', String(editing));
            }
            drawIcons();
            packs.querySelectorAll('[data-level]').forEach(btn => btn.addEventListener('click', () => goTo(`play/${btn.dataset.level}`)));
            packs.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => goTo(`editor/game:${btn.dataset.edit}`)));
        };
        show();
        root.querySelector('[data-back]').addEventListener('click', () => goTo('menu'));
        const toggle = root.querySelector('[data-edit-switch]');
        if (toggle) {
            toggle.addEventListener('click', () => {
                editing = !editing;
                sessionStorage.setItem(EDIT_KEY, editing ? '1' : '0');
                show();
            });
        }
        return next => {
            if (!next || !next.menuDemo) stopMenuDemo();
        };
    }
};

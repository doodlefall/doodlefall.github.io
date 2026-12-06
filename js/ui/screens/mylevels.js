// My Levels (#mylevels): the levels made in the editor, with play, edit, share, duplicate, download and
// delete, plus importing a level file.
import { levelProblems, sanitizeLevelDef } from '../../editor/level.js';
import { levelPreviewCanvas } from '../../editor/preview.js';
import { encodeLevel, levelFileName, shareUrl } from '../../editor/share.js';
import { deleteLevel, getLevel, isTested, levelList, newLevelId, saveLevel } from '../../editor/store.js';
import { startMenuDemo, stopMenuDemo } from '../../scene/demo.js';
import { goTo } from '../screens.js';
import { showToast } from '../toast.js';
import { earnedStars } from './levels.js';
import { openLevelPlay } from './custom-play.js';
import { BTN_SMALL, drawIcons, escapeHtml, icon } from './kit.js';

const ICON_BTN = 'flex items-center justify-center w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 text-zinc-300 '
    + 'hover:text-white transition-all active:scale-95 cursor-pointer';

function editedOn(time) {
    return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function levelCard(entry) {
    const L = entry.def.level;
    const tested = isTested(entry);
    const playable = levelProblems(entry.def).length === 0;
    const pickups = (L.pickups || []).length;
    const facts = [
        `${L.pieces} piece${L.pieces === 1 ? '' : 's'}`,
        `par ${L.par}`,
        pickups ? `${pickups} pickup${pickups === 1 ? '' : 's'}` : '',
        `edited ${editedOn(entry.updated)}`
    ].filter(Boolean).join(' · ');
    const badge = tested
        ? `<span class="flex items-center gap-1 text-[10px] font-semibold text-emerald-300" title="This version has been solved in a play-test">${icon('badge-check', 'w-3 h-3')}Tested</span>`
        : `<span class="text-[10px] font-semibold text-zinc-500" title="Not solved in a play-test since the last change">Not tested</span>`;
    return `<article data-id="${escapeHtml(entry.id)}" class="flex flex-col gap-2 p-2.5 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-indigo-400/40 transition-colors">
        <button data-act="play" class="relative group cursor-pointer" title="Play">
            <span data-preview></span>
            <span class="absolute inset-0 flex items-center justify-center rounded-xl bg-black/0 group-hover:bg-black/35 transition-colors">
                ${icon('play', 'w-8 h-8 text-white fill-current opacity-0 group-hover:opacity-90 transition-opacity')}
            </span>
        </button>
        <div class="flex items-start justify-between gap-2 px-0.5">
            <div class="flex flex-col min-w-0">
                <h3 class="text-sm font-semibold text-white truncate">${escapeHtml(L.title)}</h3>
                <span class="text-[11px] text-zinc-500 truncate">${facts}</span>
            </div>
            <div class="flex flex-col items-end gap-1 shrink-0">
                ${badge}
                ${entry.best ? earnedStars(entry.best.stars, 'text-xs') : ''}
            </div>
        </div>
        <div class="flex items-center gap-1">
            <button data-act="play" class="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-semibold cursor-pointer transition-all active:scale-95 ${playable ? 'bg-indigo-500/80 hover:bg-indigo-500 text-white' : 'bg-white/5 text-zinc-500'}">
                ${icon('play', 'w-3.5 h-3.5')}Play
            </button>
            <button data-act="edit" class="${ICON_BTN}" title="Edit">${icon('pencil-ruler', 'w-4 h-4')}</button>
            <button data-act="share" class="${ICON_BTN}" title="Copy a share link">${icon('share-2', 'w-4 h-4')}</button>
            <button data-act="duplicate" class="${ICON_BTN}" title="Duplicate">${icon('copy', 'w-4 h-4')}</button>
            <button data-act="download" class="${ICON_BTN}" title="Download as a file">${icon('download', 'w-4 h-4')}</button>
            <button data-act="delete" class="${ICON_BTN} hover:bg-rose-500/25 hover:text-rose-300" title="Delete">${icon('trash-2', 'w-4 h-4')}</button>
        </div>
    </article>`;
}

const EMPTY = `<div class="flex flex-col items-center gap-3 py-12 text-center">
    ${icon('folder-heart', 'w-10 h-10 text-zinc-600')}
    <p class="text-sm text-zinc-300">No levels yet.</p>
    <p class="text-xs text-zinc-500 max-w-xs">Build one in the Level Editor, or import a level file someone sent you.</p>
</div>`;

// Copy a share link for a level; asks first if this version was never solved in a play-test
export async function shareLevel(entry) {
    if (!isTested(entry) && !confirm("This version hasn't been solved in a play-test yet, so it may not be possible. Share it anyway?")) {
        return;
    }
    const url = shareUrl(await encodeLevel(entry.def));
    try {
        await navigator.clipboard.writeText(url);
        showToast('Share link copied. Anyone who opens it can play the level.');
    } catch (e) {
        prompt('Copy this link to share the level:', url);
    }
}

function downloadLevel(entry) {
    const blob = new Blob([JSON.stringify(entry.def)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = levelFileName(entry.def);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// A level file: kept as a new level. Returns its title, or null with a toast saying why not.
export function importLevelText(text) {
    let raw = null;
    try {
        raw = JSON.parse(text);
    } catch (e) {
        showToast("That file isn't a Gravity Sketch level");
        return null;
    }
    const def = sanitizeLevelDef(raw);
    if (!def) {
        showToast(raw && Array.isArray(raw.bodies)
            ? "That's a sandbox scene, not a level. Load it in the sandbox instead."
            : "That file isn't a Gravity Sketch level");
        return null;
    }
    if (!saveLevel(newLevelId(), def)) {
        showToast("Couldn't save: this browser's storage is full");
        return null;
    }
    return def.level.title;
}

export const myLevelsScreen = {
    mode: 'menu',
    blocksWorld: true,
    menuDemo: true,
    mount(layer) {
        startMenuDemo();
        const root = document.createElement('div');
        root.className = 'absolute inset-0 flex items-center justify-center p-4 pointer-events-auto';
        root.innerHTML = `
        <div class="glass-panel rounded-3xl w-[min(920px,100%)] max-h-[94vh] flex flex-col screen-enter">
            <header class="flex items-center gap-2 px-5 pt-5 pb-3">
                <button data-back class="${BTN_SMALL}" title="Main menu">${icon('arrow-left', 'w-4 h-4')}</button>
                <h1 class="flex-1 text-lg font-semibold text-white">My Levels <span data-count class="text-sm font-normal text-zinc-500"></span></h1>
                <button data-import class="${BTN_SMALL}" title="Import a level file">${icon('upload', 'w-4 h-4')}<span class="hidden sm:inline">Import</span></button>
                <button data-new class="${BTN_SMALL} bg-indigo-500/80 hover:bg-indigo-500 text-white">${icon('plus', 'w-4 h-4')}New level</button>
                <input data-file type="file" accept=".json,application/json" class="hidden">
            </header>
            <div data-list class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-5 pb-5 overflow-y-auto no-scrollbar"></div>
        </div>`;
        layer.appendChild(root);
        const list = root.querySelector('[data-list]');

        const render = () => {
            const entries = levelList();
            root.querySelector('[data-count]').textContent = entries.length ? `(${entries.length})` : '';
            list.innerHTML = entries.length ? entries.map(levelCard).join('') : EMPTY;
            list.classList.toggle('sm:grid-cols-2', entries.length > 0);
            list.classList.toggle('lg:grid-cols-3', entries.length > 0);
            entries.forEach(entry => {
                const card = list.querySelector(`[data-id="${CSS.escape(entry.id)}"]`);
                card.querySelector('[data-preview]').replaceWith(levelPreviewCanvas(entry.def));
            });
            drawIcons();
        };

        list.addEventListener('click', e => {
            const btn = e.target.closest('[data-act]');
            const card = e.target.closest('[data-id]');
            if (!btn || !card) return;
            const entry = getLevel(card.dataset.id);
            if (!entry) return;
            const act = btn.dataset.act;
            if (act === 'play') {
                const problems = levelProblems(entry.def);
                if (problems.length > 0) showToast(`Not playable yet: ${problems.join(', ').toLowerCase()}. Edit it first.`);
                else openLevelPlay(`mine/${entry.id}`);
            } else if (act === 'edit') goTo(`editor/${entry.id}`);
            else if (act === 'share') shareLevel(entry);
            else if (act === 'download') downloadLevel(entry);
            else if (act === 'duplicate') {
                const def = JSON.parse(JSON.stringify(entry.def));
                def.level.title = `${def.level.title} (copy)`.slice(0, 40);
                if (saveLevel(newLevelId(), def)) {
                    showToast('Level duplicated');
                    render();
                }
            } else if (act === 'delete') {
                if (!confirm(`Delete "${entry.def.level.title}"? This cannot be undone.`)) return;
                deleteLevel(entry.id);
                showToast('Level deleted');
                render();
            }
        });
        root.querySelector('[data-back]').addEventListener('click', () => goTo('menu'));
        root.querySelector('[data-new]').addEventListener('click', () => goTo('editor/new'));
        const file = root.querySelector('[data-file]');
        root.querySelector('[data-import]').addEventListener('click', () => file.click());
        file.addEventListener('change', async () => {
            const f = file.files && file.files[0];
            file.value = '';
            if (!f) return;
            const title = importLevelText(await f.text());
            if (title) {
                showToast(`Imported "${title}"`);
                render();
            }
        });

        render();
        return next => {
            if (!next || !next.menuDemo) stopMenuDemo();
        };
    }
};

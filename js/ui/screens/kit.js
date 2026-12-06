// Shared look for the menu screens: buttons, panels and icons in the app's neon glass style.

export const BTN_PRIMARY = 'group relative flex items-center justify-center gap-2.5 w-full px-5 py-3.5 rounded-2xl '
    + 'bg-gradient-to-r from-indigo-500 to-fuchsia-500 hover:from-indigo-400 hover:to-fuchsia-400 text-white '
    + 'text-base font-semibold shadow-lg shadow-indigo-500/30 transition-all active:scale-[0.98] cursor-pointer';
export const BTN = 'group relative flex items-center justify-center gap-2.5 w-full px-5 py-3 rounded-2xl bg-zinc-900/80 '
    + 'hover:bg-zinc-800/90 backdrop-blur border border-white/10 hover:border-indigo-400/40 text-zinc-100 text-sm font-semibold '
    + 'transition-all active:scale-[0.98] cursor-pointer';
export const BTN_DISABLED = 'relative flex items-center justify-center gap-2.5 w-full px-5 py-3 rounded-2xl bg-zinc-900/60 '
    + 'border border-white/5 text-zinc-500 text-sm font-semibold cursor-not-allowed';
export const BTN_SMALL = 'flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/15 '
    + 'text-zinc-200 text-xs font-semibold transition-all active:scale-95 cursor-pointer';

export function icon(name, cls = 'w-4 h-4') {
    return `<i data-lucide="${name}" class="${cls}"></i>`;
}

export function drawIcons() {
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

export function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function difficultyStars(d, cls = '') {
    return `<span class="${cls}"><span class="text-amber-300">${'★'.repeat(d)}</span><span class="text-zinc-600">${'★'.repeat(5 - d)}</span></span>`;
}

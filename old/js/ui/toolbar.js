// The tool bar: down the left side, or a row under the top bar on a narrow screen. A phone or a short window
// has no room for every tool, so the ones needed least move into a "more" menu at its end (see overflow.js).
import { state } from '../core/state.js';
import { overflowBar, onScreen, screenSize } from './overflow.js';

const GAP = 8; // px between the bar and its menu, and between the menu and the screen's edge
const ONE_COLUMN = 8; // more tools than this in the menu and it shows them two abreast

let bar = null;
let moreBtn = null;
let menu = null;

// The menu opens beside the bar: to the right of an upright bar, under a lying one, and always on the screen
function placeMenu() {
    const upright = getComputedStyle(bar).flexDirection === 'column';
    const b = bar.getBoundingClientRect();
    const screen = screenSize();
    const shown = [...menu.children].filter(el => getComputedStyle(el).display !== 'none').length;
    menu.classList.toggle('two-abreast', shown > ONE_COLUMN);
    const room = upright ? screen.height - 2 * GAP : screen.height - b.bottom - 2 * GAP;
    menu.style.maxHeight = `${Math.max(120, Math.round(room))}px`;
    const m = menu.getBoundingClientRect();
    const left = upright ? b.right + GAP : b.right - m.width;
    const top = upright ? b.bottom - m.height : b.bottom + GAP;
    menu.style.left = `${Math.round(Math.max(GAP, Math.min(left, screen.width - m.width - GAP)))}px`;
    menu.style.top = `${Math.round(Math.max(GAP, Math.min(top, screen.height - m.height - GAP)))}px`;
}

// When the tool in use sits in the menu, the "more" button shows it: that tool's icon, lit like a picked tool,
// with the dots small in the corner. Called whenever the tool or the bar's layout changes.
export function showPickedTool() {
    if (!menu) return;
    const picked = menu.querySelector(`[data-tool="${state.activeTool}"]`);
    const old = moreBtn.querySelector('.picked-icon');
    if (old) old.remove();
    moreBtn.classList.toggle('holds-picked', !!picked);
    const icon = picked && picked.querySelector('svg');
    if (!icon) return;
    const copy = icon.cloneNode(true);
    copy.classList.add('picked-icon');
    moreBtn.prepend(copy);
}

export function initToolbar() {
    bar = document.getElementById('leftToolbar');
    if (!bar || menu) return;
    moreBtn = document.getElementById('leftToolbarMoreBtn');
    menu = document.getElementById('leftToolbarMenu');
    overflowBar({
        bar,
        // nothing overflows inside the bar, and the bar itself ends on the screen (see onScreen)
        fits: () => bar.scrollWidth <= bar.clientWidth + 1 && bar.scrollHeight <= bar.clientHeight + 1 && onScreen(bar),
        moreWrap: document.getElementById('leftToolbarMoreWrap'),
        moreBtn,
        menu,
        shown: 'open',
        place: placeMenu,
        onLayout: showPickedTool
    });
}

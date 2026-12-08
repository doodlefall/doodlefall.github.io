// The top bar spans the page: a half on each side of the round gravity button in the middle. When a half's
// buttons don't fit, the least needed ones move into a "more" menu at the right end (see overflow.js).
import { overflowBar } from './overflow.js';

let overflow = null;

// Put everything back in the bar, then move out what doesn't fit
export function layoutTopBar() {
    if (overflow) overflow.layout();
}

export function initTopBar() {
    const bar = document.getElementById('topBar');
    if (!bar || overflow) return;
    const halves = [document.getElementById('topBarLeft'), document.getElementById('topBarRight')];
    const moreBtn = document.getElementById('topBarMoreBtn');
    const menu = document.getElementById('topBarMenu');
    overflow = overflowBar({
        bar,
        fits: () => halves.every(h => h.scrollWidth <= h.clientWidth + 1),
        moreWrap: document.getElementById('topBarMoreWrap'),
        moreBtn,
        menu,
        // the menu hangs under the button, their right edges in line
        place() {
            const r = moreBtn.getBoundingClientRect();
            menu.style.top = `${Math.round(r.bottom + 8)}px`;
            menu.style.right = `${Math.round(window.innerWidth - r.right)}px`;
        }
    });
}

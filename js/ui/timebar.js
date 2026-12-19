// The time controls (hold to rewind, the last 10 seconds to scrub through, slow-motion replay, resume) sit in a row
// that the top bar's Time button opens just below it. The button is lit while there is a past to go back to (gravity
// on and a few snapshots taken, toys/rewind.js); without one the row closes. Rewinding (R held) opens it by itself.
import { showToast } from './toast.js';

const GAP = 8; // px between the top bar and the row, and between the row and the screen's edge

let btn = null;
let row = null;
let open = false;
let available = false;

// Under the Time button, its right edge lined up with the button's; under the top bar's "more" button while the
// Time button sits in that menu
function place() {
    const menu = document.getElementById('topBarMenu');
    const anchor = menu && menu.contains(btn) ? document.getElementById('topBarMoreBtn') : btn;
    const bar = document.getElementById('topBar').getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    const left = Math.min(a.right - r.width, window.innerWidth - r.width - GAP);
    const top = Math.round(bar.bottom + GAP);
    row.style.left = `${Math.round(Math.max(GAP, left))}px`;
    row.style.top = `${top}px`;
    document.body.style.setProperty('--time-row-bottom', `${top + Math.round(r.height)}px`);
}

function show() {
    const on = open && available;
    row.classList.toggle('hidden', !on);
    row.classList.toggle('flex', on);
    document.body.classList.toggle('time-row-open', on);
    btn.setAttribute('aria-expanded', String(on));
    btn.classList.toggle('text-sky-300', available);
    btn.classList.toggle('text-zinc-500', !available);
    btn.classList.toggle('bg-sky-500/25', on);
    btn.classList.toggle('bg-white/5', !on);
    if (on) place();
}

// Whether there is a past to go back to: the row closes when there isn't
export function setTimeAvailable(on) {
    if (!btn || on === available) return;
    available = on;
    if (!on) open = false;
    show();
}

export function openTimeRow() {
    if (!btn || open) return;
    open = true;
    show();
}

export function initTimeBar() {
    btn = document.getElementById('timeBtn');
    row = document.getElementById('rewindBar');
    if (!btn || !row) return;
    btn.addEventListener('click', () => {
        if (!available) {
            showToast('Turn on gravity: then the last 10 seconds can be rewound here');
            return;
        }
        open = !open;
        show();
    });
    window.addEventListener('resize', () => {
        if (open) show();
    });
    show();
}

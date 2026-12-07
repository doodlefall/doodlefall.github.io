// The top bar spans the page: a half on each side of the round gravity button in the middle. When a half's
// buttons don't fit, the least needed ones move into a "more" menu at the right end (data-overflow on an
// element: lower numbers go first). Elements marked data-overflow-hide (the title, a divider) just disappear.
let bar = null;
let halves = [];
let moreWrap = null;
let moreBtn = null;
let menu = null;
let items = []; // [{ el, marker, order, index }]
let laidOut = false;

function fits() {
    return halves.every(h => h.scrollWidth <= h.clientWidth + 1);
}

function closeMenu() {
    if (menu.classList.contains('hidden')) return;
    menu.classList.add('hidden');
    menu.classList.remove('flex');
    moreBtn.setAttribute('aria-expanded', 'false');
}

function openMenu() {
    const r = moreBtn.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 8)}px`;
    menu.style.right = `${Math.round(window.innerWidth - r.right)}px`;
    menu.classList.remove('hidden');
    menu.classList.add('flex');
    moreBtn.setAttribute('aria-expanded', 'true');
}

// Put everything back in the bar, then move out what doesn't fit, least needed first
export function layoutTopBar() {
    if (!bar) return;
    closeMenu();
    items.forEach(it => {
        it.el.classList.remove('topbar-collapsed');
        if (it.el.parentNode === menu) it.marker.parentNode.insertBefore(it.el, it.marker);
    });
    moreWrap.classList.add('hidden');
    if (getComputedStyle(bar).display === 'none' || fits()) return; // hidden (a level) or everything fits
    moreWrap.classList.remove('hidden');
    const moved = [];
    for (const it of [...items].sort((a, b) => a.order - b.order)) {
        if (fits()) break;
        if (getComputedStyle(it.el).display === 'none') continue; // not shown in this mode anyway
        it.el.classList.add('topbar-collapsed');
        if (!it.hideOnly) moved.push(it);
    }
    moved.sort((a, b) => a.index - b.index).forEach(it => {
        it.el.classList.remove('topbar-collapsed');
        menu.appendChild(it.el);
    });
    // Nothing in the menu that this mode shows: no need for the button
    if (!moved.some(it => getComputedStyle(it.el).display !== 'none')) moreWrap.classList.add('hidden');
}

export function initTopBar() {
    bar = document.getElementById('topBar');
    halves = [document.getElementById('topBarLeft'), document.getElementById('topBarRight')];
    moreWrap = document.getElementById('topBarMoreWrap');
    moreBtn = document.getElementById('topBarMoreBtn');
    menu = document.getElementById('topBarMenu');
    if (!bar || laidOut) return;
    laidOut = true;
    items = [...bar.querySelectorAll('[data-overflow]')].map((el, index) => {
        const marker = document.createComment('topbar');
        el.after(marker);
        return { el, marker, index, order: Number(el.dataset.overflow), hideOnly: el.hasAttribute('data-overflow-hide') };
    });

    moreBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (menu.classList.contains('hidden')) openMenu();
        else closeMenu();
    });
    // A pick in the menu closes it; so does a press anywhere else, Escape, or the bar changing size
    menu.addEventListener('click', e => {
        if (e.target.closest('button')) closeMenu();
    });
    document.addEventListener('pointerdown', e => {
        if (!menu.contains(e.target) && !moreBtn.contains(e.target)) closeMenu();
    }, true);
    window.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeMenu();
    });

    let pending = 0;
    const relayout = () => {
        cancelAnimationFrame(pending);
        pending = requestAnimationFrame(layoutTopBar);
    };
    new ResizeObserver(relayout).observe(bar);
    window.addEventListener('resize', relayout);
    // Each mode shows different buttons (the sandbox's Save and Share, the editor's own set)
    new MutationObserver(relayout).observe(document.body, { attributes: true, attributeFilter: ['data-mode'] });
    layoutTopBar();
}

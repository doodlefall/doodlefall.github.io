// A bar with more buttons than it has room for keeps the ones needed most and moves the rest into a "more"
// menu behind a button at its end. The top bar (topbar.js) and the tool bar (toolbar.js) both work this way.
// In the markup, data-overflow="N" on an element says when it goes (lower numbers go first) and data-label is
// its name in the menu. Elements marked data-overflow-hide (a title, a divider) just disappear instead.
const COLLAPSED = 'overflow-collapsed';

const isShown = el => getComputedStyle(el).display !== 'none';

// The part of the window the page can really be seen in. A phone or foldable browser counts its address bar
// and bottom toolbar into 100vh (and sometimes innerHeight), so a bar sized by CSS alone can run under them.
// documentElement.clientHeight is the height with that browser UI shown: take the smallest of them.
export function screenSize() {
    const root = document.documentElement;
    return {
        width: Math.min(window.innerWidth, root.clientWidth || Infinity),
        height: Math.min(window.innerHeight, root.clientHeight || Infinity)
    };
}

// True when the whole element lies on the screen: a bar whose end is off it hides its last buttons, and its
// "more" button with them, even though nothing overflows inside it
export function onScreen(el) {
    const r = el.getBoundingClientRect();
    const { width, height } = screenSize();
    return r.right <= width + 1 && r.bottom <= height + 1;
}

// bar: the element holding the buttons. fits(): true when nothing in it overflows. moreWrap / moreBtn: the
// "more" button and the element that shows and hides it. menu: where the buttons go. shown: the class that
// displays the open menu. place(): puts the open menu on the screen. arrange(): called before each layout, with
// every button back in the bar, to change which buttons the bar holds (the tool bar's groups). onLayout(): called
// after each layout. Returns { layout, close }.
export function overflowBar({ bar, fits, moreWrap, moreBtn, menu, shown = 'flex', place, arrange, onLayout }) {
    const markers = new WeakMap(); // each button's place in the bar, to go back to from the menu
    const restyled = new MutationObserver(() => relayout());
    let items = [];

    // The buttons the bar holds now, each with a marker just after it
    function scan() {
        items = [...bar.querySelectorAll('[data-overflow]')].map((el, index) => {
            let marker = markers.get(el);
            if (!marker) {
                marker = document.createComment('overflow');
                markers.set(el, marker);
            }
            el.after(marker);
            return { el, marker, index, order: Number(el.dataset.overflow), hideOnly: el.hasAttribute('data-overflow-hide') };
        });
    }

    function close() {
        if (menu.classList.contains('hidden')) return;
        menu.classList.add('hidden');
        menu.classList.remove(shown);
        moreBtn.setAttribute('aria-expanded', 'false');
    }

    function open() {
        menu.classList.remove('hidden');
        menu.classList.add(shown);
        moreBtn.setAttribute('aria-expanded', 'true');
        place();
    }

    // Put everything back in the bar, let arrange() choose what it holds, then move out what doesn't fit, least
    // needed first
    function layout() {
        close();
        items.forEach(it => {
            it.el.classList.remove(COLLAPSED);
            if (it.el.parentNode === menu) it.marker.parentNode.insertBefore(it.el, it.marker);
        });
        moreWrap.classList.add('hidden');
        if (arrange) arrange();
        scan();
        if (isShown(bar) && !fits()) { // a hidden bar (a menu screen, a level) keeps all its buttons
            moreWrap.classList.remove('hidden');
            const moved = [];
            for (const it of [...items].sort((a, b) => a.order - b.order)) {
                if (fits()) break;
                if (!isShown(it.el)) continue; // not shown in this mode anyway
                it.el.classList.add(COLLAPSED);
                if (!it.hideOnly) moved.push(it);
            }
            moved.sort((a, b) => a.index - b.index).forEach(it => {
                it.el.classList.remove(COLLAPSED);
                menu.appendChild(it.el);
            });
            // Nothing in the menu that this mode shows: no need for the button
            if (!moved.some(it => isShown(it.el))) moreWrap.classList.add('hidden');
        }
        if (onLayout) onLayout();
    }

    moreBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (menu.classList.contains('hidden')) open();
        else close();
    });
    // A pick in the menu closes it; so does a press anywhere else, Escape, or the bar changing size
    menu.addEventListener('click', e => {
        if (e.target.closest('button')) close();
    });
    document.addEventListener('pointerdown', e => {
        if (!menu.contains(e.target) && !moreBtn.contains(e.target)) close();
    }, true);
    window.addEventListener('keydown', e => {
        if (e.key === 'Escape') close();
    });

    let pending = 0;
    const relayout = () => {
        cancelAnimationFrame(pending);
        pending = requestAnimationFrame(layout);
    };
    new ResizeObserver(relayout).observe(bar);
    window.addEventListener('resize', relayout);
    // a phone or foldable turned, unfolded, or its browser's toolbars shown or hidden
    window.addEventListener('orientationchange', relayout);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
    // Each mode shows different buttons (the sandbox's Save and Share, the editor's own tools)...
    new MutationObserver(relayout).observe(document.body, { attributes: true, attributeFilter: ['data-mode'] });
    // ...and so does each level, which hides the tools it doesn't allow one by one (wherever arrange() put them)
    bar.querySelectorAll('[data-overflow]').forEach(el => restyled.observe(el, { attributes: true, attributeFilter: ['style'] }));
    layout();
    return { layout, close };
}

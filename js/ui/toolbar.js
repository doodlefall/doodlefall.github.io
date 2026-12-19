// The tool bar: down the left side, or a row under the top bar on a narrow screen.
// Its tools sit in groups (data-group in index.html, GROUPS below): the bar holds one button per group, showing the
// group's last-used tool, and a click on it takes that tool and opens the group's tools beside the bar. A level that
// allows only a few tools (FLAT_MAX or fewer) shows them as they are, without groups, and a group marked expand (Draw)
// shows its tools in the bar whenever they fit there. A phone or a short window has
// no room for every button either, so the ones needed least move into a "more" menu at its end (see overflow.js).
import { state } from '../core/state.js';
import { overflowBar, onScreen, screenSize } from './overflow.js';

const GAP = 8; // px between the bar and its menu, and between the menu and the screen's edge
const ONE_COLUMN = 8; // more tools than this in the menu and it shows them two abreast
const FLAT_MAX = 6; // this many tools or fewer on show and the bar shows them without groups

// The groups, in the bar's order. overflow: when the group's button moves into the "more" menu (lower goes first)
const GROUPS = [
    { id: 'editor', label: 'Level parts', overflow: 21 },
    { id: 'draw', label: 'Draw', overflow: 24, expand: true },
    { id: 'build', label: 'Build', overflow: 14 },
    { id: 'machines', label: 'Machines', overflow: 6 },
    { id: 'electric', label: 'Electric', overflow: 5.7 },
    { id: 'destroy', label: 'Destroy', overflow: 8 }
];

const HEAD = 'group-head relative flex items-center justify-center w-10 h-10 rounded-xl transition-all shrink-0 cursor-pointer';
const HEAD_ON = ['bg-indigo-500', 'text-white', 'shadow-lg', 'shadow-indigo-500/30'];
const HEAD_OFF = ['text-zinc-400', 'hover:text-white', 'hover:bg-white/10'];

let bar = null;
let moreBtn = null;
let menu = null;
let groups = []; // { id, label, expand, head, flyout, row, members, home, divider, last }
let openGroup = null;

// nothing overflows inside the bar, and the bar itself ends on the screen (see onScreen)
const fits = () => bar.scrollWidth <= bar.clientWidth + 1 && bar.scrollHeight <= bar.clientHeight + 1 && onScreen(bar);
const isShown = el => getComputedStyle(el).display !== 'none';
const toolsOf = g => g.members.filter(el => el.classList.contains('tool-btn'));
const groupOfTool = tool => groups.find(g => g.members.some(el => el.dataset.tool === tool));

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

// ---- Groups ----

// The tool a group's button stands for: the last one picked from it, or its first tool on show
function currentTool(g) {
    const shown = toolsOf(g).filter(isShown);
    return shown.includes(g.last) ? g.last : shown[0] || null;
}

// A group's tools open beside its button: to the right of an upright bar, under a lying one. A button that sits
// in the "more" menu opens them beside the "more" button.
function placeFlyout(g) {
    const upright = getComputedStyle(bar).flexDirection === 'column';
    const anchorEl = menu.contains(g.head) ? moreBtn : g.head;
    const a = anchorEl.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const screen = screenSize();
    const f = g.flyout.getBoundingClientRect();
    const left = upright ? b.right + GAP : a.left - 6;
    const top = upright ? a.top - 6 : b.bottom + GAP;
    g.flyout.style.left = `${Math.round(Math.max(GAP, Math.min(left, screen.width - f.width - GAP)))}px`;
    g.flyout.style.top = `${Math.round(Math.max(GAP, Math.min(top, screen.height - f.height - GAP)))}px`;
}

function closeFlyout() {
    if (!openGroup) return;
    openGroup.flyout.classList.add('hidden');
    openGroup.flyout.classList.remove('flex');
    openGroup.head.setAttribute('aria-expanded', 'false');
    openGroup = null;
}

function openFlyout(g) {
    closeFlyout();
    openGroup = g;
    g.flyout.classList.remove('hidden');
    g.flyout.classList.add('flex');
    g.head.setAttribute('aria-expanded', 'true');
    placeFlyout(g);
}

// A click on a group's button takes the group's tool and opens its tools; a second click closes them
function clickHead(g) {
    const wasOpen = openGroup === g;
    const tool = currentTool(g);
    if (tool && state.activeTool !== tool.dataset.tool) tool.click();
    if (wasOpen) closeFlyout();
    else openFlyout(g);
}

// Each group's button shows its tool's icon, lit while that tool is in use
function refreshHeads() {
    for (const g of groups) {
        const tool = currentTool(g);
        const lit = !!tool && tool.dataset.tool === state.activeTool;
        g.head.classList.remove(...(lit ? HEAD_OFF : HEAD_ON));
        g.head.classList.add(...(lit ? HEAD_ON : HEAD_OFF));
        const name = tool ? tool.dataset.label : '';
        g.head.title = `${g.label}${name ? `: ${name}` : ''} (click for the group's tools)`;
        const icon = tool && tool.querySelector('svg, i');
        if (g.head.dataset.shows !== (tool ? tool.dataset.tool : '')) {
            g.head.dataset.shows = tool ? tool.dataset.tool : '';
            g.head.querySelectorAll('.head-icon').forEach(el => el.remove());
            if (icon) {
                const copy = icon.cloneNode(true);
                copy.classList.add('head-icon');
                copy.removeAttribute('id');
                g.head.prepend(copy);
            }
        }
    }
}

// A group's tools back in the bar, in their own places
const unfold = g => g.members.forEach((el, i) => g.home[i].before(el));

// Before each layout of the bar: with few tools on show (a level) every tool goes back into the bar and the groups'
// buttons hide; otherwise each group's tools move into its panel and its button shows, unless none of them is on show.
// Then a group marked expand shows its tools in the bar instead, with a divider after them, if the bar has room.
function arrangeGroups() {
    closeFlyout();
    const shownTools = groups.flatMap(g => toolsOf(g).filter(isShown));
    const flat = shownTools.length <= FLAT_MAX;
    for (const g of groups) {
        if (flat) unfold(g);
        else g.members.forEach(el => g.row.appendChild(el));
        g.head.classList.toggle('hidden', flat || !toolsOf(g).some(isShown));
        if (g.divider) g.divider.classList.add('hidden');
    }
    if (!flat) {
        for (const g of groups.filter(x => x.expand && !x.head.classList.contains('hidden'))) {
            unfold(g);
            g.head.classList.add('hidden');
            g.divider.classList.remove('hidden');
            if (fits()) continue;
            g.members.forEach(el => g.row.appendChild(el));
            g.head.classList.remove('hidden');
            g.divider.classList.add('hidden');
        }
    }
    refreshHeads();
}

function buildGroups() {
    for (const def of GROUPS) {
        const members = [...bar.querySelectorAll(`[data-group="${def.id}"]`)];
        if (!members.length) continue;
        const editorOnly = members.every(el => el.hasAttribute('data-editor-only'));

        // Where each tool sits in the bar, to go back to when the groups fold away
        const home = members.map(el => {
            const marker = document.createComment(`group ${def.id}`);
            el.after(marker);
            return marker;
        });

        // A group that opens out in the bar when there is room ends with a divider there
        let divider = null;
        if (def.expand) {
            divider = document.createElement('div');
            divider.className = 'hidden w-[1px] sm:w-full h-6 sm:h-[1px] bg-white/10 my-auto sm:my-1 shrink-0';
            home[home.length - 1].after(divider);
        }

        const head = document.createElement('button');
        head.type = 'button';
        head.className = `${HEAD} ${HEAD_OFF.join(' ')}`;
        head.dataset.groupHead = def.id;
        head.dataset.overflow = String(def.overflow);
        head.dataset.label = def.label;
        head.setAttribute('aria-haspopup', 'true');
        head.setAttribute('aria-expanded', 'false');
        if (editorOnly) head.setAttribute('data-editor-only', '');
        members[0].before(head);

        const flyout = document.createElement('div');
        flyout.className = 'tool-flyout game-ui hidden fixed z-40 flex-col gap-1 p-1.5 rounded-2xl glass-panel';
        flyout.dataset.group = def.id;
        if (editorOnly) flyout.setAttribute('data-editor-only', '');
        flyout.innerHTML = `<span class="px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">${def.label}</span>`;
        const row = document.createElement('div');
        row.className = 'flex flex-wrap gap-1.5';
        flyout.appendChild(row);
        document.body.appendChild(flyout);

        const g = { id: def.id, label: def.label, expand: !!def.expand, head, flyout, row, members, home, divider, last: null };
        // (a click on it in the "more" menu goes on to close the menu, and the panel opens beside the menu's button)
        head.addEventListener('click', () => clickHead(g));
        // A tool picked here closes the panel; the kaleidoscope's switch leaves it open
        flyout.addEventListener('click', e => {
            if (e.target.closest('.tool-btn')) closeFlyout();
        });
        groups.push(g);
    }

    // A press anywhere but the open panel and its button closes it, and so do Escape and the window changing size
    document.addEventListener('pointerdown', e => {
        if (openGroup && !openGroup.flyout.contains(e.target) && !openGroup.head.contains(e.target) && !moreBtn.contains(e.target)) closeFlyout();
    }, true);
    window.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeFlyout();
    });
    window.addEventListener('resize', closeFlyout);
}

// Called whenever the tool or the bar's layout changes: the group of the tool in use remembers it and its button
// shows it, and when the tool's button (or its group's) sits in the "more" menu, the "more" button shows it: that
// tool's icon, lit like a picked tool, with the dots small in the corner.
export function showPickedTool() {
    if (!menu) return;
    const g = groupOfTool(state.activeTool);
    if (g) g.last = g.members.find(el => el.dataset.tool === state.activeTool);
    refreshHeads();

    const picked = menu.querySelector(`[data-tool="${state.activeTool}"]`)
        || (g && menu.contains(g.head) && !g.head.classList.contains('hidden') ? g.members.find(el => el.dataset.tool === state.activeTool) : null);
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
    buildGroups();
    overflowBar({
        bar,
        // nothing overflows inside the bar, and the bar itself ends on the screen (see onScreen)
        fits,
        moreWrap: document.getElementById('leftToolbarMoreWrap'),
        moreBtn,
        menu,
        shown: 'open',
        place: placeMenu,
        arrange: arrangeGroups,
        onLayout: showPickedTool
    });
}

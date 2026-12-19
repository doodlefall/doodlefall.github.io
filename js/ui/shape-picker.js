// In a level that lets the player draw more than one shape (its tool settings' shapeTypes, editor/level.js), a row of
// buttons beside the toolbar's Shape button picks between them while the Shape tool is in hand. The inspector, where
// the sandbox picks a shape, is hidden in levels.
import { state } from '../core/state.js';

// The Shape tool's shapes, as the inspector's buttons show them
export const SHAPE_CHOICES = {
    rectangle: ['▭', 'Rectangle'],
    square: ['■', 'Square'],
    circle: ['●', 'Circle'],
    triangle: ['▲', 'Triangle'],
    pentagon: ['⬟', 'Pentagon'],
    star: ['★', 'Star']
};

const LEVEL_MODES = ['campaign', 'test', 'custom'];
const GAP = 8; // px between the toolbar and the picker
const ON = 'w-9 h-9 flex items-center justify-center rounded-xl text-base bg-indigo-500 text-white shadow-lg shadow-indigo-500/30 cursor-pointer';
const OFF = 'w-9 h-9 flex items-center justify-center rounded-xl text-base text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer';

let picker = null;

function wanted() {
    const list = state.shapeTypes;
    return !!state.challenge && LEVEL_MODES.includes(document.body.dataset.mode) && state.activeTool === 'shape'
        && Array.isArray(list) && list.length > 1;
}

// Beside the Shape button: to its right while the toolbar stands up the left side, under it while the toolbar lies
// along the top (small screens). With the button in the toolbar's "more" menu, beside the toolbar's start.
function place() {
    const bar = document.getElementById('leftToolbar');
    if (!bar) return;
    const r = bar.getBoundingClientRect();
    // the Shape button, or the button of the group it sits in (js/ui/toolbar.js)
    const btn = bar.querySelector('[data-tool="shape"]') || bar.querySelector('[data-group-head="draw"]');
    const b = btn && btn.offsetParent ? btn.getBoundingClientRect() : r;
    if (r.height > r.width) {
        picker.style.left = `${r.right + GAP}px`;
        picker.style.top = `${Math.max(r.top, b.top - 6)}px`;
    } else {
        picker.style.left = `${Math.max(r.left, b.left - 6)}px`;
        picker.style.top = `${r.bottom + GAP}px`;
    }
}

function refresh() {
    const on = wanted();
    picker.classList.toggle('hidden', !on);
    picker.classList.toggle('flex', on);
    if (!on) return;
    const list = state.shapeTypes;
    if (picker.dataset.list !== list.join()) {
        picker.dataset.list = list.join();
        picker.innerHTML = list.map(t => {
            const [glyph, name] = SHAPE_CHOICES[t] || [t, t];
            return `<button type="button" data-shape="${t}" title="${name}" aria-label="${name}">${glyph}</button>`;
        }).join('');
    }
    picker.querySelectorAll('[data-shape]').forEach(b => {
        b.className = b.dataset.shape === state.singleShapeType ? ON : OFF;
        b.setAttribute('aria-pressed', String(b.dataset.shape === state.singleShapeType));
    });
    place();
}

export function initShapePicker() {
    picker = document.createElement('div');
    picker.id = 'shapePicker';
    picker.className = 'fixed z-30 hidden items-center gap-1 p-1.5 rounded-2xl glass-panel';
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', 'Shape');
    document.body.appendChild(picker);
    picker.addEventListener('click', e => {
        const btn = e.target.closest('[data-shape]');
        if (!btn || !state.shapeTypes || !state.shapeTypes.includes(btn.dataset.shape)) return;
        state.singleShapeType = btn.dataset.shape;
        refresh();
    });
    // The tool in hand, the level's settings (a level starting or ending), the screen and the window's size
    ['gravity-sketch:tool', 'gravity-sketch:tool-settings', 'gravity-sketch:level-reset', 'resize']
        .forEach(name => window.addEventListener(name, refresh));
    new MutationObserver(refresh).observe(document.body, { attributes: true, attributeFilter: ['data-mode'] });
}

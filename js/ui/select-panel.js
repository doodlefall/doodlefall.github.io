// The Select tool's panel: what is selected, and its material, fixed or loose, bounce, friction, weight
// and colour. A setting the selected objects don't share shows "mixed" until it is set for all of them.
import { MATERIALS, MATERIAL_NAMES } from '../physics/materials.js';
import { setBounce, setColor, setFixed, setFriction, setMaterial, setWeight, weightOf } from '../physics/body-props.js';
import { removeBodies } from '../scene/editing.js';
import { beginEdit, clearSelection, editSelection, endEdit, selectAll, selection } from '../tools/select.js';
import { showToast } from './toast.js';

const CHIP_ON = 'select-chip flex items-center justify-center h-8 rounded-lg text-lg bg-indigo-500 cursor-pointer';
const CHIP_OFF = 'select-chip flex items-center justify-center h-8 rounded-lg text-lg bg-white/5 hover:bg-white/15 cursor-pointer';
const $ = id => document.getElementById(id);

// The one value every selected body shares, or undefined when they differ
function shared(bodies, fn) {
    const first = fn(bodies[0]);
    return bodies.every(b => fn(b) === first) ? first : undefined;
}

const near = (a, b) => Math.abs(a - b) < 0.005;

function sharedNumber(bodies, fn) {
    const first = fn(bodies[0]);
    return bodies.every(b => near(fn(b), first)) ? first : undefined;
}

const SLIDERS = [
    { key: 'Bounce', get: b => b.restitution, set: setBounce, show: v => v.toFixed(2), toSlider: v => v, fromSlider: v => v },
    { key: 'Friction', get: b => b.friction, set: setFriction, show: v => v.toFixed(2), toSlider: v => v, fromSlider: v => v },
    {
        // Weight on a log scale: 0.1x to 10x a plain object's
        key: 'Weight', get: weightOf, set: setWeight,
        show: v => `×${v < 1 ? v.toFixed(2) : v.toFixed(1)}`,
        toSlider: v => Math.log10(v), fromSlider: v => 10 ** v
    }
];

function refresh() {
    const sel = selection();
    const none = sel.length === 0;
    $('selectCount').textContent = none ? '' : `${sel.length} selected`;
    $('selectEmpty').classList.toggle('hidden', !none);
    const props = $('selectProps');
    props.classList.toggle('hidden', none);
    props.classList.toggle('flex', !none);
    if (none) return;

    const material = shared(sel, b => b.customMeta.material || null);
    document.querySelectorAll('.select-chip').forEach(chip => {
        chip.className = material !== undefined && (chip.dataset.material || null) === material ? CHIP_ON : CHIP_OFF;
    });

    const fixed = shared(sel, b => b.isStatic);
    const toggle = $('selectFixedToggle');
    toggle.checked = fixed === true;
    toggle.indeterminate = fixed === undefined;

    for (const s of SLIDERS) {
        const v = sharedNumber(sel, s.get);
        $(`select${s.key}Slider`).value = s.toSlider(v !== undefined ? v : s.get(sel[0]));
        $(`select${s.key}Val`).textContent = v !== undefined ? s.show(v) : 'mixed';
    }
    const allFixed = sel.every(b => b.isStatic);
    $('selectWeightSlider').disabled = allFixed;
    if (allFixed) $('selectWeightVal').textContent = 'fixed';

    // A material draws in its own colours: the colour picker is for plain objects
    const plain = sel.filter(b => !b.customMeta.material);
    const color = $('selectColor');
    color.disabled = plain.length === 0;
    if (plain.length > 0 && /^#[0-9a-f]{6}$/i.test(plain[0].customMeta.color || '')) color.value = plain[0].customMeta.color;
    $('selectColorLabel').textContent = plain.length === 0 ? 'Colour (plain objects only)' : 'Colour';

    const loose = sel.filter(b => !b.isStatic).length;
    const parts = [loose && `${loose} loose`, sel.length - loose && `${sel.length - loose} fixed`].filter(Boolean);
    $('selectHint').textContent = `${parts.join(', ')}. Drag a selected object to move them all; Ctrl+Z undoes a change.`;
}

export function deleteSelection() {
    const sel = selection();
    if (sel.length === 0) return;
    const n = removeBodies(sel);
    clearSelection();
    showToast(`Deleted ${n} object${n === 1 ? '' : 's'}`);
}

export function initSelectPanel() {
    const box = $('selectMaterials');
    const chip = (name, emoji, label) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.material = name || '';
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.textContent = emoji;
        btn.className = CHIP_OFF;
        btn.addEventListener('click', () => editSelection(b => setMaterial(b, name)));
        box.appendChild(btn);
    };
    chip(null, '✨', 'Plain');
    MATERIAL_NAMES.forEach(n => chip(n, MATERIALS[n].emoji, MATERIALS[n].label));

    $('selectFixedToggle').addEventListener('change', e => editSelection(b => setFixed(b, e.target.checked)));

    for (const s of SLIDERS) {
        const slider = $(`select${s.key}Slider`);
        slider.addEventListener('input', () => {
            const v = s.fromSlider(parseFloat(slider.value));
            beginEdit();
            selection().forEach(b => s.set(b, v));
            $(`select${s.key}Val`).textContent = s.show(v);
        });
        slider.addEventListener('change', () => {
            endEdit();
            refresh();
        });
    }

    const color = $('selectColor');
    color.addEventListener('input', () => {
        beginEdit();
        selection().filter(b => !b.customMeta.material).forEach(b => setColor(b, color.value));
    });
    color.addEventListener('change', () => endEdit());

    $('selectDeselectBtn').addEventListener('click', () => clearSelection());
    $('selectDeleteBtn').addEventListener('click', deleteSelection);
    window.addEventListener('gravity-sketch:selection', refresh);
    refresh();
}

export { selectAll };

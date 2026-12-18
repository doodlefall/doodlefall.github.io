// The Car tool's inspector panel: type chips, wheel and engine sliders, suspension, drive, tyres and extras.
// Everything lands in state.car, which the tool builds from.
import { state } from '../core/state.js';
import { CAR_TYPES, CAR_TYPE_NAMES, SUSPENSIONS, TYRES, carDefaults } from '../tools/car.js';

const ON = 'py-1.5 rounded-lg text-xs font-semibold bg-indigo-500 text-white cursor-pointer';
const OFF = 'py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-zinc-400 hover:text-white cursor-pointer';
const CHIP_ON = 'flex items-center justify-center h-8 rounded-lg text-lg bg-indigo-500 cursor-pointer';
const CHIP_OFF = 'flex items-center justify-center h-8 rounded-lg text-lg bg-white/5 hover:bg-white/15 cursor-pointer';

const EXTRAS = [
    ['booster', '🔥 Booster', 'A rocket on the back: hold W'],
    ['trailer', '🛒 Trailer', 'A cart on a hitch behind the car'],
    ['plow', '🔺 Plow', 'A wedge on the front for pushing things'],
    ['balloons', '🎈 Balloons', 'Two balloons on the roof: hop and float']
];

function buttons(containerId, entries, cls) {
    const box = document.getElementById(containerId);
    box.innerHTML = '';
    return entries.map(([value, text, title]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.value = value;
        b.textContent = text;
        if (title) b.title = title;
        b.className = cls;
        box.appendChild(b);
        return b;
    });
}

export function syncCarPanel() {
    const c = state.car;
    document.querySelectorAll('#carTypeChips button').forEach(b => {
        b.className = (b.dataset.value === c.type ? ON : OFF) + ' px-1';
    });
    const slider = (id, valId, v, text) => {
        document.getElementById(id).value = v;
        document.getElementById(valId).textContent = text;
    };
    slider('carRearSlider', 'carRearVal', c.rear, `${c.rear}px`);
    slider('carFrontSlider', 'carFrontVal', c.front, `${c.front}px`);
    slider('carEngineSlider', 'carEngineVal', c.engine, String(c.engine));
    document.querySelectorAll('#carSuspension button').forEach(b => { b.className = b.dataset.value === c.suspension ? ON : OFF; });
    document.querySelectorAll('#carDrive button').forEach(b => { b.className = b.dataset.value === c.drive ? ON : OFF; });
    document.querySelectorAll('#carTyres button').forEach(b => { b.className = b.dataset.value === c.tyre ? CHIP_ON : CHIP_OFF; });
    document.querySelectorAll('#carExtras button').forEach(b => { b.className = c[b.dataset.value] ? ON : OFF; });
    const tyre = TYRES[c.tyre];
    document.getElementById('carTyreHint').textContent = tyre ? `${tyre.label}: ${tyre.hint}` : '';
}

export function initCarPanel() {
    if (!document.getElementById('carOptions')) return;
    state.car = carDefaults(state.car.type);

    buttons('carTypeChips', CAR_TYPE_NAMES.map(k => [k, `${CAR_TYPES[k].emoji} ${CAR_TYPES[k].label}`]), OFF)
        .forEach(b => b.addEventListener('click', () => {
            // A type brings its own wheels, suspension, engine and extras
            state.car = { ...carDefaults(b.dataset.value), drive: state.car.drive, tyre: state.car.tyre };
            syncCarPanel();
        }));
    buttons('carSuspension', Object.entries(SUSPENSIONS).map(([k, s]) => [k, s.label]), OFF)
        .forEach(b => b.addEventListener('click', () => { state.car.suspension = b.dataset.value; syncCarPanel(); }));
    buttons('carDrive', [['keys', '⌨️ Keys', 'Drive with A / D, brake with S'], ['auto', '♾️ Auto', 'The engine always runs']], OFF)
        .forEach(b => b.addEventListener('click', () => { state.car.drive = b.dataset.value; syncCarPanel(); }));
    buttons('carTyres', Object.entries(TYRES).map(([k, t]) => [k, t.emoji, `${t.label} tyres`]), CHIP_OFF)
        .forEach(b => b.addEventListener('click', () => { state.car.tyre = b.dataset.value; syncCarPanel(); }));
    buttons('carExtras', EXTRAS, OFF)
        .forEach(b => b.addEventListener('click', () => { state.car[b.dataset.value] = !state.car[b.dataset.value]; syncCarPanel(); }));

    [['carRearSlider', 'rear'], ['carFrontSlider', 'front'], ['carEngineSlider', 'engine']].forEach(([id, key]) => {
        document.getElementById(id).addEventListener('input', e => {
            state.car[key] = Number(e.target.value);
            syncCarPanel();
        });
    });
    syncCarPanel();
    // A level sets its own car, and leaving it brings the sandbox's back
    window.addEventListener('gravity-sketch:tool-settings', syncCarPanel);
}

// The dispenser controls: what it pours, drop volume, rate and capacity. Built here once (makeDispenserControls)
// and used in the Dispenser tool's panel for the dispensers it will make (state.dispenserKind, dispenserVolume,
// dispenserRate, dispenserCapacity), in the Select tool's panel for dispensers already placed
// (ui/select-panel.js), and in the level editor's settings for the dispenser a level hands its player
// (ui/screens/editor.js). Whether it is fixed is the tool panel's own toggle and the Select panel's Fixed in place.
import { state } from '../core/state.js';
import { FLUID_HINTS, FLUID_TYPES } from '../physics/fluids.js';
import { DISPENSER_KINDS, DISPENSER_LIMITS } from '../toys/dispensers.js';

const CHIP = 'py-1.5 rounded-lg text-xs font-semibold cursor-pointer';
const ON = `${CHIP} bg-indigo-500 text-white`;
const OFF = `${CHIP} bg-white/5 text-zinc-400 hover:text-white`;
const LABEL = 'text-xs text-zinc-300';
const VALUE = 'text-xs font-mono-code text-sky-300';

const SLIDERS = [
    { field: 'volume', label: 'Volume', title: 'Size of each drop', show: v => `${v.toFixed(1)}x` },
    { field: 'rate', label: 'Rate', title: 'Drops poured each second while physics runs', show: v => `${Math.round(v)}/s` },
    { field: 'capacity', label: 'Capacity', title: 'Drops in a full tank', show: v => `${Math.round(v)} drops` }
];

function controlsHtml() {
    const sliders = SLIDERS.map(s => {
        const { min, max, step } = DISPENSER_LIMITS[s.field];
        return `
    <div class="flex justify-between items-center pt-1">
        <span class="${LABEL}" title="${s.title}">${s.label}</span>
        <span data-part="${s.field}Val" class="${VALUE}"></span>
    </div>
    <input data-part="${s.field}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${s.label}" title="${s.title}">`;
    }).join('');
    return `
    <div data-part="kinds" class="grid grid-cols-2 gap-1.5"></div>${sliders}`;
}

// Builds the controls into root and ties them to a source, which says what they show and takes what the player
// changes:
//     read()                { kind, volume, rate, capacity }: a field the dispensers shown don't share is undefined
//                           (it shows "mixed"); null when there is nothing to show
//     write(field, value)   one change. field: 'kind', 'volume', 'rate' or 'capacity'
//     begin(), end()        (optional) around each change: a click, or a slider's first move to its release
// Returns { sync }: call it when what the source reads has changed by other means.
export function makeDispenserControls(root, source) {
    root.innerHTML = controlsHtml();
    const part = name => root.querySelector(`[data-part="${name}"]`);
    const put = (el, key, value) => { if (el[key] !== value) el[key] = value; };
    const chips = {};

    function sync() {
        const now = source.read();
        if (!now) return;
        DISPENSER_KINDS.forEach(kind => {
            put(chips[kind], 'className', now.kind === kind ? ON : OFF);
            chips[kind].setAttribute('aria-pressed', String(now.kind === kind));
        });
        for (const s of SLIDERS) {
            const v = now[s.field];
            if (v !== undefined) put(part(s.field), 'value', String(v));
            put(part(`${s.field}Val`), 'textContent', v !== undefined ? s.show(v) : 'mixed');
        }
    }

    const begin = () => { if (source.begin) source.begin(); };
    const end = () => { if (source.end) source.end(); };

    const box = part('kinds');
    DISPENSER_KINDS.forEach(kind => {
        const type = FLUID_TYPES[kind];
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.dataset.kind = kind;
        chip.title = FLUID_HINTS[kind] || type.label;
        chip.textContent = `${type.emoji} ${type.label}`;
        chip.addEventListener('click', () => {
            begin();
            source.write('kind', kind);
            end();
            sync();
        });
        chips[kind] = chip;
        box.appendChild(chip);
    });
    // A slider changes its value all the way along a drag: that is one change, begun at the first move
    for (const s of SLIDERS) {
        const el = part(s.field);
        el.addEventListener('input', () => {
            begin();
            source.write(s.field, parseFloat(el.value));
            sync();
        });
        el.addEventListener('change', () => {
            end();
            sync();
        });
    }

    sync();
    return { sync };
}

// A source over tool settings kept by name (dispenserKind, dispenserVolume...): state itself for the Dispenser
// tool, a level's toolSettings for the editor. get(key) reads one, set(key, value) keeps it.
export function dispenserSettingsSource(get, set) {
    const KEYS = { kind: 'dispenserKind', volume: 'dispenserVolume', rate: 'dispenserRate', capacity: 'dispenserCapacity' };
    return {
        read: () => ({ kind: get(KEYS.kind), volume: get(KEYS.volume), rate: get(KEYS.rate), capacity: get(KEYS.capacity) }),
        write(field, value) {
            if (KEYS[field]) set(KEYS[field], value);
        }
    };
}

// What the controls are set to, in a few words: for where they are folded away, and a level's brief
export function dispenserInWords(now) {
    const type = FLUID_TYPES[now.kind] || FLUID_TYPES.water;
    const words = [`${type.label}, ${Math.round(now.capacity)} drops at ${Math.round(now.rate)}/s`];
    if (Math.abs(now.volume - DISPENSER_LIMITS.volume.plain) > 1e-9) words.push(`${now.volume.toFixed(1)}x drops`);
    return words.join(', ');
}

let toolControls = null;

export function syncDispenserPanel() {
    if (toolControls) toolControls.sync();
}

export function initDispenserPanel() {
    const $ = id => document.getElementById(id);
    toolControls = makeDispenserControls($('dispenserControls'), dispenserSettingsSource(key => state[key], (key, value) => { state[key] = value; }));
    $('dispenserFixedToggle').addEventListener('change', e => {
        state.dispenserFixed = e.target.checked;
    });
    // A level sets the tools up, and leaving it brings back the sandbox's own choices
    window.addEventListener('gravity-sketch:tool-settings', () => {
        syncDispenserPanel();
        $('dispenserFixedToggle').checked = !!state.dispenserFixed;
    });
}

// The hole controls: kind, strength, swallowing, spin, one chip per behaviour and the jet angle. They are
// built here once (makeHoleControls) and used three times: in the Black Hole tool's panel for the holes it
// will make (state.wellMode, wellStrength, wellSwallow, wellSpin, wellTraits, wellJetAngle, which
// toys/wells.js makes its holes from), in the Select tool's panel for a hole that is already placed
// (ui/select-panel.js), and in the level editor's settings for the holes a level hands its player
// (ui/screens/editor.js). Also the Hole Gun's power (state.gunPower).
import { state } from '../core/state.js';
import { TRAIT_NAMES, WELL_TRAITS } from '../toys/holes/core.js';

const CHIP = 'py-1.5 rounded-lg text-xs font-semibold cursor-pointer';
const ON = `${CHIP} bg-indigo-500 text-white`;
const OFF = `${CHIP} bg-white/5 text-zinc-400 hover:text-white`;
// A behaviour this kind of hole ignores: it can still be switched (the hole may change kind, and the tool's
// Shift-click places the other kind), but it shows struck out
const ON_IDLE = `${CHIP} bg-indigo-500/20 text-indigo-200/60 line-through`;
const OFF_IDLE = `${CHIP} bg-white/[0.03] text-zinc-600 hover:text-zinc-400 line-through`;
const IDLE_ROW = 'opacity-40';

// What each behaviour does, shown under the chips for the one pointed at or last switched
export const TRAIT_HINTS = {
    grows: 'It gets bigger and pulls harder with every meal, and shrinks again when it goes hungry.',
    evaporates: 'Starved for long enough, it shrinks to nothing and goes out with a flash.',
    reacts: 'Its food acts on it: TNT makes it burp, lava heats its disc, ice chills it.',
    drifts: 'It can be thrown with the Grab tool, and holes pull each other, circle and merge.',
    feeds: 'What it eats comes out of the nearest white hole, in the pieces it was torn into.',
    jets: 'While it feeds fast, it fires a beam along its jet angle that pushes and heats what it hits.',
    slowsTime: 'Close to it, things move more slowly and fires and fuses burn more slowly.',
    orbits: 'Things circle it without spiralling in.',
    whirls: 'Liquids spiral in as a stream and boil near the core.',
    eatsGround: 'It bites through walls and terrain too.'
};
// The behaviours a white hole has a use for. The rest are about eating or about pulling things in.
export const WHITE_HOLE_TRAITS = ['drifts'];
const NO_HINT = 'Point at a behaviour to see what it does.';
const WHITE_NOTE = 'A white hole only pushes. Swallowing, spin and the struck-out behaviours are for black holes.';

// What a level's holes are made with unless the level says otherwise (LEVEL_TOOL_DEFAULTS in
// challenges/challenge.js): a hole as holes always were
export const PLAIN_HOLE_SETTINGS = {
    wellMode: 'pull', wellStrength: 1, wellSwallow: true, wellSpin: 1, wellJetAngle: -90, wellTraits: {}, gunPower: 1
};

const TOGGLE = 'w-8 h-4 bg-white/10 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white '
    + "after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 "
    + 'after:w-3 after:transition-all relative peer-checked:bg-purple-500';
const LABEL = 'text-xs text-zinc-300';
const VALUE = 'text-xs font-mono-code text-purple-300';

// The one copy of the controls' markup. data-part names what the code below looks up.
const CONTROLS_HTML = `
    <div class="grid grid-cols-2 gap-1.5">
        <button type="button" data-mode="pull" class="${OFF}">🕳️ Black hole</button>
        <button type="button" data-mode="push" class="${OFF}">✨ White hole</button>
    </div>
    <div class="flex justify-between items-center pt-1">
        <span class="${LABEL}">Strength</span>
        <span data-part="strengthVal" class="${VALUE}"></span>
    </div>
    <input data-part="strength" type="range" min="0.3" max="3" step="0.1" value="1" aria-label="Strength">
    <label data-part="swallowRow" class="flex items-center justify-between pt-0.5 cursor-pointer">
        <span class="${LABEL}">Swallow what falls in</span>
        <input data-part="swallow" type="checkbox" checked class="sr-only peer">
        <div class="${TOGGLE}"></div>
    </label>
    <div data-part="spinRow" class="flex flex-col gap-2">
        <div class="flex justify-between items-center pt-1">
            <span class="${LABEL}">Spin</span>
            <span data-part="spinVal" class="${VALUE}"></span>
        </div>
        <input data-part="spin" type="range" min="-2" max="2" step="0.1" value="1" aria-label="Spin">
    </div>
    <span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 pt-1">Behaviour</span>
    <div data-part="traits" class="grid grid-cols-2 gap-1"></div>
    <p data-part="hint" class="text-[10px] text-zinc-400 leading-snug min-h-[3.9em]"></p>
    <div data-part="jetRow" class="hidden flex-col gap-2">
        <div class="flex justify-between items-center">
            <span class="${LABEL}">Jet angle</span>
            <span class="${VALUE}"><span data-part="jetArrow" class="inline-block">→</span> <span data-part="jetVal"></span></span>
        </div>
        <input data-part="jetAngle" type="range" min="-180" max="180" step="5" value="-90" aria-label="Jet angle">
    </div>
    <p data-part="whiteNote" class="hidden text-[10px] text-cyan-200/70 leading-snug">${WHITE_NOTE}</p>`;

// 1.5 as "1.5", 1.25 as "1.25": a placed hole needn't sit on the slider's steps
function short(v) {
    return Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? v.toFixed(1) : v.toFixed(2);
}

// Which way matter goes round on screen: a positive spin turns it anticlockwise
function spinText(spin) {
    return spin === 0 ? 'none' : `${short(Math.abs(spin))}x ${spin > 0 ? '↺' : '↻'}`;
}

let hintIds = 0;

// Builds the hole controls into root and ties them to a source, which says what they show and takes what
// the player changes:
//     read()                { mode, strength, swallow, spin, jetAngle, traits } (traits: anything that is
//                           true under a trait's name when that trait is on), or null when there is no hole
//     write(field, value)   one change. field: 'mode', 'strength', 'swallow', 'spin', 'jetAngle' or a trait
//     begin(), end()        (optional) around each change: a click, or a slider's first move to its release
// Returns { sync }: call it when what the source reads has changed by other means.
export function makeHoleControls(root, source) {
    root.innerHTML = CONTROLS_HTML;
    const part = name => root.querySelector(`[data-part="${name}"]`);
    const modeBtns = [...root.querySelectorAll('[data-mode]')];
    const chips = {};
    let touched = null; // the behaviour last switched: its hint stays under the chips
    let peeked = null; // the one under the pointer or holding the keyboard focus: its hint shows meanwhile

    // Writes only what differs, so syncing on a timer costs nothing and never fights a slider being dragged
    const put = (el, key, value) => { if (el[key] !== value) el[key] = value; };
    const show = (el, on, display = 'flex') => {
        el.classList.toggle('hidden', !on);
        el.classList.toggle(display, on);
    };

    function sync() {
        const now = source.read();
        if (!now) return;
        const white = now.mode === 'push';
        const traits = now.traits || {};
        modeBtns.forEach(b => {
            put(b, 'className', b.dataset.mode === now.mode ? ON : OFF);
            b.setAttribute('aria-pressed', String(b.dataset.mode === now.mode));
        });
        put(part('strength'), 'value', String(now.strength));
        put(part('strengthVal'), 'textContent', `${short(now.strength)}x`);
        put(part('swallow'), 'checked', !!now.swallow);
        put(part('spin'), 'value', String(now.spin));
        put(part('spinVal'), 'textContent', spinText(now.spin));
        part('swallowRow').classList.toggle(IDLE_ROW, white);
        part('spinRow').classList.toggle(IDLE_ROW, white);
        TRAIT_NAMES.forEach(name => {
            const idle = white && !WHITE_HOLE_TRAITS.includes(name);
            const on = !!traits[name];
            put(chips[name], 'className', on ? (idle ? ON_IDLE : ON) : (idle ? OFF_IDLE : OFF));
            chips[name].setAttribute('aria-pressed', String(on));
        });
        const hinted = peeked || touched;
        const ignored = hinted && white && !WHITE_HOLE_TRAITS.includes(hinted) ? ' A white hole ignores it.' : '';
        put(part('hint'), 'textContent', hinted ? `${WELL_TRAITS[hinted]}: ${TRAIT_HINTS[hinted]}${ignored}` : NO_HINT);
        const jetRow = part('jetRow');
        show(jetRow, !!traits.jets);
        jetRow.classList.toggle(IDLE_ROW, white);
        put(part('jetAngle'), 'value', String(now.jetAngle));
        put(part('jetVal'), 'textContent', `${Math.round(-now.jetAngle)}°`); // up is positive on the dial
        part('jetArrow').style.transform = `rotate(${now.jetAngle}deg)`; // the arrow points where the jet will
        show(part('whiteNote'), white, 'block');
    }

    const begin = () => { if (source.begin) source.begin(); };
    const end = () => { if (source.end) source.end(); };
    const change = (field, value) => {
        begin();
        source.write(field, value);
        end();
        sync();
    };

    modeBtns.forEach(btn => btn.addEventListener('click', () => change('mode', btn.dataset.mode)));
    part('swallow').addEventListener('change', e => change('swallow', e.target.checked));
    // A slider changes its value all the way along a drag: that is one change, begun at the first move
    const slider = (name, valueOf = v => v) => {
        const el = part(name);
        el.addEventListener('input', () => {
            begin();
            source.write(name, valueOf(parseFloat(el.value)));
            sync();
        });
        el.addEventListener('change', () => {
            end();
            sync();
        });
    };
    slider('strength');
    slider('spin', v => (Math.abs(v) < 0.05 ? 0 : v)); // no "-0.0x": the middle is no spin at all
    slider('jetAngle');

    const hint = part('hint');
    hint.id = `holeHint${++hintIds}`;
    const box = part('traits');
    TRAIT_NAMES.forEach(name => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.dataset.value = name;
        chip.textContent = WELL_TRAITS[name];
        chip.setAttribute('aria-describedby', hint.id);
        chip.addEventListener('click', () => {
            const now = source.read();
            if (!now) return;
            touched = name;
            change(name, !(now.traits && now.traits[name]));
        });
        // Pointing at a chip, or tabbing to it, explains it without switching it
        const peek = on => () => {
            if (on) peeked = name;
            else if (peeked === name) peeked = null;
            sync();
        };
        chip.addEventListener('mouseenter', peek(true));
        chip.addEventListener('mouseleave', peek(false));
        chip.addEventListener('focus', peek(true));
        chip.addEventListener('blur', peek(false));
        chips[name] = chip;
        box.appendChild(chip);
    });

    sync();
    return { sync };
}

// What the controls are set to, in a few words: for where they are folded away
export function holeInWords(now) {
    const black = now.mode !== 'push';
    const words = [`${black ? 'Black hole' : 'White hole'} ${short(now.strength)}x`];
    if (black && !now.swallow) words.push('swallows nothing');
    if (black && now.spin !== 1) words.push(now.spin === 0 ? 'no spin' : `spin ${spinText(now.spin)}`);
    TRAIT_NAMES.forEach(name => {
        if (now.traits && now.traits[name] && (black || WHITE_HOLE_TRAITS.includes(name))) words.push(WELL_TRAITS[name].toLowerCase());
    });
    return words.join(', ');
}

// A source for the controls over tool settings kept by name (wellMode, wellStrength...): state itself for
// the Black Hole tool, a level's toolSettings for the editor. get(key) reads one, set(key, value) keeps it.
export function settingsSource(get, set) {
    const KEYS = { mode: 'wellMode', strength: 'wellStrength', swallow: 'wellSwallow', spin: 'wellSpin', jetAngle: 'wellJetAngle' };
    return {
        read: () => ({
            mode: get('wellMode'), strength: get('wellStrength'), swallow: get('wellSwallow'), spin: get('wellSpin'),
            jetAngle: get('wellJetAngle'), traits: get('wellTraits') || {}
        }),
        write(field, value) {
            if (KEYS[field]) {
                set(KEYS[field], value);
                return;
            }
            // A new set each time, holding only what is on: a level's own set and the sandbox's kept one are
            // never changed in place
            const traits = { ...get('wellTraits') };
            if (value) traits[field] = true;
            else delete traits[field];
            set('wellTraits', traits);
        }
    };
}

const $ = id => document.getElementById(id);
let toolControls = null;

export function syncHolePanel() {
    if (toolControls) toolControls.sync();
    $('gunPowerSlider').value = state.gunPower;
    $('gunPowerVal').textContent = `${state.gunPower.toFixed(1)}x`;
}

export function initHolePanel() {
    toolControls = makeHoleControls($('wellControls'), settingsSource(key => state[key], (key, value) => { state[key] = value; }));
    $('gunPowerSlider').addEventListener('input', e => {
        state.gunPower = parseFloat(e.target.value);
        syncHolePanel();
    });
    // A level sets the tools up, and leaving it brings back the sandbox's own choices
    window.addEventListener('gravity-sketch:tool-settings', syncHolePanel);
    syncHolePanel();
}

// The Black Hole tool's inspector panel (kind, strength, spin, swallowing and the behaviours a new hole
// gets) and the Hole Gun's. Everything lands in state: wellMode, wellStrength, wellSwallow, wellSpin,
// wellTraits, wellJetAngle and gunPower, which the tools make their holes from (toys/wells.js).
import { state } from '../core/state.js';
import { TRAIT_NAMES, WELL_TRAITS } from '../toys/holes/core.js';

const ON = 'py-1.5 rounded-lg text-xs font-semibold bg-indigo-500 text-white cursor-pointer';
const OFF = 'py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-zinc-400 hover:text-white cursor-pointer';

// What each behaviour does, shown under the chips for the one last touched
const TRAIT_HINTS = {
    grows: 'It gets bigger and pulls harder with every meal, and shrinks again when it goes hungry.',
    evaporates: 'Starved for long enough, it shrinks to nothing and goes out with a flash.',
    reacts: 'Its food acts on it: TNT makes it burp, lava heats its disc, ice chills it.',
    drifts: 'It can be thrown with the grab tool; holes pull each other, circle and merge.',
    feeds: 'What it eats comes out of the nearest white hole, in the pieces it was torn into.',
    jets: 'While it feeds fast, it fires a beam along its jet angle that pushes and heats what it hits.',
    slowsTime: 'Close to it, things move slower and fuses burn slower.',
    orbits: 'Things circle it without spiralling in.',
    whirls: 'Liquids spiral in as a stream and boil near the core.',
    eatsGround: 'It bites through walls and terrain too.'
};

const $ = id => document.getElementById(id);
let hinted = null; // the trait whose hint shows

export function syncHolePanel() {
    document.querySelectorAll('.well-mode-btn').forEach(b => {
        b.className = `well-mode-btn ${b.dataset.wellmode === state.wellMode ? ON : OFF}`;
    });
    $('wellStrengthSlider').value = state.wellStrength;
    $('wellStrengthVal').textContent = `${state.wellStrength.toFixed(1)}x`;
    $('wellSwallowToggle').checked = state.wellSwallow;
    $('wellSpinSlider').value = state.wellSpin;
    $('wellSpinVal').textContent = state.wellSpin === 0 ? 'none' : `${Math.abs(state.wellSpin).toFixed(1)}x ${state.wellSpin > 0 ? '↻' : '↺'}`;
    const traits = state.wellTraits || {};
    document.querySelectorAll('#wellTraits button').forEach(b => { b.className = traits[b.dataset.value] ? ON : OFF; });
    $('wellTraitHint').textContent = hinted ? `${WELL_TRAITS[hinted]}: ${TRAIT_HINTS[hinted]}` : '';
    const jetRow = $('wellJetRow');
    jetRow.classList.toggle('hidden', !traits.jets);
    jetRow.classList.toggle('flex', !!traits.jets);
    $('wellJetSlider').value = state.wellJetAngle;
    $('wellJetVal').textContent = `${Math.round(-state.wellJetAngle)}°`; // up is positive on the dial
    $('gunPowerSlider').value = state.gunPower;
    $('gunPowerVal').textContent = `${state.gunPower.toFixed(1)}x`;
}

export function initHolePanel() {
    document.querySelectorAll('.well-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.wellMode = btn.dataset.wellmode;
            syncHolePanel();
        });
    });
    const slider = (id, set) => $(id).addEventListener('input', e => {
        set(parseFloat(e.target.value));
        syncHolePanel();
    });
    slider('wellStrengthSlider', v => { state.wellStrength = v; });
    slider('wellSpinSlider', v => { state.wellSpin = Math.abs(v) < 0.05 ? 0 : v; });
    slider('wellJetSlider', v => { state.wellJetAngle = v; });
    slider('gunPowerSlider', v => { state.gunPower = v; });
    $('wellSwallowToggle').addEventListener('change', e => { state.wellSwallow = e.target.checked; });

    const box = $('wellTraits');
    box.innerHTML = '';
    TRAIT_NAMES.forEach(name => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.value = name;
        b.textContent = WELL_TRAITS[name];
        b.title = TRAIT_HINTS[name];
        b.addEventListener('click', () => {
            // A new set each time: a level's own set and the sandbox's kept one are never changed in place
            state.wellTraits = { ...state.wellTraits, [name]: !(state.wellTraits && state.wellTraits[name]) };
            hinted = name;
            syncHolePanel();
        });
        box.appendChild(b);
    });
    // A level sets the tools up, and leaving it brings back the sandbox's own choices
    window.addEventListener('gravity-sketch:tool-settings', syncHolePanel);
    syncHolePanel();
}

// Tone.js sound: collision chimes, notes, bomb boom, acid hiss and the menus' clicks.
import { settings } from '../core/settings.js';
import { state } from '../core/state.js';

let marimbaSynth = null;
let lastNoteTime = 0;
export const PENTATONIC_NOTES = [
    'C3', 'D3', 'E3', 'G3', 'A3',
    'C4', 'D4', 'E4', 'G4', 'A4',
    'C5', 'D5', 'E5', 'G5', 'A5', 'C6'
];

function initAudioSynth() {
    if (marimbaSynth || typeof Tone === 'undefined') return;
    try {
        marimbaSynth = new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: 'sine' },
            envelope: { attack: 0.006, decay: 0.22, sustain: 0.0, release: 0.25 }
        }).toDestination();
        marimbaSynth.volume.value = -10;
    } catch (e) {
        marimbaSynth = null;
    }
}

export function playCollisionNote(impactSpeed, bodyMass) {
    if (!state.audioEnabled) return;
    const now = performance.now();
    if (now - lastNoteTime < 55) return; // Rate-limit polyphony
    lastNoteTime = now;

    try {
        if (typeof Tone !== 'undefined' && Tone.context.state !== 'running') {
            Tone.start();
        }
        initAudioSynth();
        if (!marimbaSynth) return;

        // Smaller mass -> higher pitch, larger mass -> deeper bass marimba note
        const clampedMass = Math.max(0.4, Math.min(18, bodyMass || 2));
        const norm = 1 - (Math.log(clampedMass) - Math.log(0.4)) / (Math.log(18) - Math.log(0.4));
        const idx = Math.max(0, Math.min(PENTATONIC_NOTES.length - 1, Math.round(norm * (PENTATONIC_NOTES.length - 1))));
        const vel = Math.max(0.15, Math.min(0.95, (impactSpeed - 2.2) / 14));
        marimbaSynth.triggerAttackRelease(PENTATONIC_NOTES[idx], '16n', undefined, vel);
    } catch (err) {
        // Ignore browser autoplay restrictions until next user interaction
    }
}

// ---- Interface sounds: a soft tick for buttons, chimes for the results card ----
let uiSynth = null;
let lastUiTime = 0;
const UI_SOUNDS = {
    click: [['E6', 0.12, '64n']],
    toggle: [['A5', 0.12, '64n']],
    open: [['C5', 0.16, '32n'], ['G5', 0.14, '32n']],
    star: [['C6', 0.3, '16n']],
    locked: [['C3', 0.25, '32n']]
};

export function playUiSound(kind, pitch = null) {
    if (!settings.audio.ui || !audioReady()) return;
    const now = performance.now();
    if (kind === 'click' && now - lastUiTime < 40) return;
    lastUiTime = now;
    try {
        if (!uiSynth) {
            uiSynth = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: 'triangle' },
                envelope: { attack: 0.002, decay: 0.08, sustain: 0, release: 0.08 }
            }).toDestination();
            uiSynth.volume.value = -14;
        }
        const t = Tone.now();
        (UI_SOUNDS[kind] || UI_SOUNDS.click).forEach(([note, vel, dur], i) => {
            uiSynth.triggerAttackRelease(pitch || note, dur, t + i * 0.07, vel);
        });
    } catch (e) {
        // Ignore audio hiccups
    }
}

let boomSynth = null;
let hissSynth = null;
let lastHissTime = 0;
let lastFxNoteTime = 0;

// The master volume (0..1) for every sound
export function applyMasterVolume(volume) {
    if (typeof Tone === 'undefined') return;
    try {
        Tone.Destination.volume.value = volume <= 0.001 ? -Infinity : Tone.gainToDb(volume);
    } catch (e) {
        // Old Tone builds without a master output: keep the default loudness
    }
}

export function audioReady() {
    if (!state.audioEnabled || typeof Tone === 'undefined') return false;
    try {
        if (Tone.context.state !== 'running') Tone.start();
    } catch (e) {
        return false;
    }
    return true;
}

export function playToneNote(note, velocity = 0.6, duration = '8n') {
    if (!audioReady()) return;
    try {
        initAudioSynth();
        if (marimbaSynth) marimbaSynth.triggerAttackRelease(note, duration, undefined, velocity);
    } catch (e) {
        // Ignore audio hiccups
    }
}

export function playFxNote(note, velocity, minGapMs = 80) {
    const now = performance.now();
    if (now - lastFxNoteTime < minGapMs) return;
    lastFxNoteTime = now;
    playToneNote(note, velocity, '16n');
}

export function playBoom(power) {
    if (!audioReady()) return;
    try {
        if (!boomSynth) {
            boomSynth = new Tone.MembraneSynth({
                pitchDecay: 0.09,
                octaves: 7,
                envelope: { attack: 0.001, decay: 0.55, sustain: 0, release: 0.3 }
            }).toDestination();
            boomSynth.volume.value = -3;
        }
        boomSynth.triggerAttackRelease('C1', '8n', undefined, Math.min(1, 0.55 + power * 0.18));
    } catch (e) {
        // Ignore audio hiccups
    }
}

export function playHiss() {
    const now = performance.now();
    if (now - lastHissTime < 140 || !audioReady()) return;
    lastHissTime = now;
    try {
        if (!hissSynth) {
            hissSynth = new Tone.NoiseSynth({
                noise: { type: 'pink' },
                envelope: { attack: 0.005, decay: 0.16, sustain: 0 }
            }).toDestination();
            hissSynth.volume.value = -24;
        }
        hissSynth.triggerAttackRelease('16n');
    } catch (e) {
        // Ignore audio hiccups
    }
}

// Tone.js sound: collision chimes, notes, bomb boom, acid hiss and the menus' clicks (fire's own: fire-sound.js;
// dispensers pouring: pour-sound.js).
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

// A blast's low rumble after its boom (physics/blast.js): brown noise through a low-pass, longer for a bigger blast.
// One at a time: a chain of blasts keeps it rolling rather than piling up
let rumbleSynth = null;
let rumbleUntil = 0;
export function playRumble(power) {
    if (!audioReady()) return;
    const now = performance.now();
    if (now < rumbleUntil - 600) return;
    try {
        if (!rumbleSynth) {
            const filter = new Tone.Filter(180, 'lowpass').toDestination();
            rumbleSynth = new Tone.NoiseSynth({ noise: { type: 'brown' }, envelope: { attack: 0.04, decay: 1.2, sustain: 0 } }).connect(filter);
            rumbleSynth.volume.value = -6;
        }
        const seconds = Math.min(2.2, 0.8 + 0.7 * power);
        rumbleSynth.envelope.decay = seconds;
        rumbleSynth.triggerAttackRelease(seconds, undefined, Math.min(1, 0.4 + 0.4 * power));
        rumbleUntil = now + seconds * 1000;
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

// Short bursts of noise (physics/solids.js): coal popping, hot stone cracking in water, paper catching with a
// whoosh and wet paper tearing. Each kind: its noise, envelope (s), loudness (dB) and the least gap between two (ms)
const BURSTS = {
    pop: { noise: 'white', attack: 0.001, decay: 0.035, volume: -22, gap: 70 },
    crack: { noise: 'white', attack: 0.001, decay: 0.12, volume: -12, gap: 120 },
    whoosh: { noise: 'pink', attack: 0.05, decay: 0.4, volume: -24, gap: 350 },
    tear: { noise: 'brown', attack: 0.01, decay: 0.16, volume: -16, gap: 150 }
};
const burstSynths = {};
const burstLast = {};

export function playBurst(kind) {
    const k = BURSTS[kind];
    const now = performance.now();
    if (!k || now - (burstLast[kind] || 0) < k.gap || !audioReady()) return;
    burstLast[kind] = now;
    try {
        let synth = burstSynths[kind];
        if (!synth) {
            synth = burstSynths[kind] = new Tone.NoiseSynth({
                noise: { type: k.noise },
                envelope: { attack: k.attack, decay: k.decay, sustain: 0 }
            }).toDestination();
            synth.volume.value = k.volume;
        }
        synth.triggerAttackRelease(k.attack + k.decay);
    } catch (e) {
        // Ignore audio hiccups
    }
}

// ---- Black holes: their drone, and notes that slide down (toys/holes/voice.js says when) ----
const DRONE_LOUDEST = 0.4; // the drone's gain at level 1
const DRONE_DULL = 170; // Hz: where its filter cuts off when it is a quiet hum...
const DRONE_OPEN = 950; // ...and wide open
const DRONE_EVERY_MS = 90; // it is retuned this often at most
const DRONE_GLIDE = 0.18; // s: it gets two thirds of the way to a new loudness or pitch in this time
const DRONE_FADE = 0.08; // s: the same, when it is told to be silent
const DRONE_HOLD = 0.8; // s: not retuned for this long (frames have stopped: a hidden tab), it fades by itself
const DRONE_STOP_MS = 900; // silent for this long, its oscillators are switched off
let drone = null; // { low, high, filter, out }, made the first time it has to sound
let droneRunning = false; // are its oscillators switched on
let droneLevel = 0; // what it was last told: how loud (0 to 1)...
let droneHertz = 0; // ...and at what pitch
let droneAt = 0; // when it was last retuned (ms)
let droneQuietAt = 0; // since when it has been told to be silent (ms)

// Sound is on and the browser has let it start. Until the first click it holds the audio clock still, and
// whatever is scheduled meanwhile would all sound at once when it lets go.
export function audioRunning() {
    return audioReady() && Tone.context.state === 'running';
}

// The one drone all black holes share. level: how loud, 0 (silent) to 1; hertz: its pitch; bright: 0 (a
// dull hum) to 1 (wide open). Call it every frame: it glides to what it is told, and when nobody tells it
// anything any more it fades out by itself.
export function setHoleDrone(level, hertz = 65, bright = 0) {
    if (!(level > 0) || !state.audioEnabled) {
        if (!drone || !droneRunning) return;
        const now = performance.now();
        try {
            if (droneLevel > 0) {
                const at = Tone.now();
                drone.out.gain.cancelScheduledValues(at);
                drone.out.gain.setTargetAtTime(0, at, DRONE_FADE);
                droneLevel = 0;
                droneQuietAt = now;
            } else if (now - droneQuietAt > DRONE_STOP_MS) {
                droneRunning = false;
                drone.low.stop();
                drone.high.stop();
            }
        } catch (e) {
            // Ignore audio hiccups
        }
        return;
    }
    const now = performance.now();
    if (now - droneAt < DRONE_EVERY_MS) return;
    droneAt = now;
    if (!audioRunning()) return;
    try {
        if (!drone) {
            // Two saws a few cents apart beat slowly against each other; the filter keeps it a rumble
            const out = new Tone.Gain(0).toDestination();
            const filter = new Tone.Filter({ type: 'lowpass', frequency: DRONE_DULL, Q: 0.8 }).connect(out);
            const low = new Tone.Oscillator({ type: 'sawtooth', frequency: hertz, volume: -14 }).connect(filter);
            const high = new Tone.Oscillator({ type: 'sawtooth', frequency: hertz, detune: 11, volume: -14 }).connect(filter);
            drone = { low, high, filter, out };
        }
        const at = Tone.now();
        if (!droneRunning) {
            drone.low.start(at);
            drone.high.start(at);
            droneRunning = true;
        }
        const k = Math.max(0, Math.min(1, bright));
        const out = drone.out.gain;
        out.cancelScheduledValues(at);
        out.setTargetAtTime(DRONE_LOUDEST * Math.min(1, level), at, DRONE_GLIDE);
        out.setTargetAtTime(0, at + DRONE_HOLD, DRONE_GLIDE);
        drone.low.frequency.setTargetAtTime(hertz, at, DRONE_GLIDE);
        drone.high.frequency.setTargetAtTime(hertz, at, DRONE_GLIDE);
        drone.filter.frequency.setTargetAtTime(DRONE_DULL * Math.pow(DRONE_OPEN / DRONE_DULL, k), at, DRONE_GLIDE);
        droneLevel = Math.min(1, level);
        droneHertz = hertz;
    } catch (e) {
        // Ignore audio hiccups
    }
}

// What the drone is doing, for a look from the console (a sound can't be checked any other way):
// made and running say whether it exists and its oscillators are on, level and hertz what it was last
// told, gain, pitch and cutoff where it has got to.
export function holeDroneState() {
    const told = { made: !!drone, running: droneRunning, level: droneLevel, hertz: droneHertz };
    if (!drone) return told;
    try {
        return { ...told, gain: drone.out.gain.value, pitch: drone.low.frequency.value, cutoff: drone.filter.frequency.value };
    } catch (e) {
        return told;
    }
}

const slideSynths = [null, null]; // voice 0: a meal going down, voice 1: a note block going down
// A note that slides down in pitch while it sounds: from note (a name or hertz) to `fall` times that over
// `seconds`. Each voice plays one note at a time, so a note on the other voice isn't cut short.
export function playSlideNote(note, velocity = 0.5, seconds = 0.25, fall = 0.5, voice = 0) {
    if (!audioRunning()) return;
    try {
        const v = voice ? 1 : 0;
        if (!slideSynths[v]) {
            slideSynths[v] = new Tone.Synth({
                oscillator: { type: v ? 'sine' : 'triangle' },
                envelope: { attack: 0.005, decay: 0.12, sustain: 0.5, release: 0.14 }
            }).toDestination();
            slideSynths[v].volume.value = -9;
        }
        const synth = slideSynths[v];
        const hertz = Tone.Frequency(note).toFrequency();
        if (!(hertz > 0)) return;
        const at = Tone.now();
        synth.frequency.cancelScheduledValues(at); // the last note's slide, if it is still going
        synth.triggerAttackRelease(hertz, seconds, at, Math.max(0.05, Math.min(1, velocity)));
        synth.frequency.exponentialRampToValueAtTime(hertz * fall, at + seconds);
    } catch (e) {
        // Ignore audio hiccups
    }
}

// ---- Acid eating metal: a steady hiss (physics/etch-fizz.js says how loud, every step) ----
const HISS_LOUDEST = 0.15; // the hiss's gain at level 1
const HISS_THIN = 5200; // Hz: where its highpass filter cuts in when it is faint (thin and bright)...
const HISS_FULL = 2300; // Hz: ...and at full level (fuller, wetter)
const HISS_EVERY_MS = 70; // it is retuned this often at most; each retune also makes it flutter
const HISS_FLUTTER = 0.4; // share of its loudness it wobbles by at each retune (a sizzle, not a steady blast)
const HISS_GLIDE = 0.05; // s: it gets two thirds of the way to a new loudness in this time
const HISS_FADE = 0.12; // s: the same, when it is told to be silent
const HISS_HOLD = 0.5; // s: not retuned for this long (frames have stopped: a hidden tab), it fades by itself
const HISS_STOP_MS = 1500; // silent for this long, its noise is switched off
let hiss = null; // { noise, filter, out }, made the first time it has to sound
let hissRunning = false; // is its noise switched on
let hissLevel = 0; // what it was last told (0 to 1)
let hissAt = 0; // when it was last retuned (ms)
let hissQuietAt = 0; // since when it has been told to be silent (ms)
let flutterSeed = 12345; // its own little random numbers (Math.random is the labs')

const flutter = () => {
    flutterSeed = (Math.imul(flutterSeed, 1664525) + 1013904223) | 0;
    return (flutterSeed >>> 8) / 16777216;
};

// The one hiss all etching metal shares: level 0 (silent) to 1 (the loudest). Call it every step: it glides to
// what it is told, and when nobody tells it anything any more it fades out by itself.
export function setEtchHiss(level) {
    if (!(level > 0) || !state.audioEnabled) {
        if (!hiss || !hissRunning) return;
        const now = performance.now();
        try {
            if (hissLevel > 0) {
                const at = Tone.now();
                hiss.out.gain.cancelScheduledValues(at);
                hiss.out.gain.setTargetAtTime(0, at, HISS_FADE);
                hissLevel = 0;
                hissQuietAt = now;
            } else if (now - hissQuietAt > HISS_STOP_MS) {
                hissRunning = false;
                hiss.noise.stop();
            }
        } catch (e) {
            // Ignore audio hiccups
        }
        return;
    }
    const now = performance.now();
    if (now - hissAt < HISS_EVERY_MS) return;
    hissAt = now;
    if (!audioRunning()) return;
    try {
        if (!hiss) {
            const out = new Tone.Gain(0).toDestination();
            const filter = new Tone.Filter({ type: 'highpass', frequency: HISS_THIN, Q: 0.5 }).connect(out);
            const noise = new Tone.Noise('white').connect(filter);
            hiss = { noise, filter, out };
        }
        const at = Tone.now();
        if (!hissRunning) {
            hiss.noise.start(at);
            hissRunning = true;
        }
        const k = Math.min(1, level);
        const wobble = 1 - HISS_FLUTTER * flutter();
        hiss.out.gain.cancelScheduledValues(at);
        hiss.out.gain.setTargetAtTime(HISS_LOUDEST * k * wobble, at, HISS_GLIDE);
        hiss.out.gain.setTargetAtTime(0, at + HISS_HOLD, HISS_FADE);
        hiss.filter.frequency.setTargetAtTime(HISS_THIN * Math.pow(HISS_FULL / HISS_THIN, k), at, HISS_GLIDE);
        hissLevel = k;
    } catch (e) {
        // Ignore audio hiccups
    }
}

// What the hiss is doing, for a look from the console (a sound can't be checked any other way): made and running
// say whether it exists and its noise is on, level what it was last told, gain and cutoff where it has got to.
export function etchHissState() {
    const told = { made: !!hiss, running: hissRunning, level: hissLevel };
    if (!hiss) return told;
    try {
        return { ...told, gain: hiss.out.gain.value, cutoff: hiss.filter.frequency.value };
    } catch (e) {
        return told;
    }
}

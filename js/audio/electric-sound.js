// The sound of electricity (docs/electricity.md): a low hum while a current flows, louder and brighter the more flows,
// and a snap when a wire melts through. All batteries share it.
//
// Only oscillators, no noise: Tone's noise draws Math.random, which the labs seed for the simulation (N1). The hum is
// a saw and a square an octave up, a few cents apart, through a low-pass filter that opens with the current; the snap
// a square swept down fast. As fire-sound.js does, nothing is made per snap: gain and pitch changes on a few voices,
// scheduled on the audio clock. Silent while sound is off, before the browser lets it start, while physics is off or
// paused, behind a menu or hidden; it fades by itself if frames stop (HOLD).
// (It imports nothing of the game's but state: loop.js hands it what the current did, from physics/materials.js
// electricNow, so importing it early doesn't change the order the game's modules load in.)
import { state } from '../core/state.js';
import { audioRunning } from './audio.js';

const UPDATE_MS = 80; // how often it looks again
const HOLD = 0.5; // s: not updated for this long (frames have stopped), it fades by itself
const GLIDE = 0.06; // s: the hum gets two thirds of the way to a new loudness in this time
const FADE = 0.08; // s: ... and to silence when told to stop
const STOP_MS = 1500; // silent for this long, its oscillators are switched off

const HUM_HZ = 98; // the hum's pitch
const HUM_LOUDEST = 0.07; // its gain with a full current
const DULL = 260; // Hz: its filter with a trickle...
const OPEN = 1400; // ...and with a full current
const SNAP_LOUDEST = 0.16; // a snap's peak
const SNAP_FROM = 2200; // Hz: where a snap's sweep starts...
const SNAP_TO = 90; // ...and ends
const SNAP_S = 0.09; // s: how long it lasts
const SNAPS_AT_ONCE = 3; // snaps a look at most (a heap of wires blowing at once is one crackle)

let voices = null; // { out, filter, saw, square, snap, snapTone }
let on = false;
let sounding = false;
let quietAt = 0;
let updatedAt = 0;
const told = { level: 0, snaps: 0 };
let seenSnaps = 0; // wires melted through so far, as of the last look

function makeVoices() {
    const out = new Tone.Gain(0).toDestination();
    const filter = new Tone.Filter({ type: 'lowpass', frequency: DULL, Q: 1.2 }).connect(out);
    const saw = new Tone.Oscillator({ type: 'sawtooth', frequency: HUM_HZ, volume: -6 }).connect(filter);
    const square = new Tone.Oscillator({ type: 'square', frequency: HUM_HZ * 2, detune: 7, volume: -16 }).connect(filter);
    const snap = new Tone.Gain(0).toDestination();
    const snapTone = new Tone.Oscillator({ type: 'square', frequency: SNAP_FROM, volume: -4 }).connect(snap);
    voices = { out, filter, saw, square, snap, snapTone };
}

// The triggers, on an object so a test can wrap them and log what sounds when (they only schedule changes)
export const electricVoices = {
    // The hum at audio time t: how loud (0 to 1 of the loudest) and how open its filter
    hum(t, level) {
        const k = Math.max(0, Math.min(1, level));
        voices.out.gain.cancelScheduledValues(t);
        voices.out.gain.setTargetAtTime(HUM_LOUDEST * Math.sqrt(k), t, GLIDE);
        voices.out.gain.setTargetAtTime(0, t + HOLD, FADE); // (unless the next look says otherwise)
        voices.filter.frequency.setTargetAtTime(DULL * Math.pow(OPEN / DULL, k), t, GLIDE);
    },
    // A snap at audio time t: a square swept down fast
    snap(t) {
        const f = voices.snapTone.frequency;
        f.cancelScheduledValues(t);
        f.setValueAtTime(SNAP_FROM, t);
        f.exponentialRampToValueAtTime(SNAP_TO, t + SNAP_S);
        voices.snap.gain.cancelScheduledValues(t);
        voices.snap.gain.setValueAtTime(SNAP_LOUDEST, t);
        voices.snap.gain.setTargetAtTime(0, t + 0.01, SNAP_S / 3);
    },
    // Everything fades out from audio time t
    silence(t) {
        for (const g of [voices.out, voices.snap]) {
            g.gain.cancelScheduledValues(t);
            g.gain.setTargetAtTime(0, t, FADE);
        }
    }
};

function hush() {
    if (!voices) return;
    const now = performance.now();
    if (sounding) {
        sounding = false;
        quietAt = now;
        try {
            electricVoices.silence(Tone.context.currentTime);
        } catch (e) {
            // Ignore audio hiccups
        }
    } else if (on && now - quietAt > STOP_MS) {
        on = false;
        try {
            voices.saw.stop();
            voices.square.stop();
            voices.snapTone.stop();
        } catch (e) {
            // Ignore audio hiccups
        }
    }
}

// Every frame (loop.js), with what the current did (physics/materials.js electricNow: null with no battery in the
// world, else { level: 0 to 1, snaps: wires melted through so far }): cheap unless it is time to look
export function electricSoundFrame(now) {
    const playing = state.audioEnabled && state.gravityEnabled && !state.timePaused && !state.menuPaused
        && state.mode !== 'menu' && !document.hidden;
    const fresh = now === null ? 0 : now.snaps - seenSnaps;
    if (!playing || now === null || (now.level <= 0 && fresh <= 0)) {
        if (now !== null) seenSnaps = now.snaps; // (a snap while silent isn't played later)
        if (sounding || on) hush();
        return;
    }
    const t0 = performance.now();
    if (t0 - updatedAt < UPDATE_MS) return;
    updatedAt = t0;
    seenSnaps = now.snaps;
    if (!audioRunning()) return;
    told.level = now.level;
    told.snaps = Math.max(0, fresh);
    try {
        if (!voices) makeVoices();
        const t = Tone.context.currentTime;
        if (!on) {
            voices.saw.start(t);
            voices.square.start(t);
            voices.snapTone.start(t);
            on = true;
        }
        sounding = true;
        electricVoices.hum(t, now.level);
        for (let i = 0; i < Math.min(SNAPS_AT_ONCE, told.snaps); i++) electricVoices.snap(t + i * 0.05);
    } catch (e) {
        // Ignore audio hiccups
    }
}

// What it is doing, for a look from the console (a sound can't be checked any other way)
export function electricSoundState() {
    const out = { made: !!voices, on, sounding, level: told.level, snaps: told.snaps };
    if (!voices) return out;
    try {
        return { ...out, gain: voices.out.gain.value, cutoff: voices.filter.frequency.value };
    } catch (e) {
        return out;
    }
}

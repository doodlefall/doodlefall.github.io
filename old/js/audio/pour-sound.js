// The sound of dispensers pouring (docs/dispensers.md, stage 3): a quiet trickle while any pours, pitched by what
// it pours and louder the more flows. All dispensers share it.
//
// Liquids: pink noise through a band-pass filter whose middle jumps about (the burble of a stream), with now and
// then a plink (a sine that sweeps up fast, a drop landing). Water is bright, acid brighter and fizzing, oil lower
// and thicker, lava a deep slow glug. Grains (sand, ash, gunpowder): a dry hiss of bright noise that patters (its
// loudness jumps every few milliseconds). How much flows is each pouring dispenser's drops a second by their size
// (toys/dispensers.js pouringNow, at the last physics step, handed in by loop.js); the kinds' characters are mixed by their share of it.
//
// As fire-sound.js does: nothing is made per plink or patter, only gain and pitch changes on a few voices, scheduled
// on the audio clock a little ahead (AHEAD) every UPDATE_MS. Silent while sound is off, before the browser lets it
// start, while physics is off or paused, behind a menu or hidden; it fades by itself if frames stop (HOLD). It only
// reads the dispensers, and its random numbers are its own (Math.random is the labs').
// (It imports nothing of the game's but state: loop.js hands it the dispensers, so importing it early doesn't change
// the order the game's modules load in. terrain/build.js, for one, needs physics/fluids.js loaded before it.)
import { state } from '../core/state.js';
import { audioRunning } from './audio.js';

const UPDATE_MS = 80; // how often it looks at the dispensers and schedules the next stretch
const AHEAD = 0.2; // s scheduled at a time (more than UPDATE_MS: no gaps)
const HOLD = 0.5; // s: not updated for this long (frames have stopped), it fades by itself
const FADE = 0.08; // s: it gets two thirds of the way to silence in this time when told to stop
const STOP_MS = 1500; // silent for this long, its noise and oscillator are switched off

const FLOW_HALF = 30; // drops a second (by size) for half the loudest: one dispenser at its plain 15 is a third
const STREAM_LOUDEST = 0.09; // the liquids' stream at full flow...
const GRAIN_LOUDEST = 0.07; // ...the grains' hiss...
const PLINK_LOUDEST = 0.1; // ...and a plink at its loudest
const PLINKS_MOST = 7; // plinks a second at most (at full flow of water)
const BURBLE_STEP = 0.035; // s between two jumps of the stream's filter
const PATTER_STEP = 0.012; // s between two jumps of the grains' loudness

// Each kind: where its stream's filter sits (Hz) and how narrow (Q); how far it burbles (share of the middle it
// jumps by); its plinks' pitch (Hz, lowest and highest) and how many (share of PLINKS_MOST); grains: its hiss's
// high-pass (Hz) and loudness, fizz: a little hiss under a liquid. gain evens the kinds out: a narrow low band of
// noise carries much less than a bright one (measured at the output, one dispenser at 30 a second: water 0.024,
// oil 0.019, lava 0.005 before it; sand 0.027, gunpowder 0.035, ash 0.004), and a low rumble or plink sounds quieter
const KINDS = {
    water: { hz: 1100, q: 1.4, burble: 0.35, plink: [650, 1500], plinks: 1, gain: 1 },
    acid: { hz: 1500, q: 1.6, burble: 0.4, plink: [900, 1900], plinks: 0.8, gain: 1, fizz: 0.45 },
    oil: { hz: 520, q: 2.2, burble: 0.25, plink: [330, 700], plinks: 0.4, gain: 1.25 },
    lava: { hz: 210, q: 1.1, burble: 0.3, plink: [110, 240], plinks: 0.3, gain: 7, plinkGain: 2.5 },
    sand: { grains: 2600, loud: 1 },
    powder: { grains: 3200, loud: 0.75 },
    ash: { grains: 4200, loud: 1.6 } // (still the softest: its hiss is high and thin)
};

let voices = null; // { out, pink, white, stream, streamFilter, grain, grainFilter, plink, plinkTone }
let noiseOn = false;
let sounding = false;
let quietAt = 0;
let updatedAt = 0;
let burbledTo = 0; // audio time the stream's burble is scheduled up to...
let patteredTo = 0; // ...the grains' patter...
let plinkedTo = 0; // ...and the plinks
const told = { flow: 0, liquid: 0, grain: 0, hz: 0, plinks: 0 };

// Its own random numbers (mulberry32), seeded from the clock the first time
let seed = 0;
function rand() {
    if (!seed) seed = (performance.now() * 1000) | 7;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function makeVoices() {
    const out = new Tone.Gain(0).toDestination();
    const pink = new Tone.Noise('pink');
    const white = new Tone.Noise('white');
    const stream = new Tone.Gain(0).connect(out);
    const streamFilter = new Tone.Filter({ type: 'bandpass', frequency: 1100, Q: 1.4 }).connect(stream);
    pink.connect(streamFilter);
    const grain = new Tone.Gain(0).connect(out);
    const grainFilter = new Tone.Filter({ type: 'highpass', frequency: 3000, Q: 0.6 }).connect(grain);
    white.connect(grainFilter);
    const plink = new Tone.Gain(0).connect(out);
    const plinkTone = new Tone.Oscillator({ type: 'sine', frequency: 800 }).connect(plink);
    voices = { out, pink, white, stream, streamFilter, grain, grainFilter, plink, plinkTone };
}

// The triggers, on an object so a test can wrap them and log what sounds when (they only schedule changes)
export const pourVoices = {
    // The stream's filter at audio time t: its middle and how narrow, and its loudness
    burble(t, hertz, q, level) {
        voices.streamFilter.frequency.setTargetAtTime(hertz, t, 0.012);
        voices.streamFilter.Q.setTargetAtTime(q, t, 0.05);
        voices.stream.gain.setTargetAtTime(level, t, 0.02);
    },
    // The grains' hiss at audio time t: its loudness and where its filter cuts in
    patter(t, level, hertz) {
        voices.grainFilter.frequency.setTargetAtTime(hertz, t, 0.05);
        voices.grain.gain.setTargetAtTime(level, t, 0.004);
    },
    // A plink at audio time t: a quick sine sweeping up from hertz, peak loud, lasting about s seconds
    plink(t, hertz, peak, s) {
        const f = voices.plinkTone.frequency;
        f.setValueAtTime(hertz, t);
        f.exponentialRampToValueAtTime(hertz * 1.9, t + s);
        voices.plink.gain.setTargetAtTime(peak, t, 0.002);
        voices.plink.gain.setTargetAtTime(0, t + s * 0.4, s * 0.35);
    },
    // Everything fades out from audio time t, and what was scheduled after it is dropped
    silence(t) {
        for (const gain of [voices.stream, voices.grain, voices.plink, voices.out]) {
            gain.gain.cancelScheduledValues(t);
            gain.gain.setTargetAtTime(0, t, FADE);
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
            pourVoices.silence(Tone.context.currentTime);
        } catch (e) {
            // Ignore audio hiccups
        }
    } else if (noiseOn && now - quietAt > STOP_MS) {
        noiseOn = false;
        try {
            voices.pink.stop();
            voices.white.stop();
            voices.plinkTone.stop();
        } catch (e) {
            // Ignore audio hiccups
        }
    }
}

// Every frame (loop.js), with what poured at the last step (toys/dispensers.js pouringNow): cheap unless it is time to
// look again
export function pourSoundFrame(pouring) {
    const playing = state.audioEnabled && state.gravityEnabled && !state.timePaused && !state.menuPaused
        && state.mode !== 'menu' && !document.hidden;
    if (!playing || pouring.length === 0) {
        if (sounding || noiseOn) hush();
        return;
    }
    const now = performance.now();
    if (now - updatedAt < UPDATE_MS) return;
    updatedAt = now;
    if (!audioRunning()) return;
    try {
        update(pouring);
    } catch (e) {
        // Ignore audio hiccups
    }
}

function update(pouring) {
    if (!voices) makeVoices();
    const at = Tone.now();
    if (!noiseOn) {
        voices.pink.start(at);
        voices.white.start(at);
        voices.plinkTone.start(at);
        noiseOn = true;
    }
    if (!sounding) {
        burbledTo = patteredTo = plinkedTo = at;
        sounding = true;
    }

    // How much flows, and the mix of the kinds: the liquids' filter is the flow-weighted geometric mean of theirs,
    // bigger drops a little lower
    let liquid = 0;
    let grains = 0;
    let fizz = 0;
    let logHz = 0;
    let q = 0;
    let burble = 0;
    let gain = 0;
    let plinkGain = 0;
    let plinks = 0;
    let plinkLo = 0;
    let plinkHi = 0;
    let grainHz = 0;
    let grainLoud = 0;
    for (const p of pouring) {
        const k = KINDS[p.kind];
        if (!k) continue;
        const flow = p.rate * p.volume;
        const lower = Math.pow(p.volume, -0.3);
        if (k.grains) {
            grains += flow;
            grainHz += flow * k.grains * lower;
            grainLoud += flow * k.loud;
            continue;
        }
        liquid += flow;
        logHz += flow * Math.log(k.hz * lower);
        q += flow * k.q;
        burble += flow * k.burble;
        gain += flow * k.gain;
        plinkGain += flow * (k.plinkGain || 1);
        plinks += flow * k.plinks;
        plinkLo += flow * Math.log(k.plink[0] * lower);
        plinkHi += flow * Math.log(k.plink[1] * lower);
        fizz += flow * (k.fizz || 0);
    }
    const flow = liquid + grains;
    const loud = flow / (flow + FLOW_HALF);
    told.flow = flow;
    told.liquid = liquid;
    told.grain = grains;

    // The output stays up while updates keep coming, and fades HOLD after the last
    const out = voices.out.gain;
    out.cancelScheduledValues(at);
    out.setTargetAtTime(1, at, FADE);
    out.setTargetAtTime(0, at + HOLD, FADE * 2);
    const until = at + AHEAD;

    // The stream burbles: its filter's middle and its loudness jump about
    let t = Math.max(burbledTo, at);
    if (liquid > 0) {
        const hz = Math.exp(logHz / liquid);
        const wide = burble / liquid;
        const level = STREAM_LOUDEST * loud * (gain / flow);
        told.hz = Math.round(hz);
        for (; t < until; t += BURBLE_STEP * (0.6 + 0.8 * rand())) {
            pourVoices.burble(t, hz * (1 + wide * (rand() * 2 - 1)), q / liquid, level * (0.65 + 0.35 * rand()));
        }
    } else {
        pourVoices.burble(t, voices.streamFilter.frequency.value, 1, 0);
        told.hz = 0;
    }
    burbledTo = Math.max(t, until);

    // Grains patter, and acid fizzes a little under its stream
    t = Math.max(patteredTo, at);
    const hissy = grains + fizz * 0.5;
    if (hissy > 0) {
        const hz = grains > 0 ? grainHz / grains : 5000;
        const level = GRAIN_LOUDEST * loud * ((grainLoud + fizz * 0.5) / flow);
        for (; t < until; t += PATTER_STEP * (0.5 + rand())) {
            const u = rand();
            pourVoices.patter(t, level * (0.3 + 0.7 * u * u), hz);
        }
    } else {
        pourVoices.patter(t, 0, 3000);
    }
    patteredTo = Math.max(t, until);

    // Plinks at random times, more with more flow
    t = Math.max(plinkedTo, at);
    const rate = liquid > 0 ? PLINKS_MOST * (plinks / liquid) * Math.min(1, liquid / FLOW_HALF) : 0;
    if (rate > 0.05) {
        const lo = Math.exp(plinkLo / liquid);
        const hi = Math.exp(plinkHi / liquid);
        for (;;) {
            t += -Math.log(1 - rand()) / rate;
            if (t >= until) break;
            const hertz = lo * Math.pow(hi / lo, rand());
            const peak = PLINK_LOUDEST * (plinkGain / liquid) * (0.4 + 0.6 * rand()) * (0.5 + 0.5 * loud);
            pourVoices.plink(t, hertz, peak, 0.03 + 0.04 * rand());
            told.plinks++;
        }
    }
    plinkedTo = until; // (the next one is drawn afresh from here: carrying on past it would skip ahead each time)
}

// What the pour sound is doing, for a look from the console (a sound can't be checked any other way): made, noise
// (switched on) and sounding; flow, liquid and grain (drops a second by size); hz (the stream's middle); plinks
// scheduled since the page loaded.
export function pourSoundState() {
    return { made: !!voices, noise: noiseOn, sounding, ...told };
}

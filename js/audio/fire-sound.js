// The sound of fire (docs/fire-and-materials.md, stage 5): a crackle that grows with the fire, a low roar for a
// big one, pops from wood and coal now and then, and a sizzle where water meets a fire or a hot thing.
//
// One white and one brown noise feed four voices, each a filter and a gain into one output. Nothing is made per
// crackle or pop: each is a quick rise and fall of its voice's gain, scheduled on the audio clock a little ahead
// (AHEAD), at random times as many a second as the fire calls for, up to a cap. The fire is measured a few times a
// second (UPDATE_MS): how much burns (each burning body's meta.fireSize, its area by how strongly it burns), how
// much of that is wood or coal, and how much water has boiled off lately (noteSteam, from materials.js's steam).
//
// Nothing sounds while sound is off, before the browser lets it start, while the game is paused, stopped for
// Rewind, behind a menu or hidden, and it stops the frame the last fire goes out (it burns out, Clear, Retry).
// If frames stop coming (a hidden tab) it fades by itself (HOLD). It draws nothing and moves nothing: it only
// reads the fires, and its random numbers are its own (never the physics' nor Math.random, which the labs seed).
import { state } from '../core/state.js';
import { kindOf } from '../matter/registry.js';
import { FIRE_POPS } from '../matter/tables.js';
import { audioRunning } from './audio.js';

const UPDATE_MS = 125; // the fire is measured and the next stretch of sound scheduled this often
const AHEAD = 0.25; // s of crackles and pops scheduled at a time (more than UPDATE_MS: no gaps between updates)
const HOLD = 0.6; // s: not updated for this long (frames have stopped), it fades by itself
const FADE = 0.05; // s: it gets two thirds of the way to silence in this time when told to stop
const STOP_MS = 2000; // silent for this long, its noise is switched off

// The crackle: soft clicks of bright noise at random times, sparse and soft for a small fire, dense for a big one.
// How much it crackles (0 to 1) grows with the square root of how much burns over that and CRACKLE_HALF: kindling
// (200 px² burning) crackles about 7 times a second, a heap of 30 pieces (4000) 22, a pile at its peak (35000) 33.
const CRACKLE_HALF = 6000; // px² burning (a stack of logs, materials.js BIG_FIRE)
const CRACKLE_MOST = 36; // crackles a second at most (each may bring a cluster: CLUSTER_MOST more)...
const CLICKS_MOST = 60; // ...and clicks a second at most, clusters and all
const CRACKLE_GAP = 0.006; // s between two clicks at least
const CRACKLE_SOFT = 0.07; // a click's loudness (its gain at the peak) in a small fire...
const CRACKLE_LOUD = 0.3; // ...and in a big one
const CLUSTER_MOST = 3; // a big fire's crackles come in little bursts of up to this many more clicks
const SPIT = 14; // clicks a second water on a fire adds at full sizzle (it spits)

// Pops: a knot of wood or a lump of coal cracking, a louder and lower knock now and then
const POP_HALF = 8000; // px² of wood and coal burning that make half the most pops a second
const POPS_MOST = 3; // pops a second at most
const POP_GAP = 0.12; // s between two pops at least
const POP_LOUD = 0.55; // a pop's loudness at most

// The roar: low rumbling noise that fades in with a big fire's size
const ROAR_FROM = 4000; // px² burning: no roar below this...
const ROAR_FULL = 30000; // ...and all of it from this (a pile at its peak)
const ROAR_LOUDEST = 0.45;
const ROAR_GLIDE = 0.35; // s: it gets two thirds of the way to a new loudness in this time
const ROAR_DULL = 160; // Hz: where its filter cuts off for a fire just big enough to roar...
const ROAR_OPEN = 520; // ...and for the biggest

// The sizzle: hissing bright noise, by how much water boils off a second (puffs of steam, steam() in materials.js)
const SIZZLE_HALF = 20; // puffs a second for half the loudest sizzle (a drop on a fire makes 2)
const SIZZLE_LOUDEST = 0.14;
const SIZZLE_DIES = 0.3; // s: it falls by two thirds in this time once the water stops
const SIZZLE_STEP = 0.03; // s between the changes in loudness that make it fizz
const SIZZLE_QUIET = 0.02; // below this it is over

const WOODY = FIRE_POPS; // what pops (each kind's firePops): 2 is coal, which pops higher and sharper

let voices = null; // { out, white, brown, crackle, crackleFilter, pop, popFilter, roar, roarFilter, sizzle, sizzleFilter }
let noiseOn = false; // are the noises switched on
let sounding = false; // is it playing (or was it last told to)
let quietAt = 0; // when it was last told to stop (ms)
let updatedAt = 0; // when it last measured the fire (ms)
let crackledTo = 0; // audio time crackles have been scheduled up to...
let poppedTo = 0; // ...pops...
let sizzledTo = 0; // ...and the sizzle's flutter
let lastClick = 0;
let lastPop = 0;
let steamed = 0; // puffs of steam since the last update
let sizzleLevel = 0;
let fizzing = false; // is the sizzle's flutter scheduled
let roarLevel = 0;
const told = { burning: 0, woody: 0, coal: 0, crackles: 0, pops: 0, crackleRate: 0, popRate: 0 };

// Its own random numbers (mulberry32), seeded from the clock the first time
let seed = 0;
function rand() {
    if (!seed) seed = (performance.now() * 1000) | 1;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// How long to the next of events coming at random, rate a second (a Poisson process)
const waitFor = rate => -Math.log(1 - rand()) / rate;

function makeVoices() {
    const out = new Tone.Gain(0).toDestination();
    const white = new Tone.Noise('white');
    const brown = new Tone.Noise('brown');
    const voice = (noise, type, frequency, Q) => {
        const gain = new Tone.Gain(0).connect(out);
        const filter = new Tone.Filter({ type, frequency, Q }).connect(gain);
        noise.connect(filter);
        return [gain, filter];
    };
    const [crackle, crackleFilter] = voice(white, 'highpass', 2500, 0.7);
    const [pop, popFilter] = voice(white, 'bandpass', 900, 2.5);
    const [sizzle, sizzleFilter] = voice(white, 'highpass', 5000, 0.5);
    const [roar, roarFilter] = voice(brown, 'lowpass', ROAR_DULL, 0.6);
    voices = { out, white, brown, crackle, crackleFilter, pop, popFilter, roar, roarFilter, sizzle, sizzleFilter };
}

// The triggers, on an object so a test can wrap them and log what sounds when (they only schedule gain changes)
export const fireVoices = {
    // A click at audio time t: peak its loudness, tau how fast it dies (s), hertz where its filter cuts off
    crackle(t, peak, tau, hertz) {
        const g = voices.crackle.gain;
        voices.crackleFilter.frequency.setValueAtTime(hertz, t);
        g.setTargetAtTime(peak, t, 0.0006);
        g.setTargetAtTime(0, t + 0.002, tau);
    },
    // A pop at audio time t: the same, through a narrower filter at hertz
    pop(t, peak, tau, hertz) {
        const g = voices.pop.gain;
        voices.popFilter.frequency.setValueAtTime(hertz, t);
        g.setTargetAtTime(peak, t, 0.0008);
        g.setTargetAtTime(0, t + 0.003, tau);
    },
    // The roar from audio time t: level 0 to 1, bright 0 (a dull rumble) to 1
    roar(t, level, bright) {
        voices.roar.gain.setTargetAtTime(ROAR_LOUDEST * level, t, ROAR_GLIDE);
        voices.roarFilter.frequency.setTargetAtTime(ROAR_DULL * Math.pow(ROAR_OPEN / ROAR_DULL, bright), t, ROAR_GLIDE);
    },
    // The sizzle's loudness from audio time t (0 to 1), reached quickly
    sizzle(t, level) {
        voices.sizzle.gain.setTargetAtTime(SIZZLE_LOUDEST * level, t, 0.01);
    },
    // Everything fades out from audio time t, and what was scheduled after it is dropped
    silence(t) {
        for (const gain of [voices.crackle, voices.pop, voices.roar, voices.sizzle, voices.out]) {
            gain.gain.cancelScheduledValues(t);
            gain.gain.setTargetAtTime(0, t, FADE);
        }
    }
};

// Water boiled off on a fire or a hot thing: puffs, how many puffs of steam it made. (This runs inside the
// physics step: it only counts.)
export function noteSteam(puffs) {
    if (state.audioEnabled && !state.menuPaused && !state.timePaused) steamed += puffs;
}

// Stops it now (a fade of FADE): the fire is out, or the game no longer plays
function hush() {
    steamed = 0;
    sizzleLevel = 0;
    fizzing = false;
    roarLevel = 0;
    if (!voices) return;
    const now = performance.now();
    if (sounding) {
        sounding = false;
        quietAt = now;
        try {
            fireVoices.silence(Tone.context.currentTime);
        } catch (e) {
            // Ignore audio hiccups
        }
    } else if (noiseOn && now - quietAt > STOP_MS) {
        noiseOn = false;
        try {
            voices.white.stop();
            voices.brown.stop();
        } catch (e) {
            // Ignore audio hiccups
        }
    }
}

// Every frame, with materials.js's burning bodies: cheap unless it is time to measure the fire again
export function fireSoundFrame(burning) {
    const playing = state.audioEnabled && state.gravityEnabled && !state.timePaused && !state.menuPaused
        && state.mode !== 'menu' && !document.hidden;
    if (!playing || (burning.size === 0 && steamed === 0 && sizzleLevel < SIZZLE_QUIET)) {
        if (sounding || noiseOn || steamed > 0) hush();
        return;
    }
    const now = performance.now();
    if (now - updatedAt < UPDATE_MS) return;
    const seconds = Math.min(0.5, (now - updatedAt) / 1000);
    updatedAt = now;
    if (!audioRunning()) {
        steamed = 0;
        return;
    }
    try {
        update(burning, seconds);
    } catch (e) {
        // Ignore audio hiccups
    }
}

function update(burning, seconds) {
    if (!voices) makeVoices();
    const at = Tone.now();
    if (!noiseOn) {
        voices.white.start(at);
        voices.brown.start(at);
        noiseOn = true;
    }
    if (!sounding) {
        // From silence: start the schedules afresh
        crackledTo = poppedTo = sizzledTo = at;
        lastClick = lastPop = 0;
        sounding = true;
    }

    // How much burns, and how much of it is wood and coal
    let total = 0;
    let crackly = 0;
    let woody = 0;
    let coal = 0;
    for (const b of burning) {
        const meta = b.customMeta;
        const size = (meta && meta.fireSize) || 0;
        total += size;
        const kind = WOODY[meta && meta.material];
        if (kind) {
            woody += size;
            if (kind === 2) coal += size;
        }
        const crackles = kindOf(meta && meta.material).fireCrackles; // (rubber 0.3: js/matter/solids.js)
        crackly += crackles !== undefined ? size * crackles : size;
    }

    // The output stays up while updates keep coming, and fades HOLD after the last
    const out = voices.out.gain;
    out.cancelScheduledValues(at);
    out.setTargetAtTime(1, at, FADE);
    out.setTargetAtTime(0, at + HOLD, FADE * 2);

    // The sizzle follows the steam: up at once, down slowly
    const steamRate = steamed / Math.max(seconds, UPDATE_MS / 1000);
    steamed = 0;
    sizzleLevel = Math.max(steamRate / (steamRate + SIZZLE_HALF), sizzleLevel * Math.exp(-seconds / SIZZLE_DIES));
    if (sizzleLevel < SIZZLE_QUIET) sizzleLevel = 0;

    const until = at + AHEAD;
    const k = Math.sqrt(crackly / (crackly + CRACKLE_HALF));
    told.burning = total;
    told.woody = woody;
    told.coal = coal;

    // Crackles: a click at random times, rate a second, loud by the fire's size, some loud and most soft
    const rate = Math.min(CRACKLE_MOST, CRACKLE_MOST * k + SPIT * sizzleLevel);
    told.crackleRate = rate;
    let t = Math.max(crackledTo, at);
    if (rate > 0.05) {
        const loud = CRACKLE_SOFT + (CRACKLE_LOUD - CRACKLE_SOFT) * k;
        let budget = Math.ceil(CLICKS_MOST * (until - t)); // (the cap, for the stretch scheduled now)
        for (;;) {
            t += waitFor(rate);
            if (t >= until || budget <= 0) break;
            t = Math.max(t, lastClick + CRACKLE_GAP);
            const u = rand();
            fireVoices.crackle(t, loud * (0.25 + 0.75 * u * u * u), 0.003 + 0.012 * rand(), 1500 + 4500 * rand());
            lastClick = t;
            budget--;
            told.crackles++;
            // A big fire's crackles come in little bursts
            if (rand() < k * k * 0.6) {
                const more = 1 + Math.floor(rand() * CLUSTER_MOST);
                for (let i = 0; i < more && budget > 0; i++) {
                    const c = lastClick + CRACKLE_GAP + 0.018 * rand();
                    if (c >= until) break;
                    fireVoices.crackle(c, loud * (0.15 + 0.35 * rand()), 0.002 + 0.006 * rand(), 2500 + 4000 * rand());
                    lastClick = c;
                    budget--;
                    told.crackles++;
                }
                t = lastClick;
            }
        }
    }
    crackledTo = until;

    // Pops from wood and coal: a few a second at most, now and then for a small fire
    const popRate = POPS_MOST * woody / (woody + POP_HALF);
    told.popRate = popRate;
    t = Math.max(poppedTo, at);
    if (popRate > 0.01) {
        for (;;) {
            t += waitFor(popRate);
            if (t >= until) break;
            t = Math.max(t, lastPop + POP_GAP);
            if (t >= until) break;
            const fromCoal = rand() * woody < coal;
            const hertz = fromCoal ? 1800 + 1800 * rand() : 550 + 1000 * rand();
            const peak = POP_LOUD * (0.5 + 0.5 * rand());
            fireVoices.pop(t, peak, fromCoal ? 0.012 + 0.012 * rand() : 0.02 + 0.03 * rand(), hertz);
            // Often a second, smaller crack right after
            if (rand() < 0.5) fireVoices.pop(t + 0.012 + 0.03 * rand(), peak * 0.4, 0.01 + 0.015 * rand(), hertz * 1.3);
            lastPop = t;
            told.pops++;
        }
    }
    poppedTo = until;

    // The roar fades in with the fire's size, and flickers
    const r = Math.max(0, Math.min(1, (total - ROAR_FROM) / (ROAR_FULL - ROAR_FROM)));
    roarLevel = r;
    fireVoices.roar(at, r > 0 ? r * (0.8 + 0.4 * rand()) : 0, Math.min(1, r * (0.7 + 0.5 * rand())));

    // The sizzle fizzes: its loudness jumps about around its level
    t = Math.max(sizzledTo, at);
    if (sizzleLevel > 0) {
        for (; t < until; t += SIZZLE_STEP) fireVoices.sizzle(t, sizzleLevel * (0.35 + 0.65 * rand()));
        fizzing = true;
    } else if (fizzing) {
        fireVoices.sizzle(t, 0);
        fizzing = false;
    }
    sizzledTo = Math.max(t, until);
}

// What the fire sound is doing, for a look from the console (a sound can't be checked any other way): made,
// noise (switched on) and sounding; what it measured (burning: px² by strength, woody: of wood and coal, coal);
// crackleRate and popRate a second; roar and sizzle (0 to 1); crackles and pops scheduled since the page loaded.
export function fireSoundState() {
    return { made: !!voices, noise: noiseOn, sounding, ...told, roar: roarLevel, sizzle: sizzleLevel };
}

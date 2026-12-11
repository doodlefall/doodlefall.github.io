// What a hole sounds like: a low drone that follows the matter in its disc, and what it eats on the way down.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// All black holes share one drone, and the busiest of them sets it: a quiet hum when nothing is near,
// louder, higher and brighter as matter circles it and falls in, deeper the stronger the hole. Nothing
// sounds while gravity is off, time is stopped or a menu is open. A meal of some size is a short note
// sliding down, deeper the bigger the meal; an eaten note block plays its own note, sliding down an octave.
// Nothing here is kept on a hole, and nothing is made or played until sound is on (audio/audio.js).
import { playSlideNote, setHoleDrone } from '../../audio/audio.js';
import { state } from '../../core/state.js';
import { powerOf } from './size.js';

// The drone
const HUM = 0.16; // how loud it is (0 to 1) for a hole with nothing near
const FED_HALF = 1500; // px² eaten lately (well.fed) that take it half way from the hum to full
const CIRCLING_FULL = 120; // steps of matter in the disc and none eaten (well.hungry): as tense as it gets
const CIRCLING_SHARE = 0.5; // how far circling matter alone raises it; matter falling in raises it all the way
const DRONE_HERTZ = 65.4; // the hum of a hole of strength 1 (the C two octaves below middle C)
const DRONE_DEEPER = 0.25; // octaves lower for each step of strength above 1, and higher below
const DRONE_LOWEST = 36; // Hz: the hum of the strongest hole (speakers give little below this)
const DRONE_HIGHEST = 82; // Hz: ...and of the weakest
const DRONE_RISE = 1; // octaves it climbs from the hum to full

// A meal's note
const GULP_AREA = 150; // px²: less than this (a drop, a crumb) adds up with what follows before it sounds
const GULP_BIGGEST = 6000; // px²: a meal this big sounds as deep, long and loud as any
const GULP_GAP_MS = 130; // between two of them
const GULP_FORGET = 30; // steps with nothing eaten after which crumbs no longer add up
const GULP_HIGH = 392; // Hz: where the note of the smallest meal starts...
const GULP_LOW = 110; // ...and of the biggest
const GULP_FALL = 0.45; // it slides down to this much of where it started
const BLOCK_GAP_MS = 180; // between two notes of note blocks (a block goes down in several bites)
const BLOCK_SECONDS = 0.6; // how long a note block's note takes to slide down its octave

let sipped = 0; // px² eaten since the last note
let lastMealStep = 0;
let lastGulpAt = 0;
let lastBlockAt = 0;

// How much is going on at a hole, 0 to 1
function busyOf(well) {
    const fed = well.fed > 0 ? well.fed : 0;
    const falling = fed / (fed + FED_HALF);
    const circling = Math.min(1, (well.hungry || 0) / CIRCLING_FULL) * CIRCLING_SHARE;
    return falling + (1 - falling) * circling;
}

// A shot from the hole gun is over too soon to have a hum of its own
const drones = well => well.mode === 'pull' && !well.shot;

export const voiceFeature = {
    // (This runs inside the physics step: nothing random here.)
    ate(meal) {
        if (!state.audioEnabled) return;
        const now = performance.now();
        const note = meal.body && meal.body.customMeta && meal.body.customMeta.note;
        if (note) {
            if (now - lastBlockAt < BLOCK_GAP_MS) return;
            lastBlockAt = now;
            playSlideNote(note, 0.6, BLOCK_SECONDS, 0.5, 1);
            return;
        }
        if (!(meal.area > 0)) return;
        if (state.stepCounter - lastMealStep > GULP_FORGET || state.stepCounter < lastMealStep) sipped = 0;
        lastMealStep = state.stepCounter;
        sipped += meal.area;
        if (sipped < GULP_AREA || now - lastGulpAt < GULP_GAP_MS) return;
        lastGulpAt = now;
        const size = Math.min(1, Math.log(sipped / GULP_AREA) / Math.log(GULP_BIGGEST / GULP_AREA));
        sipped = 0;
        playSlideNote(GULP_HIGH * Math.pow(GULP_LOW / GULP_HIGH, size), 0.3 + 0.45 * size, 0.16 + 0.22 * size, GULP_FALL);
    },

    // The last black hole is gone (erased, evaporated, the scene cleared): the drone stops now, not a frame later
    removed() {
        if (!state.attractors.some(drones)) setHoleDrone(0);
    },

    // Every frame: the drone follows the busiest black hole
    drawOnce() {
        const wells = state.attractors;
        let busiest = -1;
        let power = 1;
        // (behind the menus the demo scene plays on, but its hole doesn't drone there for ever)
        if (wells.length > 0 && state.audioEnabled && state.gravityEnabled && !state.timePaused && !state.menuPaused
            && state.mode !== 'menu') {
            for (let i = 0; i < wells.length; i++) {
                const well = wells[i];
                if (!drones(well)) continue;
                const busy = busyOf(well);
                if (busy > busiest) {
                    busiest = busy;
                    power = powerOf(well);
                }
            }
        }
        if (busiest < 0) {
            setHoleDrone(0);
            return;
        }
        const hum = Math.max(DRONE_LOWEST, Math.min(DRONE_HIGHEST, DRONE_HERTZ * Math.pow(2, (1 - power) * DRONE_DEEPER)));
        setHoleDrone(HUM + (1 - HUM) * busiest, hum * Math.pow(2, busiest * DRONE_RISE), busiest);
    }
};

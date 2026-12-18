// How sharp the canvas is: canvas pixels per screen pixel. High graphics starts at the screen's own (2 at
// most) and steps down while the graphics card can't keep up; low graphics stays at 1. On an ordinary
// screen (1 pixel per pixel) there is nothing to step down to, and nothing here does anything.
import { settings } from '../core/settings.js';
import { MAX_DPR, setDprLimit } from '../core/view.js';
import { resizeCanvas } from '../physics/arena.js';

const WINDOW = 60; // frames looked at together
const SKIP_MS = 100; // a frame longer than this is a pause (a hidden tab, a hitch), not a slow frame
const SLOW_MS = 20.5; // an average frame longer than this (under about 49 a second) is too slow...
const SCRIPT_SHARE = 0.6; // ...and it is the card's doing when the script takes less than this share of it
const SLOW_WINDOWS = 2; // this many slow windows in a row before stepping down
const GAIN = 0.9; // a step down has to cut the frame time to this much of what it was, or it is undone
const SETTLE_MS = 1500; // frames don't count for this long after the canvas changes size
const RETRY_MS = 30000; // wait this long before trying a sharper canvas again; doubles each time that fails
const RETRY_MAX_MS = 480000;
const REST_MS = 120000; // after a step down that didn't help, leave the canvas alone this long; doubles too
const REST_MAX_MS = 1800000;

let steps = [1]; // the sharpness to use, from the screen's own down to 1
let level = 0;
let top = 0; // the screen's own sharpness the steps were made for
let phase = 'watch'; // 'watch', 'stepped' (just went down: did it help?) or 'retried' (just went back up)
let frames = 0;
let frameSum = 0;
let scriptSum = 0;
let slowWindows = 0;
let before = 0; // the average frame time before the last step down
let ignoreUntil = 0;
let retryAt = 0;
let retryMs = RETRY_MS;
let restUntil = 0;
let restMs = REST_MS;

function clearWindow() {
    frames = 0;
    frameSum = 0;
    scriptSum = 0;
}

function setLevel(to, now) {
    level = to;
    setDprLimit(steps[level]);
    resizeCanvas();
    ignoreUntil = now + SETTLE_MS;
    clearWindow();
    slowWindows = 0;
}

// The steps for this screen and quality, starting again from the sharpest
function startOver(now) {
    top = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (settings.graphics.quality === 'low') steps = [1];
    else steps = top > 1.5 ? [top, 1.5, 1] : top > 1 ? [top, 1] : [MAX_DPR];
    phase = 'watch';
    retryMs = RETRY_MS;
    restMs = REST_MS;
    restUntil = 0;
    setLevel(0, now);
}

// The graphics quality as set in Options: the page knows it (css/styles.css drops the blur behind the
// panels on low) and the canvas is sized for it
export function applyGraphicsQuality() {
    document.body.dataset.graphics = settings.graphics.quality;
    startOver(performance.now());
}

// Once per frame, before anything is drawn: how long the last frame took from the one before, and how much
// of that the script itself used
export function resolutionFrame(frameMs, scriptMs, now = performance.now()) {
    if (Math.min(window.devicePixelRatio || 1, MAX_DPR) !== top) startOver(now); // moved to another screen
    if (steps.length < 2 || now < ignoreUntil || frameMs > SKIP_MS) return;
    frames++;
    frameSum += frameMs;
    scriptSum += scriptMs;
    if (frames < WINDOW) return;
    const frame = frameSum / frames;
    const slow = frame > SLOW_MS && scriptSum / frames < SCRIPT_SHARE * frame;
    clearWindow();

    if (phase === 'stepped') {
        phase = 'watch';
        if (frame <= before * GAIN) {
            retryAt = now + retryMs;
        } else {
            // The pixels weren't what was slow (the browser may be holding the frame rate down): go back
            restUntil = now + restMs;
            restMs = Math.min(REST_MAX_MS, restMs * 2);
            setLevel(level - 1, now);
        }
        return;
    }
    if (phase === 'retried') {
        phase = 'watch';
        if (slow) {
            retryMs = Math.min(RETRY_MAX_MS, retryMs * 2);
            retryAt = now + retryMs;
            setLevel(level + 1, now);
        } else {
            retryMs = RETRY_MS;
            retryAt = now + retryMs;
        }
        return;
    }
    if (slow && level < steps.length - 1 && now >= restUntil) {
        if (++slowWindows >= SLOW_WINDOWS) {
            before = frame;
            phase = 'stepped';
            setLevel(level + 1, now);
        }
        return;
    }
    slowWindows = 0;
    if (!slow && level > 0 && now >= retryAt) {
        phase = 'retried';
        setLevel(level - 1, now);
    }
}

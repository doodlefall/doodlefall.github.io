// The FPS counter in the bottom-left corner, and the frame meter: where each frame's time goes (physics, liquids,
// the rest of the drawing), for tuning.
// Off unless the address has ?perf in it (e.g. /?perf#sandbox) or F2 is pressed. While off it costs a flag
// check per frame. The times are the script's own: time the graphics card spends shows only in the frame
// time, so a slow frame with small numbers under it means the card is the limit.

export const perf = { on: false };

const SHOW_EVERY_MS = 500;
let panel = null;
let sums = {}; // section -> ms, this frame
const notes = {}; // label -> the latest text
let shown = null; // what has added up since the panel was last written

function freshWindow() {
    return { since: performance.now(), frames: 0, frameMs: 0, worst: 0, steps: 0, bodies: 0, sections: {} };
}

// Time spent in a part of the frame: 'physics', 'draw' (all of it) or 'liquids' (a part of draw)
export function perfAdd(section, ms) {
    if (perf.on) sums[section] = (sums[section] || 0) + ms;
}

// Something to show beside the times, e.g. which liquid renderer ran
export function perfNote(label, text) {
    if (perf.on) notes[label] = text;
}

// Once per frame: frameMs since the last frame, how many physics steps it ran and how many bodies there are
export function perfFrame(frameMs, steps, bodies) {
    if (!perf.on) return;
    shown.frames++;
    shown.frameMs += frameMs;
    shown.worst = Math.max(shown.worst, frameMs);
    shown.steps += steps;
    shown.bodies = bodies;
    for (const key in sums) shown.sections[key] = (shown.sections[key] || 0) + sums[key];
    sums = {};
    const now = performance.now();
    if (now - shown.since < SHOW_EVERY_MS) return;
    const n = shown.frames;
    const avg = key => (shown.sections[key] || 0) / n;
    const ms = x => x.toFixed(1).padStart(5);
    const frame = shown.frameMs / n;
    panel.textContent = [
        `${Math.round(1000 / frame)} fps   frame ${frame.toFixed(1)} ms (worst ${shown.worst.toFixed(1)})`,
        `physics ${ms(avg('physics'))} ms   ${(shown.steps / n).toFixed(1)} steps a frame`,
        `liquids ${ms(avg('liquids'))} ms   ${notes.liquids || 'none'}`,
        `drawing ${ms(Math.max(0, avg('draw') - avg('liquids')))} ms   everything else (backdrop ${notes.backdrop || 'drawn'})`,
        `bodies ${shown.bodies}   drops ${notes.drops || 0}`,
        `canvas ${notes.canvas || ''}   ${notes.scene || ''}`
    ].join('\n');
    notes.liquids = '';
    notes.drops = 0;
    shown = freshWindow();
}

export function setPerfMeter(on) {
    perf.on = on;
    if (on && !panel) {
        panel = document.createElement('pre');
        panel.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;margin:0;padding:6px 9px;'
            + 'font:11px/1.4 "JetBrains Mono",monospace;color:#a7f3d0;background:rgba(9,9,11,0.85);'
            + 'border:1px solid rgba(255,255,255,0.12);border-radius:6px;pointer-events:none;white-space:pre';
        document.body.appendChild(panel);
    }
    if (panel) panel.style.display = on ? 'block' : 'none';
    showFpsCounter();
    if (on) {
        sums = {};
        shown = freshWindow();
        panel.textContent = 'measuring…';
    }
}

// ---- The FPS counter: a small figure in the bottom-left corner, always on (the meter, when open, takes its place)
const FPS_EVERY_MS = 500;
let fpsEl = null;
let fpsValue = null;
let fpsFrames = 0;
let fpsSince = 0;
let fpsShown = -1;

// Once per frame, with the frame's time stamp
export function fpsFrame(now) {
    if (!fpsEl) return;
    fpsFrames++;
    if (!fpsSince) fpsSince = now;
    const span = now - fpsSince;
    if (span < FPS_EVERY_MS) return;
    const fps = Math.round((fpsFrames * 1000) / span);
    fpsFrames = 0;
    fpsSince = now;
    if (fps === fpsShown) return;
    fpsShown = fps;
    fpsValue.textContent = fps;
    fpsValue.style.color = fps >= 55 ? '#6ee7b7' : fps >= 30 ? '#fcd34d' : '#fca5a5';
}

// ---- Something that wants every frame's times (scene/benchmarks.js), or null
let frameWatcher = null;

export function watchFrames(fn) {
    frameWatcher = fn;
}

// At the end of each frame: its time since the last one, the physics' time in it, the physics steps it ran, the
// script's whole time in it, and how many bodies there are
export function frameDone(frameMs, physicsMs, steps, scriptMs, bodies) {
    if (frameWatcher) frameWatcher(frameMs, physicsMs, steps, scriptMs, bodies);
}

function showFpsCounter() {
    if (fpsEl) fpsEl.style.display = perf.on ? 'none' : '';
}

export function initPerfMeter() {
    fpsEl = document.getElementById('fpsCounter');
    fpsValue = document.getElementById('fpsValue');
    showFpsCounter();
    if (new URLSearchParams(location.search).has('perf')) setPerfMeter(true);
    window.addEventListener('keydown', e => {
        if (e.key !== 'F2' || e.repeat) return;
        e.preventDefault();
        setPerfMeter(!perf.on);
    });
}

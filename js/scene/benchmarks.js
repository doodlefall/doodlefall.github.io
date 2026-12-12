// The benchmarks (pause menu → Load a preset → Benchmarks): a stress test (scene/stress-presets.js) run with
// gravity on for 10 seconds, after a second to settle in, timed from the render loop's own frames. A card in the
// bottom-left corner shows how each went: frames a second, the slowest frame, the script's time a frame and how
// much of that was physics, and how fast the world moved against real time (under 100% the physics fell behind
// and the game went into slow motion). Frames while paused, behind a menu or in a hidden tab don't count.
import { worldAdd } from '../core/engine.js';
import { watchFrames } from '../core/perf.js';
import { state } from '../core/state.js';
import { clearCanvas } from './editing.js';
import { setGravityState } from './simulation.js';
import { buildStressPreset } from './stress-presets.js';
import { showToast } from '../ui/toast.js';

// [name, label, stress test]
export const BENCHMARKS = [
    ['shapes', 'Shapes', 'avalanche'],
    ['liquids', 'Liquids', 'flood'],
    ['ropes', 'Ropes', 'ropes'],
    ['fire', 'Fire', 'inferno']
];

const WARM_UP_MS = 1000;
const MEASURE_MS = 10000;
const STEP_MS = 1000 / 60;
const LONGEST_FRAME_MS = 500; // longer is a stall or a hidden tab, not a frame

let run = null; // { queue, results, current }

// Runs one benchmark by name, or 'all' of them in turn
export function startBenchmark(which) {
    stopBenchmark();
    const queue = which === 'all' ? BENCHMARKS.slice() : BENCHMARKS.filter(b => b[0] === which);
    if (!queue.length) return;
    run = { queue, results: [], current: null, total: queue.length };
    next();
}

// Stops a benchmark that is running (its card keeps what it measured); with a reason, says why
export function stopBenchmark(reason = '') {
    if (!run) return;
    watchFrames(null);
    const stopped = run;
    run = null;
    renderCard(stopped, 'Stopped');
    if (reason) showToast(reason);
}

function next() {
    const bench = run.queue.shift();
    if (!bench) return finish();
    const [, label, preset] = bench;
    clearCanvas(true);
    worldAdd(buildStressPreset(preset).list);
    setGravityState(true, true);
    run.current = { label, warm: 0, ms: 0, frames: 0, worst: 0, script: 0, physics: 0, steps: 0, bodies: 0 };
    watchFrames(onFrame);
    renderCard(run);
}

function onFrame(frameMs, physicsMs, steps, scriptMs, bodies) {
    if (state.mode !== 'sandbox') return stopBenchmark('Benchmark stopped: you left the sandbox');
    if (!state.gravityEnabled) return stopBenchmark('Benchmark stopped: gravity was turned off');
    if (bodies === 0) return stopBenchmark('Benchmark stopped: the scene was cleared');
    if (state.timePaused || state.menuPaused || frameMs > LONGEST_FRAME_MS) return;
    const c = run.current;
    if (c.warm < WARM_UP_MS) {
        c.warm += frameMs;
        return;
    }
    c.ms += frameMs;
    c.frames++;
    c.worst = Math.max(c.worst, frameMs);
    c.script += scriptMs;
    c.physics += physicsMs;
    c.steps += steps;
    c.bodies = bodies;
    if (c.frames % 20 === 0) renderCard(run);
    if (c.ms < MEASURE_MS) return;
    run.results.push(resultOf(c));
    watchFrames(null);
    const same = run;
    setTimeout(() => { if (run === same) next(); }); // after this frame, not inside it, and only if not stopped since
}

function resultOf(c) {
    return {
        benchmark: c.label,
        fps: Math.round((c.frames * 1000) / c.ms),
        worstMs: Math.round(c.worst),
        scriptMs: +(c.script / c.frames).toFixed(1),
        physicsMs: +(c.physics / c.frames).toFixed(1),
        speed: Math.round((c.steps * STEP_MS * 100) / (c.ms * state.timeScale)),
        bodies: c.bodies
    };
}

function finish() {
    const done = run;
    run = null;
    watchFrames(null);
    renderCard(done, 'Done');
    console.table(done.results);
    if (done.results.length === 1) {
        const r = done.results[0];
        showToast(`Benchmark ${r.benchmark}: ${r.fps} fps, physics ${r.physicsMs} ms a frame`);
    } else {
        showToast('Benchmarks done');
    }
}

// ---- The card -------------------------------------------------------------------------------------------
const fpsColor = fps => (fps >= 55 ? 'text-emerald-300' : fps >= 30 ? 'text-amber-300' : 'text-rose-300');
const speedColor = speed => (speed >= 98 ? 'text-zinc-300' : speed >= 80 ? 'text-amber-300' : 'text-rose-300');

function renderCard(r, status = '') {
    const card = document.getElementById('benchCard');
    if (!card) return;
    let heading = status;
    if (!status && r.current) {
        const c = r.current;
        const at = c.warm < WARM_UP_MS ? 'settling in' : `${Math.min(10, Math.floor(c.ms / 1000))} of 10 s`;
        const of = r.total > 1 ? ` (${r.results.length + 1} of ${r.total})` : '';
        heading = `${c.label}${of}: ${at}`;
    }
    const rows = r.results.map(x => `
        <tr>
            <td class="py-0.5 pr-2 text-zinc-200">${x.benchmark}</td>
            <td class="py-0.5 pr-2 text-right font-semibold ${fpsColor(x.fps)}">${x.fps}</td>
            <td class="py-0.5 pr-2 text-right">${x.worstMs}</td>
            <td class="py-0.5 pr-2 text-right">${x.scriptMs}</td>
            <td class="py-0.5 pr-2 text-right">${x.physicsMs}</td>
            <td class="py-0.5 text-right ${speedColor(x.speed)}">${x.speed}%</td>
        </tr>`).join('');
    card.innerHTML = `
        <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="font-semibold text-zinc-100">Benchmark <span class="font-normal text-zinc-400">· ${heading}</span></span>
            <button data-close class="px-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer" title="Close">✕</button>
        </div>
        ${rows ? `<table class="w-full font-mono-code text-[11px] text-zinc-400">
            <thead><tr class="text-[10px] text-zinc-500">
                <th class="text-left font-normal pr-2">scene</th><th class="text-right font-normal pr-2">fps</th>
                <th class="text-right font-normal pr-2" title="The slowest frame, in ms">worst</th>
                <th class="text-right font-normal pr-2" title="The script's time a frame, in ms (physics and drawing)">cpu</th>
                <th class="text-right font-normal pr-2" title="Of which physics, in ms a frame">phys</th>
                <th class="text-right font-normal" title="How fast the world moved against real time">speed</th>
            </tr></thead>
            <tbody>${rows}</tbody>
        </table>` : '<p class="text-[11px] text-zinc-500">Measuring with gravity on; frames while paused don\'t count.</p>'}`;
    card.querySelector('[data-close]').addEventListener('click', () => {
        stopBenchmark();
        card.classList.add('hidden');
    });
    card.classList.remove('hidden');
}

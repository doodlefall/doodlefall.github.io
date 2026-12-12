// Where a fire scene's time goes (docs/fire-and-materials.md, stage 6). The game doesn't load this module: import
// it from the console on the Sandbox screen, served by dev/serve.py (it lets the page use the JS Self-Profiling
// API, which a plain static server doesn't):
//     const sp = await import('/js/dev/firespeed.js');
//     const r = await sp.profile('pile-lava', 40);   // ms a step and a frame (mean, worst), and where they go
//     r.step.files, r.step.fns, r.frame.files ...      // sampled time by module and by function, in ms
//     await sp.compare('pile-lava', 20, '/dev/lab/main/js/dev/firelab.js')   // older code in the same tab, in turns
// A scene is built and stepped as firelab.js does (Math.random seeded the same way), a frame drawn after every
// step. The profiler samples every few ms; time is put down to the step or the frame it fell in, then to the
// module of the function running (self) and to each function on the stack (total). Long runs give the page a
// breath every second of scene time, so start one without awaiting it and read window.fireSpeed later.
const SEED = 20240229;

function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const pause = () => new Promise(done => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => done();
    channel.port2.postMessage(0);
});
const r2 = x => Math.round(x * 100) / 100;
const r3 = x => Math.round(x * 1000) / 1000;

// A module's short name: the path under js/ (or the vendor folder) of a resource
function fileOf(url) {
    if (!url) return '(native)';
    const m = url.match(/\/(js\/.*|vendor\/[^/]+)/);
    return m ? m[1].replace(/^.*?\/lab\/[^/]+\//, '') : url;
}

// Steps (and draws) one scene with the lab at labPath, timing each step and frame; the profiler, if asked, samples
// the whole run. Returns { steps: [ms], frames: [ms], windows: [[t0, t1, 'step' | 'frame']], trace, bodiesMost }
async function stepScene(labPath, name, seconds, { frames = true, sample = true, interval = 1 } = {}) {
    const lab = await import(labPath);
    const engineMod = await import(labPath.replace('dev/firelab.js', 'core/engine.js'));
    const { stepTimes } = await import(labPath.replace('dev/firelab.js', 'physics/box2d/step.js'));
    for (const k in stepTimes) if (k !== 'on') stepTimes[k] = 0;
    stepTimes.on = true;
    const was = Math.random;
    const steps = [];
    const frameMs = [];
    const windows = [];
    let bodiesMost = 0;
    let profiler = null;
    Math.random = seeded(SEED);
    try {
        await lab.build(name);
        if (sample && typeof Profiler === 'function') profiler = new Profiler({ sampleInterval: interval, maxBufferSize: 1e6 });
        const total = Math.round(seconds * 60);
        for (let i = 1; i <= total; i++) {
            const t0 = performance.now();
            lab.step(1);
            const t1 = performance.now();
            steps.push(t1 - t0);
            windows.push([t0, t1, 'step']);
            if (frames) {
                const f0 = performance.now();
                lab.frame();
                const f1 = performance.now();
                frameMs.push(f1 - f0);
                windows.push([f0, f1, 'frame']);
            }
            const n = engineMod.Composite.allBodies(engineMod.world).length;
            if (n > bodiesMost) bodiesMost = n;
            if (i % 60 === 0) await pause();
        }
    } finally {
        const trace = profiler ? await profiler.stop() : null;
        stepTimes.on = false;
        lab.done();
        Math.random = was;
        stepScene.last = { trace };
    }
    // Box2D's part of a step (box2d/step.js): passing the game's changes in, its own step, writing back where
    // everything went, the joints, the contacts; ms a step
    const box2d = {};
    for (const k in stepTimes) if (k !== 'on' && k !== 'steps') box2d[k] = r3(stepTimes[k] / Math.max(1, stepTimes.steps));
    return { steps, frames: frameMs, windows, trace: stepScene.last.trace, bodiesMost, box2d };
}

function stats(list) {
    if (list.length === 0) return null;
    const sorted = [...list].sort((a, b) => a - b);
    const sum = list.reduce((s, x) => s + x, 0);
    return { mean: r3(sum / list.length), p95: r2(sorted[Math.floor(sorted.length * 0.95)]), worst: r2(sorted[sorted.length - 1]), total: Math.round(sum) };
}

// The samples, put down to the window they fell in ('step', 'frame', or nothing between): ms by module (self) and by
// function (total: once a sample for each function on its stack; self: the one running)
function attribute(trace, windows) {
    const out = { step: { files: {}, fns: {}, self: {} }, frame: { files: {}, fns: {}, self: {} } };
    if (!trace || trace.samples.length < 2) return out;
    const samples = trace.samples;
    const ms = (samples[samples.length - 1].timestamp - samples[0].timestamp) / (samples.length - 1);
    out.msPerSample = r3(ms);
    const key = f => `${f.name || '(anon)'} ${fileOf(trace.resources[f.resourceId])}:${f.line ?? ''}`;
    let w = 0;
    for (const s of samples) {
        while (w < windows.length && windows[w][1] < s.timestamp) w++;
        if (w >= windows.length || windows[w][0] > s.timestamp || s.stackId === undefined) continue;
        const bucket = out[windows[w][2]];
        let id = s.stackId;
        const top = trace.frames[trace.stacks[id].frameId];
        const file = fileOf(trace.resources[top.resourceId]);
        bucket.files[file] = (bucket.files[file] || 0) + ms;
        const topKey = key(top);
        bucket.self[topKey] = (bucket.self[topKey] || 0) + ms;
        const seen = new Set();
        while (id !== undefined) {
            const k = key(trace.frames[trace.stacks[id].frameId]);
            if (!seen.has(k)) {
                seen.add(k);
                bucket.fns[k] = (bucket.fns[k] || 0) + ms;
            }
            id = trace.stacks[id].parentId;
        }
    }
    const sortObj = (o, n) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]));
    for (const p of ['step', 'frame']) {
        out[p].files = sortObj(out[p].files, 40);
        out[p].fns = sortObj(out[p].fns, 80);
        out[p].self = sortObj(out[p].self, 50);
    }
    return out;
}

// A scene's ms a step and a frame (mean, p95, worst, total), the most bodies at once, and where the time went
export async function profile(name, seconds = 40, { labPath = '/js/dev/firelab.js', frames = true, sample = true, interval = 1 } = {}) {
    window.fireSpeed = { running: name };
    const run = await stepScene(labPath, name, seconds, { frames, sample, interval });
    const where = attribute(run.trace, run.windows);
    const out = {
        scene: name,
        seconds,
        bodiesMost: run.bodiesMost,
        box2d: run.box2d,
        msPerSample: where.msPerSample,
        step: { ...stats(run.steps), ...where.step },
        frame: frames ? { ...stats(run.frames), ...where.frame } : null
    };
    window.fireSpeed = out;
    return out;
}

// Two copies of the code (their firelabs, each under dev/lab/<name>/ with its js/, vendor/ and levels/), the same
// scene stepped in turns, chunk steps at a time, each drawing a frame after every step: ms a step and a frame, mean
// and worst, for each. Both worlds are built first; the turns give each the same share of whatever else the machine
// is doing; from: the second the timing starts at (the steps before it are stepped, not timed). Compare two copies rather than a copy with the page's own code: a copy's modules are set up only as far
// as importing them goes (its view is at scale 1, say), so the page's own code would be measured on other terms.
export async function compare(name, seconds = 20, { newLab = '/dev/lab/new/js/dev/firelab.js', oldLab = '/dev/lab/main/js/dev/firelab.js', chunk = 60, frames = true, from = 0 } = {}) {
    const labs = { new: await import(newLab), old: await import(oldLab) };
    // (each copy's Box2D step times, box2d/step.js, and its world's body count)
    const split = { new: (await import(newLab.replace('dev/firelab.js', 'physics/box2d/step.js'))).stepTimes,
        old: (await import(oldLab.replace('dev/firelab.js', 'physics/box2d/step.js'))).stepTimes };
    const engines = { new: await import(newLab.replace('dev/firelab.js', 'core/engine.js')), old: await import(oldLab.replace('dev/firelab.js', 'core/engine.js')) };
    for (const k of ['new', 'old']) {
        for (const p in split[k]) if (p !== 'on') split[k][p] = 0;
        split[k].on = true;
    }
    const times = { new: { steps: [], frames: [], bodies: 0 }, old: { steps: [], frames: [], bodies: 0 } };
    // Each lab keeps its own world, so each is built in turn and stepped in turn: build, step a chunk, and so on.
    // A lab's world is its own module graph's: building one doesn't touch the other's.
    const was = Math.random;
    const rand = { new: seeded(SEED), old: seeded(SEED) };
    window.fireSpeed = { running: `compare ${name}` };
    try {
        for (const k of ['new', 'old']) {
            Math.random = rand[k];
            await labs[k].build(name);
        }
        const total = Math.round(seconds * 60);
        for (let done = 0; done < total; done += chunk) {
            for (const k of ['new', 'old']) {
                Math.random = rand[k];
                for (let i = 0; i < chunk && done + i < total; i++) {
                    const timed = done + i >= from * 60; // (from: seconds into the scene that timing starts at)
                    split[k].on = timed;
                    const t0 = performance.now();
                    labs[k].step(1);
                    const t1 = performance.now();
                    if (!timed) continue;
                    times[k].steps.push(t1 - t0);
                    const n = engines[k].Composite.allBodies(engines[k].world).length;
                    if (n > times[k].bodies) times[k].bodies = n;
                    if (frames) {
                        labs[k].frame();
                        times[k].frames.push(performance.now() - t1);
                    }
                }
                await pause();
            }
        }
    } finally {
        Math.random = was;
        split.new.on = split.old.on = false;
        labs.new.done();
        labs.old.done();
    }
    const out = { scene: name, seconds };
    for (const k of ['new', 'old']) {
        const box2d = {};
        for (const p in split[k]) if (p !== 'on' && p !== 'steps') box2d[p] = r3(split[k][p] / Math.max(1, split[k].steps));
        out[k] = { step: stats(times[k].steps), frame: frames ? stats(times[k].frames) : null, bodiesMost: times[k].bodies, box2d };
    }
    out.stepRatio = r3(out.new.step.mean / out.old.step.mean);
    if (frames) out.frameRatio = r3(out.new.frame.mean / out.old.frame.mean);
    window.fireSpeed = out;
    return out;
}

// Two ways of drawing in the page's own code, frame by frame: the scene is stepped once, then a frame drawn after
// a() and timed, then one after b() and timed, so both see the same world and the same machine. a and b set the
// drawing up (render/liquids.js setLiquidRenderer, say); drawing keeps its own state from frame to frame (the fire's
// heat, the sparks), which both share. ms a frame for each: mean, p95, worst.
export async function compareFrames(name, seconds, a, b) {
    const lab = await import('/js/dev/firelab.js');
    const was = Math.random;
    const times = { a: [], b: [] };
    window.fireSpeed = { running: `compareFrames ${name}` };
    Math.random = seeded(SEED);
    try {
        await lab.build(name);
        const total = Math.round(seconds * 60);
        for (let i = 1; i <= total; i++) {
            lab.step(1);
            for (const [k, set] of [['a', a], ['b', b]]) {
                set();
                const t0 = performance.now();
                lab.frame();
                times[k].push(performance.now() - t0);
            }
            if (i % 60 === 0) await pause();
        }
    } finally {
        a();
        lab.done();
        Math.random = was;
    }
    const out = { scene: name, seconds, a: stats(times.a), b: stats(times.b) };
    out.ratio = r3(out.a.mean / out.b.mean);
    window.fireSpeed = out;
    return out;
}

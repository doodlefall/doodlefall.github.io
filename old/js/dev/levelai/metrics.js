// Level AI, stage 4 (docs/level-ai.md): how hard a solved level is, measured, and a model from those measures to
// the stars on a level's card (difficulty 1 to 5), fitted on the campaign. From the console:
//     const m = await import('/js/dev/levelai/metrics.js');
//     m.start();  m.status();                  // measure every level with a saved solution, in the background,
//                                              // then fit the model: dev/lab/levelai-metrics.json
//     m.predict(features)                      // the stars a level with these measures would get
// The measures, per level:
//   randomRate  the share of the solver's first, random guesses (at the solution's piece count) that solve it
//   effort      ln of the simulations the solver needed (from the solution file)
//   fiddly      1 - robustness: how much a nudge spoils the solution
//   pieces      pieces the solution needs
//   seconds     how long the solution takes to get the ball home
import { LEVEL_FILES } from '../../challenges/levels.js';
import { quietly, saveLab, seededRandom, simulate } from './harness.js';
import { loadSolution } from './solution.js';
import { levelContext, randomCandidate, solverTools, toAction } from './solver.js';

const nextTask = () => new Promise(resolve => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(0);
});

// The share of n random guesses with k pieces that solve the level
export function randomRate(def, k, n = 60, seed = 5) {
    const tools = solverTools(def);
    if (k === 0 || tools.length === 0) return 1;
    const { ctx, field } = levelContext(def);
    const rand = seededRandom(seed);
    let ok = 0;
    quietly(() => {
        for (let i = 0; i < n; i++) {
            const cand = randomCandidate(tools, k, rand, ctx);
            if (simulate(def, cand.map(pc => toAction(pc.tool, pc.v)), { field }).solved) ok++;
        }
    });
    return ok / n;
}

// The numbers the model works on, from a level's measures
const FEATURES = ['hardToGuess', 'effort', 'fiddly', 'pieces', 'seconds'];
function featureRow(m, n) {
    return [-Math.log10(m.randomRate + 1 / (2 * n)), m.effort, m.fiddly, m.pieces, m.seconds];
}

// Ridge regression on standardised features: difficulty ≈ intercept + Σ w·z
function fit(rows, ys, lambda = 1) {
    const d = rows[0].length;
    const mean = Array.from({ length: d }, (_, j) => rows.reduce((t, r) => t + r[j], 0) / rows.length);
    const sd = Array.from({ length: d }, (_, j) => Math.sqrt(rows.reduce((t, r) => t + (r[j] - mean[j]) ** 2, 0) / rows.length) || 1);
    const X = rows.map(r => [1, ...r.map((x, j) => (x - mean[j]) / sd[j])]);
    const n = d + 1;
    const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => X.reduce((t, x) => t + x[i] * x[j], 0) + (i === j && i > 0 ? lambda : 0)));
    const b = Array.from({ length: n }, (_, i) => X.reduce((t, x, k) => t + x[i] * ys[k], 0));
    // Gaussian elimination
    for (let i = 0; i < n; i++) {
        let p = i;
        for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
        [A[i], A[p]] = [A[p], A[i]];
        [b[i], b[p]] = [b[p], b[i]];
        for (let r = i + 1; r < n; r++) {
            const f = A[r][i] / A[i][i];
            for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
            b[r] -= f * b[i];
        }
    }
    const w = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) w[i] = (b[i] - A[i].slice(i + 1).reduce((t, a, k) => t + a * w[i + 1 + k], 0)) / A[i][i];
    return { features: FEATURES, mean, sd, w };
}

let model = null;
export function predict(row, mdl = model) {
    if (!mdl) throw new Error('No model yet: run start() first');
    const z = row.map((x, j) => (x - mdl.mean[j]) / mdl.sd[j]);
    const y = mdl.w[0] + z.reduce((t, x, j) => t + x * mdl.w[j + 1], 0);
    return Math.max(1, Math.min(5, y));
}

// Measure every level with a saved solution, fit the model, report how well it matches the stars
export async function measureAll({ n = 60 } = {}) {
    const levels = [];
    for (const def of LEVEL_FILES) {
        const sol = await loadSolution(def.level.id);
        if (!sol || !sol.sims) continue; // the model learns from solver solutions (they carry an effort)
        progress.current = def.level.id;
        const m = {
            id: def.level.id, difficulty: def.level.difficulty || 1,
            randomRate: randomRate(def, sol.pieces, n),
            effort: Math.log(sol.sims), fiddly: 1 - (sol.robustness ?? 0.5), pieces: sol.pieces, seconds: sol.steps / 60
        };
        levels.push(m);
        progress.done = levels.length;
        await nextTask();
    }
    const rows = levels.map(m => featureRow(m, n));
    model = fit(rows, levels.map(m => m.difficulty));
    levels.forEach((m, i) => { m.predicted = Math.round(predict(rows[i]) * 10) / 10; });
    const off = levels.map(m => Math.abs(m.predicted - m.difficulty));
    const corr = FEATURES.map((f, j) => {
        const xs = rows.map(r => r[j]), ys = levels.map(m => m.difficulty);
        const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
        const cov = xs.reduce((t, x, k) => t + (x - mx) * (ys[k] - my), 0);
        const vx = Math.sqrt(xs.reduce((t, x) => t + (x - mx) ** 2, 0)), vy = Math.sqrt(ys.reduce((t, y) => t + (y - my) ** 2, 0));
        return [f, Math.round(cov / (vx * vy || 1) * 100) / 100];
    });
    const summary = {
        levels: levels.length,
        withinOneStar: Math.round(off.filter(d => d <= 1).length / off.length * 100) + '%',
        meanError: Math.round(off.reduce((a, b) => a + b, 0) / off.length * 100) / 100,
        correlation: Object.fromEntries(corr),
        harderThanStars: levels.filter(m => m.predicted - m.difficulty > 1).map(m => `${m.id} ${m.difficulty}★ → ${m.predicted}`),
        easierThanStars: levels.filter(m => m.difficulty - m.predicted > 1).map(m => `${m.id} ${m.difficulty}★ → ${m.predicted}`)
    };
    await saveLab('levelai-metrics.json', { taken: new Date().toISOString(), n, summary, model, levels });
    return summary;
}

const progress = { running: false, done: 0, current: null, summary: null, error: null };
export function start(opts) {
    if (progress.running) throw new Error('Already running');
    Object.assign(progress, { running: true, done: 0, current: null, summary: null, error: null });
    measureAll(opts).then(s => { progress.summary = s; }).catch(e => { progress.error = e.message; })
        .finally(() => { progress.running = false; });
    return 'started';
}
export function status() {
    return { ...progress };
}

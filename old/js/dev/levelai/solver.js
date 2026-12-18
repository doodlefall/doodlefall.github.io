// Level AI, stage 2 (docs/level-ai.md): find the player's pieces that solve a level, by simulating candidates.
// Every placement tool (actions.js). From the console:
//     const sv = await import('/js/dev/levelai/solver.js');
//     const r = await sv.solve('bank-shot');   // { solved, actions, sims, robustness, ... }
//     sv.start('bench');  sv.status();         // every level the solver's tools cover, in the background;
//                                              // writes dev/lab/levelai-bench.json and the solutions found
// How: a candidate is a few numbers per piece. The first ones are sampled near the path the ball takes with
// no pieces (and some anywhere), then the cross-entropy method narrows a Gaussian around the best until one
// solves or the budget runs out. One piece first, then two, up to the level's limit, so the first solution
// found also uses the fewest pieces. A candidate is scored by how close the ball came to the goal, measured
// around fixed bodies (harness.js's distance field), and a solve by pieces, pickups and time.
import { LEVEL_FILES } from '../../challenges/levels.js';
import { WORLD } from '../../core/view.js';
import { FAMILY, TOOLS } from './actions.js';
import { buildField, levelDef, loadLevel, quietly, quietlyAsync, saveLab, seededRandom, simulate } from './harness.js';
import { loadSolution, makeSolution, saveSolution } from './solution.js';

export const SOLVER_DEFAULTS = Object.freeze({
    budget: 3000, // simulations for the whole level
    first: 150, // random candidates before the cross-entropy method starts, per piece count
    population: 60, // candidates per round of the cross-entropy method
    elite: 8, // the best of a round that the next round's Gaussian is fitted to
    smoothing: 0.7, // how far each round's Gaussian moves to the elite's (1: all the way)
    stale: 12, // rounds without a better score before starting over from fresh random candidates
    nearPath: 0.6, // share of random candidates sampled near the ball's path
    polish: 400, // simulations spent after the first solve looking for one that also takes the pickups
    more: 150, // simulations spent after a solve that takes them all, for other solutions to choose from
    keep: 60, // different solutions kept to choose from
    choose: 8, // of those, how many are measured for robustness (chooseTries nudged replays each)
    chooseTries: 12,
    robustness: 30, // nudged replays of the solution to measure robustness (0: skip)
    seed: 1, // the solver's own random numbers (the simulations have theirs)
    yieldMs: 200 // ms of simulating between letting the page breathe
});

// Each piece is a vector of numbers, in [lo, hi] each, turned into an action. Tools whose actions take the
// same shape share a space (FAMILY in actions.js).
const PI = Math.PI;
const W = WORLD.w, H = WORLD.h;
const FAMILY_SPACES = {
    // middle x, middle y, length, angle
    ends: { lo: [0, 0, 24, -PI / 2], hi: [W, H, 420, PI / 2], floor: [6, 6, 6, 0.04], nudge: [6, 6, 8, 0.05] },
    // middle x, middle y, width, height
    box: { lo: [0, 0, 14, 14], hi: [W, H, 220, 220], floor: [6, 6, 4, 4], nudge: [6, 6, 6, 6] },
    // middle x, middle y, length, angle, bend (the middle point's offset across the line, as a share of length)
    path: { lo: [0, 0, 24, -PI / 2, -0.6], hi: [W, H, 420, PI / 2, 0.6], floor: [6, 6, 6, 0.04, 0.03], nudge: [6, 6, 8, 0.05, 0.04] },
    // x, y
    point: { lo: [0, 0], hi: [W, H], floor: [6, 6], nudge: [6, 6] },
    // x, y, the way it blows (a dispenser: pours)
    fan: { lo: [0, 0, -PI], hi: [W, H, PI], floor: [6, 6, 0.05], nudge: [6, 6, 0.05] },
    // orange x, y, blue x, y
    clicks: { lo: [0, 0, 0, 0], hi: [W, H, W, H], floor: [6, 6, 6, 6], nudge: [6, 6, 6, 6] }
};
// A joint's ends are two points, not a middle, length and angle: they have to land on bodies
const SPACES = Object.fromEntries(TOOLS.map(t => [t, t === 'joint' ? FAMILY_SPACES.clicks : FAMILY_SPACES[FAMILY[t]]]));
// Liquid and spray need no least length: a short drag still pours
SPACES.fluid = SPACES.spray = { ...FAMILY_SPACES.path, lo: [0, 0, 4, -PI / 2, -0.6] };
// A jelly drag under 26 px makes a block
SPACES.jelly = { ...FAMILY_SPACES.path, lo: [0, 0, 8, -PI / 2, -0.6] };
const r1 = x => Math.round(x * 10) / 10;

export function toAction(tool, v) {
    const family = tool === 'joint' ? 'clicks' : FAMILY[tool];
    if (family === 'ends' || family === 'path') {
        const [cx, cy, len, ang] = v;
        const dx = Math.cos(ang) * len / 2, dy = Math.sin(ang) * len / 2;
        if (family === 'ends') return { tool, args: [r1(cx - dx), r1(cy - dy), r1(cx + dx), r1(cy + dy)] };
        const bend = v[4] * len;
        const mx = cx - Math.sin(ang) * bend, my = cy + Math.cos(ang) * bend;
        return { tool, args: [r1(cx - dx), r1(cy - dy), r1(mx), r1(my), r1(cx + dx), r1(cy + dy)] };
    }
    if (family) return { tool, args: v.map(r1) };
    throw new Error(`No search space for ${tool}`);
}

// Let the page run its other tasks. A message, not setTimeout: a hidden tab holds timers back up to a second.
function nextTask() {
    return new Promise(resolve => {
        const ch = new MessageChannel();
        ch.port1.onmessage = () => resolve();
        ch.port2.postMessage(0);
    });
}

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

function gaussian(rand) {
    let u = 0;
    while (u === 0) u = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * rand());
}

// What a level lets the solver use: its tools that the solver knows, and how many pieces
export function solverTools(def) {
    const tools = (def.level.tools || []).filter(t => TOOLS.includes(t));
    return tools;
}

export function coveredLevels() {
    return LEVEL_FILES.map((def, index) => ({ def, index }))
        .filter(({ def }) => (def.level.tools || []).length > 0 && def.level.tools.every(t => TOOLS.includes(t)));
}

// Score an outcome: higher is better. Solved scores above anything unsolved.
export function fitness(out, pieces) {
    const unplaced = out.placed.filter(p => !p).length;
    if (out.solved) return 10000 - 400 * out.used + 300 * out.pickups - out.steps * 0.5 - 200 * unplaced;
    let close = Number.isFinite(out.minField) ? out.minField : out.minGoal;
    // While chimes are left to ring, reaching the goal counts for little: ringing them counts most
    if (out.chimesTotal > out.chimes) close *= 0.3;
    // Progress a chain reaction makes counts too: the level's bodies burnt, blown up or eaten, chimes rung
    return -close - (out.reason === 'popped' ? 150 : 0) - (out.reason === 'error' ? 5000 : 0) + 40 * out.pickups
        + 150 * out.gone + 600 * out.chimes - 200 * unplaced;
}

// A random piece: near the ball's path (where a piece is most likely to matter) or anywhere. A portal's blue
// end goes near the goal half the time; a joint's ends near the level's loose bodies, which it must land on.
function randomPiece(tool, rand, ctx, o) {
    const s = SPACES[tool];
    const v = s.lo.map((lo, i) => lo + rand() * (s.hi[i] - lo));
    const near = (pts, sx, sy, dy = 0) => {
        const p = pts[Math.floor(rand() * pts.length)];
        return [clamp(p[0] + gaussian(rand) * sx, 0, W), clamp(p[1] + dy + gaussian(rand) * sy, 0, H)];
    };
    if (tool === 'joint') {
        if (ctx.anchors.length > 0) [v[0], v[1]] = near(ctx.anchors, 20, 20);
        // (a pin goes where the pointer lets go, which must be on a body)
        if (ctx.anchors.length > 0 && rand() < 0.7) [v[2], v[3]] = near(ctx.anchors, 15, 15);
        else [v[2], v[3]] = [v[0] + gaussian(rand) * 40, v[1] + gaussian(rand) * 40].map((x, i) => clamp(x, 0, i ? H : W));
        return v;
    }
    if (ctx.path.length > 0 && rand() < o.nearPath) {
        // a little below the path: where a piece would catch the ball
        [v[0], v[1]] = near(ctx.path, 70, 50, FAMILY[tool] === 'point' || FAMILY[tool] === 'fan' ? 0 : 30);
    }
    if (tool === 'portal' && rand() < 0.5) [v[2], v[3]] = near([ctx.goalAbove], 60, 40);
    if (s.lo.length >= 4 && (FAMILY[tool] === 'ends' || FAMILY[tool] === 'path')) {
        v[2] = s.lo[2] + Math.pow(rand(), 1.5) * (s.hi[2] - s.lo[2]); // shorter is likelier
    }
    return v;
}

// What the solver knows about a level before searching (as solve() works it out): its distance field, the
// run with no pieces, and where pieces are likely to matter
export function levelContext(def) {
    return quietly(() => {
        const c = loadLevel(def);
        const field = buildField(c.goal);
        const g = c.goal;
        const anchors = c.levelBodies.filter(b => !b.isStatic && b !== c.hero && !(b.customMeta && (b.customMeta.isFluid || b.customMeta.isJellyNode)))
            .map(b => [b.position.x, b.position.y]);
        const base = simulate(def, [], { path: 4, field });
        return { field, base, ctx: { path: base.path || [], goalAbove: [g.x + g.w / 2, g.y - 40], anchors } };
    });
}

// k pieces as the solver's first, random guesses make them
export function randomCandidate(tools, k, rand, ctx, o = SOLVER_DEFAULTS) {
    return Array.from({ length: k }, () => {
        const tool = tools[Math.floor(rand() * tools.length)];
        return { tool, v: randomPiece(tool, rand, ctx, o) };
    });
}

// Solve one level. Returns { solved, actions, outcome, sims, pieces, robustness, ms, reason }.
export async function solve(ref, opts = {}) {
    const o = { ...SOLVER_DEFAULTS, ...opts };
    const def = levelDef(ref);
    const tools = solverTools(def);
    const t0 = performance.now();
    const result = { level: def.level.id, solved: false, actions: null, outcome: null, sims: 0, pieces: 0, robustness: null, ms: 0, reason: '' };
    if (tools.length === 0) {
        result.reason = `no tool the solver knows (${(def.level.tools || []).join(', ') || 'none'})`;
        return result;
    }
    const maxPieces = Math.max(1, def.level.pieces || 1);
    const rand = seededRandom(o.seed);
    return quietlyAsync(async () => {
        const c = loadLevel(def);
        const field = buildField(c.goal);
        const base = simulate(def, [], { path: 4, field });
        result.sims++;
        if (base.solved) {
            result.solved = true;
            result.actions = [];
            result.outcome = base;
            result.reason = 'solved with no pieces';
            result.ms = Math.round(performance.now() - t0);
            return result;
        }
        const path = base.path || [];
        const g = c.goal;
        const ctx = {
            path,
            goalAbove: [g.x + g.w / 2, g.y - 40],
            // where the level's loose bodies are (not the ball, liquid or jelly beads): what a joint can join
            anchors: c.levelBodies.filter(b => !b.isStatic && b !== c.hero && !(b.customMeta && (b.customMeta.isFluid || b.customMeta.isJellyNode)))
                .map(b => [b.position.x, b.position.y])
        };
        let best = null; // { score, actions, outcome }
        let solvedAt = null; // simulations when the first solve was found
        const solved = []; // every different solution found, to choose the sturdiest from
        const pickupsTotal = (def.level.pickups || []).length;
        // Done a while after the first solve: longer while pickups are missing. The solutions found meanwhile are
        // what the sturdiest is chosen from.
        const finished = () => !!best && best.outcome.solved &&
            result.sims >= solvedAt + (best.outcome.pickups >= pickupsTotal ? o.more : o.polish);
        const run = cand => {
            const actions = cand.map(pc => toAction(pc.tool, pc.v));
            const out = simulate(def, actions, { field });
            result.sims++;
            const score = fitness(out);
            if (!best || score > best.score) best = { score, actions, outcome: out, cand };
            if (out.solved && solvedAt === null) solvedAt = result.sims;
            if (out.solved && solved.length < o.keep) {
                const key = JSON.stringify(actions);
                if (!solved.some(e => e.key === key)) solved.push({ key, cand, actions, outcome: out });
            }
            return { score, out };
        };
        let lastYield = performance.now();
        const breathe = async () => {
            if (performance.now() - lastYield < o.yieldMs) return;
            await nextTask();
            lastYield = performance.now();
            if (o.onProgress) o.onProgress(result, best);
        };
        for (let k = 1; k <= maxPieces && !finished(); k++) {
            const share = Math.floor((o.budget - result.sims) / (maxPieces - k + 1));
            const stopAt = result.sims + share;
            while (result.sims < stopAt && !finished()) {
                // Fresh random candidates
                let scored = [];
                for (let i = 0; i < o.first && result.sims < stopAt; i++) {
                    const cand = Array.from({ length: k }, () => {
                        const tool = tools[Math.floor(rand() * tools.length)];
                        return { tool, v: randomPiece(tool, rand, ctx, o) };
                    });
                    scored.push({ cand, ...run(cand) });
                    await breathe();
                    if (finished()) break;
                }
                // The cross-entropy method, from the best of them
                let roundBest = -Infinity;
                let stale = 0;
                let prevFit = null;
                while (result.sims < stopAt && !finished() && stale < o.stale) {
                    scored.sort((a, b) => b.score - a.score);
                    const elite = scored.slice(0, o.elite);
                    if (elite[0].score > roundBest + 1) {
                        roundBest = elite[0].score;
                        stale = 0;
                    } else stale++;
                    // Per piece slot: the elite's commonest tool, and the mean and spread of its numbers
                    const fitted = [];
                    for (let s = 0; s < k; s++) {
                        const counts = {};
                        elite.forEach(e => { counts[e.cand[s].tool] = (counts[e.cand[s].tool] || 0) + 1; });
                        const tool = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
                        const vs = elite.filter(e => e.cand[s].tool === tool).map(e => e.cand[s].v);
                        const sp = SPACES[tool];
                        const mean = sp.lo.map((_, i) => vs.reduce((t, v) => t + v[i], 0) / vs.length);
                        const sd = sp.lo.map((_, i) => Math.sqrt(vs.reduce((t, v) => t + (v[i] - mean[i]) ** 2, 0) / vs.length));
                        const prev = prevFit && prevFit[s].tool === tool ? prevFit[s] : null;
                        fitted.push({
                            tool,
                            mean: prev ? mean.map((m, i) => prev.mean[i] + o.smoothing * (m - prev.mean[i])) : mean,
                            sd: sd.map((d, i) => Math.max(sp.floor[i], prev ? prev.sd[i] + o.smoothing * (d - prev.sd[i]) : d)),
                            otherTool: tools.length > 1 ? (counts[tool] < elite.length ? 0.2 : 0.05) : 0
                        });
                    }
                    prevFit = fitted;
                    const next = elite.slice(0, 2); // the two best carry over as they are
                    for (let i = 0; i < o.population && result.sims < stopAt; i++) {
                        const cand = fitted.map(f => {
                            if (f.otherTool > 0 && rand() < f.otherTool) {
                                const tool = tools[Math.floor(rand() * tools.length)];
                                return { tool, v: randomPiece(tool, rand, ctx, o) };
                            }
                            const sp = SPACES[f.tool];
                            return { tool: f.tool, v: f.mean.map((m, j) => clamp(m + gaussian(rand) * f.sd[j], sp.lo[j], sp.hi[j])) };
                        });
                        const r = run(cand);
                        next.push({ cand, ...r });
                        await breathe();
                        if (finished()) break;
                    }
                    scored = next;
                }
            }
        }
        result.ms = Math.round(performance.now() - t0);
        result.best = best && { score: Math.round(best.score), actions: best.actions, reason: best.outcome.reason,
            minGoal: Math.round(best.outcome.minGoal), minField: Math.round(best.outcome.minField) };
        if (!best || !best.outcome.solved) {
            result.reason = 'budget spent';
            return result;
        }
        // Of the solutions with the fewest pieces and the most pickups, the one that survives nudging best
        let pick = best;
        if (o.robustness > 0) {
            const fewest = Math.min(...solved.map(e => e.outcome.used));
            const pool = solved.filter(e => e.outcome.used === fewest);
            const most = Math.max(...pool.map(e => e.outcome.pickups));
            const top = pool.filter(e => e.outcome.pickups === most).slice(-o.choose); // the latest: the search's best
            let bestRob = -1;
            for (const e of top) {
                const rob = top.length > 1 ? robustness(def, e.cand, o.chooseTries, seededRandom(11)) : 1;
                result.sims += top.length > 1 ? o.chooseTries : 0;
                if (rob > bestRob) { bestRob = rob; pick = e; }
                await nextTask();
            }
            result.choseFrom = top.length;
        }
        result.solved = true;
        result.actions = pick.actions;
        result.outcome = pick.outcome;
        result.pieces = pick.outcome.used;
        result.reason = 'solved';
        if (o.robustness > 0) result.robustness = robustness(def, pick.cand, o.robustness, rand);
        result.ms = Math.round(performance.now() - t0);
        return result;
    });
}

// The share of nudged copies of a solution that still solve: each number moved by about what a careful player
// misses by (6 px, 3 degrees, 6% of a length)
export function robustness(def, cand, tries, rand = seededRandom(7)) {
    return quietly(() => {
        let ok = 0;
        for (let t = 0; t < tries; t++) {
            const actions = cand.map(pc => {
                const sp = SPACES[pc.tool];
                return toAction(pc.tool, pc.v.map((x, i) => clamp(x + gaussian(rand) * sp.nudge[i], sp.lo[i], sp.hi[i])));
            });
            if (simulate(def, actions).solved) ok++;
        }
        return Math.round(ok / tries * 100) / 100;
    });
}

// ---- Benchmark: every level the solver's tools cover -------------------------------------------------------

// Solve each covered level (or the levels given by index or id), save the solutions found that are new or
// better (fewer pieces, more pickups, or more robust), and write dev/lab/levelai-bench.json.
export async function bench(levels = null, opts = {}) {
    const list = levels ? levels.map(r => { const def = levelDef(r); return { def, index: LEVEL_FILES.indexOf(def) }; }) : coveredLevels();
    const rows = [];
    for (const { def, index } of list) {
        if (state_.stop) break;
        state_.current = def.level.id;
        const r = await solve(def, { ...opts, onProgress: (res, best) => { state_.sims = res.sims; state_.best = best && Math.round(best.score); } });
        const row = { index, id: def.level.id, tools: def.level.tools, limit: def.level.pieces, par: def.level.par,
            solved: r.solved, pieces: r.pieces, sims: r.sims, ms: r.ms, robustness: r.robustness, reason: r.reason,
            pickups: r.outcome ? r.outcome.pickups : 0, pickupsTotal: (def.level.pickups || []).length, best: r.solved ? null : r.best };
        if (r.solved && r.actions.length > 0) {
            const old = await loadSolution(def.level.id);
            const better = !old || old.found === 'solver' && (r.pieces < old.pieces || (r.pieces === old.pieces &&
                (r.outcome.pickups > old.pickups || (r.outcome.pickups === old.pickups && (r.robustness || 0) > (old.robustness || 0)))));
            if (better) {
                await saveSolution(makeSolution(def, r.actions, r.outcome, 'solver', { robustness: r.robustness, sims: r.sims }));
                row.saved = true;
            }
        }
        rows.push(row);
        state_.done = rows.length;
    }
    const solved = rows.filter(r => r.solved);
    const summary = {
        levels: rows.length, solved: solved.length,
        atPar: solved.filter(r => r.pieces <= r.par).length,
        medianSims: solved.length ? solved.map(r => r.sims).sort((a, b) => a - b)[Math.floor(solved.length / 2)] : null,
        unsolved: rows.filter(r => !r.solved).map(r => r.id),
        totalSec: Math.round(rows.reduce((t, r) => t + r.ms, 0) / 1000)
    };
    await saveLab('levelai-bench.json', { taken: new Date().toISOString(), opts: { ...SOLVER_DEFAULTS, ...opts }, summary, rows });
    return { summary, rows };
}

// Long runs in the background, so the console call returns at once: start('bench') or start('solve', 'id'),
// then status() while it runs; stop() ends a bench after the level it is on.
const state_ = { running: false, job: null, current: null, done: 0, sims: 0, best: null, result: null, error: null, stop: false };
export function start(job, ...args) {
    if (state_.running) throw new Error('Already running: status() shows how far it got');
    Object.assign(state_, { running: true, job, current: null, done: 0, sims: 0, best: null, result: null, error: null, stop: false });
    const t0 = performance.now();
    (job === 'bench' ? bench(...args) : solve(...args))
        .then(r => { state_.result = r; })
        .catch(e => { state_.error = e.message; })
        .finally(() => { state_.running = false; state_.sec = Math.round((performance.now() - t0) / 1000); });
    return 'started';
}
export function status() {
    const { result, ...rest } = state_;
    return { ...rest, summary: result && (result.summary || { solved: result.solved, sims: result.sims, reason: result.reason }) };
}
export function stop() {
    state_.stop = true;
}
export function lastResult() {
    return state_.result;
}

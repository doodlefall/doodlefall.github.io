// Level AI, stage 5 (docs/level-ai.md): new levels, made by changing campaign levels and kept only when the
// solver proves them solvable and they pass the filters. From the console (served by dev/serve.py):
//     const g = await import('/js/dev/levelai/generate.js');
//     g.start({ count: 10 });  g.status();    // in the background; then open /dev/levelai.html to curate
// A proposal moves the source level's fixed and loose bodies, ball, goal and pickups by a random amount. It is
// kept when, in order: it doesn't solve itself (three seeds); the solver solves it within the budget; the
// solution survives nudging (robustness ≥ minRobust); and the source level's own solution doesn't solve it too
// (else it is the same puzzle). Kept levels go to dev/lab/levelai-cand-<id>.json, listed in
// dev/lab/levelai-candidates.json, with the solution, pieces = solution + 1 and par = solution.
import { LEVEL_FILES } from '../../challenges/levels.js';
import { WORLD } from '../../core/view.js';
import { quietly, saveLab, seededRandom, simulate } from './harness.js';
import { loadSolution } from './solution.js';
import { solve, solverTools } from './solver.js';
import { randomTemplate } from './templates.js';

const nextTask = () => new Promise(resolve => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(0);
});
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const r1 = x => Math.round(x * 10) / 10;

// A changed copy of a level: everything moved by up to `amount` px (fixed bodies half the time)
export function mutate(def, rand, amount = 50) {
    const d = structuredClone(def);
    const jitter = s => (rand() * 2 - 1) * s;
    const L = d.level, g = L.goal;
    // The goal moves first; fixed bodies around it (its cup) move with it by the same amount, so they still hold it
    const gx = r1(clamp(g.x + jitter(amount), 0, WORLD.w - g.w)), gy = r1(clamp(g.y + jitter(amount * 0.6), 0, WORLD.h - g.h));
    const nearGoal = b => b.isStatic && b.x > g.x - 80 && b.x < g.x + g.w + 80 && b.y > g.y - 80 && b.y < g.y + g.h + 80;
    for (const b of d.bodies) {
        const m = b.meta || {};
        if (m.isFluid || m.isJellyNode) continue; // liquid stays as poured, so it isn't left in the air
        if (nearGoal(b)) { b.x = r1(b.x + gx - g.x); b.y = r1(b.y + gy - g.y); continue; }
        const s = m.isHero ? amount : b.isStatic ? (rand() < 0.5 ? amount : 0) : amount * 0.6;
        b.x = r1(clamp(b.x + jitter(s), 20, WORLD.w - 20));
        b.y = r1(clamp(b.y + jitter(s), 20, WORLD.h - 20));
    }
    L.goal = { ...g, x: gx, y: gy };
    L.pickups = (L.pickups || []).map(p => ({ x: r1(clamp(p.x + jitter(amount), 20, WORLD.w - 20)), y: r1(clamp(p.y + jitter(amount), 20, WORLD.h - 20)) }));
    return d;
}

// The levels generation starts from: those the solver can play and has a solution for
async function sources() {
    const out = [];
    for (const def of LEVEL_FILES) {
        if (solverTools(def).length === 0 || def.level.tools.some(t => !solverTools(def).includes(t))) continue;
        const sol = await loadSolution(def.level.id);
        if (sol && sol.actions.length > 0) out.push({ def, sol });
    }
    return out;
}

// from: 'mutate' (campaign levels changed), 'template' (templates.js) or 'mix' (half each)
export async function generate({ count = 10, budget = 800, minRobust = 0.5, amount = 50, seed = 1, tries = 200, from = 'mix' } = {}) {
    const rand = seededRandom(seed);
    const pool = await sources();
    const kept = [];
    const index = await fetch('/__lab/levelai-candidates.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).catch(() => []);
    for (let t = 0; t < tries && kept.length < count && !progress.stop; t++) {
        const useTemplate = from === 'template' || (from === 'mix' && rand() < 0.5);
        const { def: src, sol: srcSol } = useTemplate ? { def: null, sol: null } : pool[Math.floor(rand() * pool.length)];
        const n = Math.floor(rand() * 1e6);
        const d = useTemplate ? randomTemplate(seededRandom(n)) : mutate(src, seededRandom(n), amount);
        const base = useTemplate ? `tpl-${d.level.title.toLowerCase()}` : `gen-${src.level.id}`;
        const id = `${base}-${n}`.slice(0, 64);
        d.level.title = `${useTemplate ? d.level.title : src.level.title} ${n % 1000}`;
        d.level.id = id;
        progress.tried = t + 1;
        progress.current = id;
        const why = quietly(() => {
            for (const s of [1, 2, 3]) if (simulate(d, [], { seed: s }).solved) return 'solves itself';
            if (simulate(d, []).reason === 'error') return 'broken';
            return null;
        });
        await nextTask();
        if (why) { progress.rejected[why] = (progress.rejected[why] || 0) + 1; continue; }
        const r = await solve(d, { budget, robustness: 20 });
        if (!r.solved) { progress.rejected.unsolved = (progress.rejected.unsolved || 0) + 1; continue; }
        if ((r.robustness ?? 0) < minRobust) { progress.rejected.fiddly = (progress.rejected.fiddly || 0) + 1; continue; }
        if (srcSol && quietly(() => simulate(d, srcSol.actions).solved)) { progress.rejected.samePuzzle = (progress.rejected.samePuzzle || 0) + 1; continue; }
        d.level.par = r.pieces;
        d.level.pieces = r.pieces + 1;
        d.level.generated = { source: src ? src.level.id : 'template', seed: n, robustness: r.robustness, sims: r.sims };
        const entry = { id, source: src ? src.level.id : 'template', title: d.level.title, tools: d.level.tools, par: r.pieces,
            robustness: r.robustness, sims: r.sims, pickups: `${r.outcome.pickups}/${(d.level.pickups || []).length}` };
        await saveLab(`levelai-cand-${id}.json`, { def: d, solution: { level: id, actions: r.actions, pieces: r.pieces, robustness: r.robustness } });
        index.push(entry);
        await saveLab('levelai-candidates.json', index);
        kept.push(entry);
        progress.kept = kept.length;
    }
    return kept;
}

const progress = { running: false, tried: 0, kept: 0, current: null, rejected: {}, error: null, stop: false };
export function start(opts) {
    if (progress.running) throw new Error('Already running');
    Object.assign(progress, { running: true, tried: 0, kept: 0, current: null, rejected: {}, error: null, stop: false });
    generate(opts).catch(e => { progress.error = e.message; }).finally(() => { progress.running = false; });
    return 'started';
}
export const status = () => ({ ...progress });
export function stop() { progress.stop = true; }

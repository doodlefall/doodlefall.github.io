// Level AI, stage 1 (docs/level-ai.md): a level's solution, kept in levels/solutions/<id>.json, apart from the
// level so the editor still saves levels byte for byte. From the console:
//     const s = await import('/js/dev/levelai/solution.js');
//     await s.record();                        // in a level you have drawn your pieces in: save them as its
//                                              // solution, if they solve it (before or after Go)
//     await s.checkSolutions();                // replay every saved solution: [] is right
//     await s.show('bank-shot');               // watch one: opens the level, places the solution's pieces;
//     await s.show('bank-shot', { go: true }); // ...and presses Go (no id: the level open now)
// A solution: { level, levelHash, found: 'human' | 'solver', actions, pieces, pickups, steps, robustness }.
// levelHash is the level file's hash when the solution was found: a level edited since is reported as such.
import { loadChallenge } from '../../challenges/challenge.js';
import { levelUnlocked } from '../../challenges/packs.js';
import { encodeLevel } from '../../editor/share.js';
import { goTo } from '../../ui/screens.js';
import { LEVEL_FILES } from '../../challenges/levels.js';
import { state } from '../../core/state.js';
import { applyAction, capture } from './actions.js';
import { booted, levelDef, levelIndex, quietly, simulate } from './harness.js';

// FNV-1a over the level's JSON: enough to tell that a level changed
export function levelHash(def) {
    const text = JSON.stringify(def);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
}

// A solution record for a level and the actions that solved it (outcome: simulate's)
export function makeSolution(def, actions, outcome, found, extra = {}) {
    return {
        level: def.level.id,
        levelHash: levelHash(def),
        found,
        actions,
        pieces: outcome.used,
        pickups: outcome.pickups,
        steps: outcome.steps,
        ...extra
    };
}

export async function loadSolution(id) {
    const res = await fetch(`/levels/solutions/${id}.json`, { cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Reading the solution for ${id} failed: ${res.status}`);
    return res.json();
}

// Write levels/solutions/<id>.json through dev/serve.py, one action per line so git diff shows what changed
export async function saveSolution(sol) {
    const { actions, ...rest } = sol;
    const head = JSON.stringify(rest, null, 2).replace(/\n}$/, '');
    const lines = actions.map(a => '    ' + JSON.stringify(a)).join(',\n');
    const text = `${head},\n  "actions": [\n${lines}\n  ]\n}\n`;
    const res = await fetch(`/levels/solutions/${sol.level}.json`, { method: 'PUT', body: text });
    if (!res.ok) throw new Error(`Saving the solution for ${sol.level} failed: ${res.status} (is the page served by dev/serve.py?)`);
}

// Play a solution on its level. Returns simulate's outcome.
export function replay(sol, def = levelDef(sol.level)) {
    return quietly(() => simulate(def, sol.actions));
}

// The recorder: the pieces drawn in the level open now, replayed on their own, and saved as the level's
// solution if they solve it. The level is opened again afterwards with the same pieces, before Go.
export async function record(save = true) {
    const c = state.challenge;
    if (!c || c.custom || c.index === null) throw new Error('Open a campaign level and draw your pieces first');
    const index = c.index;
    const def = LEVEL_FILES[index];
    const actions = capture();
    const outcome = replay({ level: def.level.id, actions }, def);
    loadChallenge(index);
    actions.forEach(applyAction);
    if (!outcome.solved) return { saved: false, outcome, actions };
    const sol = makeSolution(def, actions, outcome, 'human');
    if (save) await saveSolution(sol);
    return { saved: save, solution: sol };
}

// Replay every saved solution. Returns the levels where it no longer solves ([] is right); `levelsWithout`
// and `checked` count the rest. Each problem says whether the level was edited since its solution was found.
export async function checkSolutions() {
    if (!booted()) throw new Error('The page did not start up whole (spikes do not pop the ball): reload it and run again');
    const failed = [];
    let checked = 0;
    const without = [];
    for (const def of LEVEL_FILES) {
        const sol = await loadSolution(def.level.id);
        if (!sol) {
            without.push(def.level.id);
            continue;
        }
        checked++;
        const out = replay(sol, def);
        if (!out.solved) {
            failed.push({ level: def.level.id, index: levelIndex(def), reason: out.reason, error: out.error,
                edited: sol.levelHash !== levelHash(def), placed: out.placed });
        }
    }
    console.log(`levelai: ${checked} solutions replayed, ${failed.length} failed; ${without.length} levels have none`);
    checkSolutions.levelsWithout = without;
    checkSolutions.checked = checked;
    return failed;
}

// Watch a level's saved solution in the game: opens the level on the play screen, places the solution's pieces
// as the player would, and with { go: true } presses Go. ref: a level's id or index; none for the level open
// now. A level still locked is opened as a shared level is (#playlevel=<code>: the same rules, but nothing is
// saved to its progress). A live run isn't seeded as the solver's runs are, so a solution that survives little
// nudging (its robustness) may miss here.
export async function show(ref = null, { go = false } = {}) {
    const c = state.challenge;
    const open = c ? (c.custom ? LEVEL_FILES.findIndex(d => d.level.title === c.level.title) : c.index) : null;
    const def = ref === null ? (open !== null ? LEVEL_FILES[open] : null) : levelDef(ref);
    if (!def) throw new Error('Name a level, or open one first');
    const index = levelIndex(def);
    const sol = await loadSolution(def.level.id);
    if (!sol) throw new Error(`${def.level.id} has no saved solution`);
    const before = state.challenge;
    if (levelUnlocked(index)) goTo(`play/${index + 1}`, { replace: open === index });
    else goTo(`playlevel=${await encodeLevel(def)}`, { replace: open === index });
    // Wait for the level to be (re)built: a new challenge for it, without the player's pieces
    for (let t = 0; !(state.challenge && state.challenge !== before && state.challenge.level.title === def.level.title); t += 50) {
        if (t > 4000) throw new Error(`${def.level.id} didn't open`);
        await new Promise(r => setTimeout(r, 50));
    }
    const placed = sol.actions.map(applyAction);
    if (go) document.getElementById('levelGoBtn').click();
    return { level: def.level.id, found: sol.found, pieces: placed.filter(Boolean).length, of: sol.actions.length,
        robustness: sol.robustness ?? null };
}

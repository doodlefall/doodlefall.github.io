// Challenge mode: loading levels, counting pieces, the goal check and the HUD.
import { playToneNote } from '../audio/audio.js';
import { CHALLENGES, challengePlayArea } from './levels.js';
import { Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { clearCanvas } from '../scene/editing.js';
import { resetAllPoses, setGravityState } from '../scene/simulation.js';
import { burstSparks } from '../toys/common.js';
import { showToast } from '../ui/toast.js';

const SOLVED_KEY = 'gravity_sketch_solved_v1';
let challengeStrokeCounter = 0;

export function nextChallengeStrokeId() {
    return ++challengeStrokeCounter;
}

function loadSolvedSet() {
    try {
        return new Set(JSON.parse(localStorage.getItem(SOLVED_KEY) || '[]'));
    } catch (e) {
        return new Set();
    }
}

export function refreshChallengeOptions() {
    const group = document.getElementById('challengeOptgroup');
    if (!group) return;
    const solved = loadSolvedSet();
    group.innerHTML = '';
    CHALLENGES.forEach((level, i) => {
        const opt = document.createElement('option');
        opt.value = `challenge-${i + 1}`;
        opt.className = 'bg-zinc-900 text-zinc-200';
        opt.textContent = `Challenge ${i + 1}: ${level.title}${solved.has(i) ? ' ✓' : ''}`;
        group.appendChild(opt);
    });
}

export function isLockedInChallenge(body) {
    return !!(state.challenge && body && body.customMeta && body.customMeta.levelLocked);
}

export function loadChallenge(index) {
    const level = CHALLENGES[index];
    if (!level) return;
    clearCanvas(true);
    setGravityState(false);
    const area = challengePlayArea();
    const P = (dx, dy) => ({ x: area.X + dx * area.k, y: area.Y + dy * area.k });
    const built = level.build(P);
    const bodies = built.bodies.filter(Boolean);
    bodies.forEach(b => { b.customMeta.levelLocked = true; });
    Composite.add(world, bodies);
    const g = P(built.goal.x, built.goal.y);
    state.actionHistory = [];
    state.challenge = {
        index,
        level,
        maxPieces: level.pieces,
        used: 0,
        goal: { x: g.x, y: g.y, w: built.goal.w * area.k, h: built.goal.h * area.k },
        hero: built.hero,
        levelBodies: bodies.filter(b => !b.isStatic),
        solved: false,
        insideSteps: 0
    };
    const select = document.getElementById('presetSelect');
    if (select) select.value = `challenge-${index + 1}`;
    const hud = document.getElementById('challengeHud');
    hud.classList.remove('hidden');
    hud.classList.add('flex');
    updateChallengeHud();
    showToast(`Challenge ${index + 1}: ${level.title} — draw, then turn on gravity!`);
}

export function exitChallenge() {
    state.challenge = null;
    state.challengeStroke = null;
    const hud = document.getElementById('challengeHud');
    if (hud) {
        hud.classList.add('hidden');
        hud.classList.remove('flex');
    }
}

export function retryChallenge() {
    const c = state.challenge;
    if (!c) return;
    // Bring back level pieces that were eaten or melted, then snap everything back
    const inWorld = new Set(Composite.allBodies(world));
    const missing = c.levelBodies.filter(b => !inWorld.has(b));
    c.levelBodies.forEach(b => {
        b.customMeta.consumed = false;
        b.customMeta.melt = 0;
    });
    if (missing.length > 0) Composite.add(world, missing);
    resetAllPoses();
    c.solved = false;
    c.insideSteps = 0;
    updateChallengeHud();
}

export function challengeAllowsNewPiece() {
    const c = state.challenge;
    if (!c || c.used < c.maxPieces) return true;
    showToast('No pieces left — Undo one (Ctrl+Z) or press Retry');
    return false;
}

export function finishChallengeStroke() {
    const stroke = state.challengeStroke;
    state.challengeStroke = null;
    const c = state.challenge;
    if (!stroke || !c) return;
    const hist = state.actionHistory;
    if (hist.length > stroke.histLen) {
        for (let i = stroke.histLen; i < hist.length; i++) hist[i].challengeStroke = stroke.id;
        c.used++;
        updateChallengeHud();
    }
}

export function refundChallengePiece(entry) {
    const c = state.challenge;
    if (!c || !entry.challengeStroke) return;
    if (state.actionHistory.some(e => e.challengeStroke === entry.challengeStroke)) return;
    c.used = Math.max(0, c.used - 1);
    updateChallengeHud();
}

export function checkChallengeGoal() {
    const c = state.challenge;
    if (!c || c.solved) return;
    const hero = c.hero;
    if (!hero || (hero.customMeta && hero.customMeta.consumed)) {
        c.insideSteps = 0;
        return;
    }
    const p = hero.position;
    const g = c.goal;
    const inside = p.x > g.x && p.x < g.x + g.w && p.y > g.y && p.y < g.y + g.h;
    c.insideSteps = inside ? c.insideSteps + 1 : 0;
    if (c.insideSteps > 45) challengeSolved();
}

function challengeSolved() {
    const c = state.challenge;
    c.solved = true;
    const hero = c.hero.position;
    burstSparks(hero.x, hero.y, 70, ['#f43f5e', '#facc15', '#22d3ee', '#a3e635', '#c084fc'], 7);
    ['C5', 'E5', 'G5', 'C6'].forEach((note, i) => setTimeout(() => playToneNote(note, 0.7, '8n'), i * 110));
    const solved = loadSolvedSet();
    solved.add(c.index);
    try {
        localStorage.setItem(SOLVED_KEY, JSON.stringify([...solved]));
    } catch (e) {
        // Ignore storage quota issues
    }
    refreshChallengeOptions();
    const select = document.getElementById('presetSelect');
    if (select) select.value = `challenge-${c.index + 1}`;
    showToast(`🎉 Solved with ${c.used} piece${c.used === 1 ? '' : 's'}!` + (c.index + 1 < CHALLENGES.length ? ' Press Next for the next level.' : ' That was the last one!'));
    updateChallengeHud();
}

export function updateChallengeHud() {
    const c = state.challenge;
    if (!c) return;
    document.getElementById('challengeTitle').textContent = `Challenge ${c.index + 1}/${CHALLENGES.length}: ${c.level.title}`;
    document.getElementById('challengeHint').textContent = c.level.hint;
    const pieces = document.getElementById('challengePieces');
    pieces.innerHTML = '';
    const left = c.maxPieces - c.used;
    for (let i = 0; i < c.maxPieces; i++) {
        const dot = document.createElement('span');
        dot.className = i < left
            ? 'w-2.5 h-2.5 rounded-full bg-amber-400 shadow shadow-amber-400/50'
            : 'w-2.5 h-2.5 rounded-full border border-zinc-500';
        pieces.appendChild(dot);
    }
    pieces.title = `${left} of ${c.maxPieces} pieces left`;
    const status = document.getElementById('challengeStatus');
    status.classList.toggle('hidden', !c.solved);
    const next = document.getElementById('challengeNextBtn');
    next.classList.toggle('animate-pulse', c.solved);
    next.disabled = c.index + 1 >= CHALLENGES.length;
    next.classList.toggle('opacity-40', next.disabled);
}

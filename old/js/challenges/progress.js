// What the player has achieved per level, kept in the browser: { [levelId]: { stars, best, pieces, time } }.
// best: the highest score; pieces and time: the fewest pieces and fastest time in any solve.
import { CHALLENGES } from './levels.js';

export const PROGRESS_KEY = 'gravity_sketch_progress_v2';
export const LEGACY_SOLVED_KEY = 'gravity_sketch_solved_v1'; // the old list of solved level numbers

// Older versions only remembered which levels were solved: each one counts as one star
function migrateLegacy() {
    const progress = {};
    try {
        const solved = JSON.parse(localStorage.getItem(LEGACY_SOLVED_KEY) || '[]');
        if (Array.isArray(solved)) {
            solved.forEach(i => {
                const level = CHALLENGES[i];
                if (level) progress[level.id] = { stars: 1, best: 0, pieces: null, time: null };
            });
        }
    } catch (e) {
        // Unreadable old data: start fresh
    }
    return progress;
}

export function loadProgress() {
    try {
        const raw = localStorage.getItem(PROGRESS_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') return parsed;
        }
    } catch (e) {
        // Unreadable: fall through to the migration
    }
    const migrated = migrateLegacy();
    saveProgress(migrated);
    return migrated;
}

function saveProgress(progress) {
    try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch (e) {
        // Storage full or blocked: progress lasts for this visit only
    }
}

export function levelRecord(index, progress = loadProgress()) {
    const level = CHALLENGES[index];
    return (level && progress[level.id]) || null;
}

// Keep the best of every part of a solve. Returns the stored record and whether the score is a new best.
export function recordResult(index, result) {
    const level = CHALLENGES[index];
    const progress = loadProgress();
    const old = progress[level.id] || null;
    const record = {
        stars: Math.max(result.stars, old ? old.stars : 0),
        best: Math.max(result.points, old ? old.best : 0),
        pieces: old && old.pieces !== null ? Math.min(old.pieces, result.pieces) : result.pieces,
        time: old && old.time !== null ? Math.min(old.time, result.time) : result.time
    };
    progress[level.id] = record;
    saveProgress(progress);
    return { record, newBest: !old || result.points > old.best, previous: old };
}

export function starsOf(indexes, progress = loadProgress()) {
    return indexes.reduce((sum, i) => sum + ((levelRecord(i, progress) || {}).stars || 0), 0);
}

export function totalStars(progress = loadProgress()) {
    return starsOf(CHALLENGES.map((_, i) => i), progress);
}

export function solvedCount(progress = loadProgress()) {
    return CHALLENGES.filter(level => progress[level.id]).length;
}

export function resetProgress() {
    localStorage.removeItem(PROGRESS_KEY);
    localStorage.removeItem(LEGACY_SOLVED_KEY); // or it would be migrated back
}

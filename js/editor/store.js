// My Levels: the levels made in the editor, kept in this browser.
// gravity_sketch_levels_v1 = { [id]: { id, created, updated, tested, best, def } }
//   def: scene format v4 (a scene plus its level settings, see editor/level.js)
//   tested: the `updated` stamp of the version that was last solved in a play-test
//   best: { stars, points } of the best play from My Levels, since the level last changed
export const LEVELS_KEY = 'gravity_sketch_levels_v1';
const LAST_KEY = 'gravity_sketch_editor_last'; // the level the editor had open last

export function loadLevels() {
    try {
        const all = JSON.parse(localStorage.getItem(LEVELS_KEY) || '{}');
        return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    } catch (e) {
        return {};
    }
}

function writeLevels(all) {
    try {
        localStorage.setItem(LEVELS_KEY, JSON.stringify(all));
        return true;
    } catch (e) {
        return false; // storage full
    }
}

export function getLevel(id) {
    return (id && loadLevels()[id]) || null;
}

export function newLevelId() {
    return `lvl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// Keep a level's latest version. Returns the stored entry, or null if the browser refused it.
export function saveLevel(id, def) {
    const all = loadLevels();
    const now = Date.now();
    const old = all[id];
    // Two saves in the same millisecond still count as different versions
    const updated = old && old.updated >= now ? old.updated + 1 : now;
    all[id] = { id, created: old ? old.created : now, updated, tested: old ? old.tested : null, best: null, def };
    return writeLevels(all) ? all[id] : null;
}

// Every level, newest change first
export function levelList() {
    return Object.values(loadLevels())
        .filter(e => e && e.def && e.def.level)
        .sort((a, b) => b.updated - a.updated);
}

// A play from My Levels. Returns { record, newBest } like campaign progress does.
export function recordLevelBest(id, { stars, points }) {
    const all = loadLevels();
    const entry = all[id];
    if (!entry) return { record: null, newBest: false };
    const old = entry.best;
    const newBest = !old || points > old.points;
    entry.best = {
        stars: Math.max(stars, old ? old.stars : 0),
        points: Math.max(points, old ? old.points : 0)
    };
    writeLevels(all);
    return { record: { best: entry.best.points, stars: entry.best.stars }, newBest };
}

// The version open now passed a play-test
export function markTested(id) {
    const all = loadLevels();
    if (!all[id]) return;
    all[id].tested = all[id].updated;
    writeLevels(all);
}

export function isTested(entry) {
    return !!entry && entry.tested === entry.updated;
}

export function deleteLevel(id) {
    const all = loadLevels();
    if (!all[id]) return;
    delete all[id];
    writeLevels(all);
    if (lastEditedLevel() === id) localStorage.removeItem(LAST_KEY);
}

export function lastEditedLevel() {
    return localStorage.getItem(LAST_KEY);
}

export function rememberLastEdited(id) {
    try {
        localStorage.setItem(LAST_KEY, id);
    } catch (e) {
        // not important
    }
}

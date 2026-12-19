// Levels come in packs of five. The first pack is open; each next one opens once the player has earned
// enough stars in total. A level already solved stays playable whatever happens, and so does a level of a pack
// the player had open before a new pack was put in ahead of it (MOVED_PACKS).
import { CHALLENGES } from './levels.js';
import { levelRecord, loadProgress, starsOf, totalStars } from './progress.js';

export const PACK_SIZE = 5;
export const PACK_TITLES = [
    'First Steps', 'Getting Tricky', 'Hazard Zone', 'Master Class', 'Event Horizon', 'Material World', 'Chain Reactions',
    'Contraptions', 'Road Trip', 'Water & Sand', 'Sketchbook', 'Rope & Pulley', 'Jelly Jam', 'Liftoff', 'Topsy-Turvy', 'Music Box', 'Off-Road', 'Stunt Show',
    'Grand Tour', 'Singularity', 'Workshop', 'Odd Jobs', 'Heavy Lifting', 'Live Wires'
];
// Total stars needed for each pack
export const STARS_TO_OPEN = [0, 5, 12, 20, 30, 36, 44, 52, 60, 68, 76, 84, 92, 100, 108, 116, 124, 132, 140, 148, 156, 164, 172, 180];

// Packs that a new pack was put in ahead of, so they now need more stars: a player who already had the stars
// that opened one keeps its levels open. Checked once per browser, the first time the game asks (the stored
// list of what was checked is OPEN_KEY's), so the stars earned since don't count.
const MOVED_PACKS = [
    // Heavy Lifting (2026-12-19) went in before Live Wires, which opened at 172 stars until then
    { name: 'live-wires-180', stars: 172, ids: ['short-circuit', 'lightning-strike', 'wet-wire', 'pull-the-plug'] }
];
export const OPEN_KEY = 'gravity_sketch_kept_open_v1'; // { checked: [names], ids: [level ids kept open] }

let keptCache = null;
// The levels kept open for this player (a Set of ids); the first call for a moved pack decides it
export function keptOpen(progress = loadProgress()) {
    if (keptCache) return keptCache;
    let kept = null;
    try {
        kept = JSON.parse(localStorage.getItem(OPEN_KEY) || 'null');
    } catch (e) {
        kept = null;
    }
    if (!kept || !Array.isArray(kept.checked) || !Array.isArray(kept.ids)) kept = { checked: [], ids: [] };
    const fresh = MOVED_PACKS.filter(m => !kept.checked.includes(m.name));
    if (fresh.length > 0) {
        const total = totalStars(progress);
        fresh.forEach(m => {
            kept.checked.push(m.name);
            if (total >= m.stars) m.ids.forEach(id => { if (!kept.ids.includes(id)) kept.ids.push(id); });
        });
        try {
            localStorage.setItem(OPEN_KEY, JSON.stringify(kept));
        } catch (e) {
            // Storage blocked: decided again next visit, the same way
        }
    }
    keptCache = new Set(kept.ids);
    return keptCache;
}

// Called at start-up, so the check runs before any star of this version can be earned
export function initPacks() {
    keptCache = null;
    keptOpen();
}

// Progress reset: nothing is kept open any more, and the check isn't run again
export function forgetKeptOpen() {
    try {
        localStorage.setItem(OPEN_KEY, JSON.stringify({ checked: MOVED_PACKS.map(m => m.name), ids: [] }));
    } catch (e) {
        // Storage blocked
    }
    keptCache = new Set();
}

export function packCount() {
    return Math.ceil(CHALLENGES.length / PACK_SIZE);
}

export function packOf(index) {
    return Math.floor(index / PACK_SIZE);
}

export function packLevels(pack) {
    const out = [];
    for (let i = pack * PACK_SIZE; i < Math.min(CHALLENGES.length, (pack + 1) * PACK_SIZE); i++) out.push(i);
    return out;
}

export function packTitle(pack) {
    return PACK_TITLES[pack] || `Pack ${pack + 1}`;
}

export function starsToOpen(pack) {
    return STARS_TO_OPEN[pack] !== undefined ? STARS_TO_OPEN[pack] : pack * 7;
}

export function packStars(pack, progress = loadProgress()) {
    return starsOf(packLevels(pack), progress);
}

export function packUnlocked(pack, progress = loadProgress()) {
    if (totalStars(progress) >= starsToOpen(pack)) return true;
    const kept = keptOpen(progress);
    return kept.size > 0 && packLevels(pack).some(i => kept.has(CHALLENGES[i].id));
}

export function levelUnlocked(index, progress = loadProgress()) {
    if (index < 0 || index >= CHALLENGES.length) return false;
    return packUnlocked(packOf(index), progress) || !!levelRecord(index, progress);
}

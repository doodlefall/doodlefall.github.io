// Levels come in packs of five. The first pack is open; each next one opens once the player has earned
// enough stars in total. A level already solved stays playable whatever happens.
import { CHALLENGES } from './levels.js';
import { levelRecord, loadProgress, starsOf, totalStars } from './progress.js';

export const PACK_SIZE = 5;
export const PACK_TITLES = [
    'First Steps', 'Getting Tricky', 'Hazard Zone', 'Master Class', 'Event Horizon', 'Material World', 'Chain Reactions',
    'Contraptions', 'Road Trip'
];
export const STARS_TO_OPEN = [0, 5, 12, 20, 30, 36, 44, 52, 60]; // total stars needed for each pack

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
    return totalStars(progress) >= starsToOpen(pack);
}

export function levelUnlocked(index, progress = loadProgress()) {
    if (index < 0 || index >= CHALLENGES.length) return false;
    return packUnlocked(packOf(index), progress) || !!levelRecord(index, progress);
}

// Levels come in packs of five. The first pack is open; each next one opens once enough levels of
// the pack before it are solved.
import { CHALLENGES } from './levels.js';

export const PACK_SIZE = 5;
export const SOLVES_TO_UNLOCK = 3;
export const PACK_TITLES = ['First Steps', 'Getting Tricky', 'Hazard Zone', 'Master Class'];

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

export function solvedInPack(pack, solved) {
    return packLevels(pack).filter(i => solved.has(i)).length;
}

export function packUnlocked(pack, solved) {
    return pack === 0 || (packUnlocked(pack - 1, solved) && solvedInPack(pack - 1, solved) >= SOLVES_TO_UNLOCK);
}

export function levelUnlocked(index, solved) {
    return index >= 0 && index < CHALLENGES.length && packUnlocked(packOf(index), solved);
}

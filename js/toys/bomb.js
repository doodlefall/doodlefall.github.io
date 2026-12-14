// The bomb tool, and the blast that bombs and TNT share.
import { updateChallengeHud } from '../challenges/challenge.js';
import { state } from '../core/state.js';
import { setGravityState } from '../scene/simulation.js';
import { BLAST_REACH, startBlast } from '../physics/blast.js';
import { setExploder } from '../physics/materials.js';
import { consumeBodies } from './common.js';
import { resumeFromRewind } from './rewind.js';

// ---- Bomb ------------------------------------------------------------
// About 1.5 blocks of TNT at the defaults (power 1, brush 14 px), more with a bigger brush
export function detonateBomb(pt) {
    if (state.timePaused) resumeFromRewind();
    if (!state.gravityEnabled) setGravityState(true);
    startBlast(pt, state.bombPower * (0.6 + (0.9 * state.brushSize) / 14), { heat: 0.6 });
    if (state.challenge) {
        state.challenge.used++;
        updateChallengeHud();
    }
}

// A blast at pt as it used to be given (gunpowder going bang, a gas cloud popping: what they hand initGas and
// fuels.js): as far as radius, as hard as power. Its energy is what reaches that far (physics/blast.js)
export function blast(pt, radius, power, { heat = 0 } = {}) {
    startBlast(pt, Math.pow(radius / BLAST_REACH, 3) * Math.max(0.1, power), { heat });
}

// TNT going off: the block goes, and blasts by its size (a 36x36 block is 1)
function explodeTnt(b) {
    const pt = { x: b.position.x, y: b.position.y };
    const size = Math.sqrt(b.area);
    consumeBodies([b], true);
    startBlast(pt, b.area / (36 * 36), { half: size / 2, heat: 1 });
}
setExploder(explodeTnt);

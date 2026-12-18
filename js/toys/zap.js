// The Zap tool (docs/electricity.md, stage 2): a click strikes the point with a bolt from the sky. What it does to
// what it strikes is physics/electricity.js zapAt; like the Bomb, it starts a paused world and costs a piece in a level.
import { updateChallengeHud } from '../challenges/challenge.js';
import { state } from '../core/state.js';
import { zapAt } from '../physics/electricity.js';
import { getUserBodyAtPoint } from '../physics/queries.js';
import { setGravityState } from '../scene/simulation.js';
import { resumeFromRewind } from './rewind.js';

export function zap(pt) {
    if (state.timePaused) resumeFromRewind();
    if (!state.gravityEnabled) setGravityState(true);
    zapAt(pt, getUserBodyAtPoint(pt, true));
    if (state.challenge) {
        state.challenge.used++;
        updateChallengeHud();
    }
}

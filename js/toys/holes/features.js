// Every behaviour a hole can have, in the order their hooks run.
import { feedingFeature } from '../../challenges/feeding.js';
import { lensFeature } from '../../render/holes-lens.js';
import { lookFeature } from '../../render/holes.js';
import { bellyFeature } from './belly.js';
import { registerHoleFeature } from './core.js';
import { feedsFeature } from './feeds.js';
import { groundFeature } from './ground.js';
import { gunFeature } from './gun.js';
import { jetsFeature } from './jets.js';
import { lifeFeature } from './life.js';
import { motionFeature } from './motion.js';
import { orbitsFeature } from './orbits.js';
import { timeFeature } from './time.js';
import { voiceFeature } from './voice.js';
import { whirlFeature } from './whirl.js';

export function initHoles() {
    [
        motionFeature, lifeFeature, gunFeature, feedsFeature, jetsFeature, timeFeature, orbitsFeature, whirlFeature,
        groundFeature, bellyFeature, feedingFeature, voiceFeature, lensFeature, lookFeature
    ].forEach(registerHoleFeature);
}

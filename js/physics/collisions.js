// What happens on impact: sparks, chimes, note blocks, corrosion and challenge spikes.
import { popHero, ringChime } from '../challenges/challenge.js';
import { playCollisionNote } from '../audio/audio.js';
import { Events, engine } from '../core/engine.js';
import { state } from '../core/state.js';
import { FLUID_TYPES, corrode, mixFluids } from './fluids.js';
import { materialImpact } from './materials.js';
import { ringNoteBlock } from '../toys/notes.js';

export const MAX_SPARKS = 400;

// How fast two bodies close in on each other along the contact: a glancing slide counts for little
function approachSpeed(a, b, collision) {
    const n = collision.normal;
    return Math.abs((a.velocity.x - b.velocity.x) * n.x + (a.velocity.y - b.velocity.y) * n.y);
}

export function initCollisions() {
    Events.on(engine, 'collisionStart', event => {
        const pairs = event.pairs;
        for (let i = 0; i < pairs.length; i++) {
            const { bodyA, bodyB, collision } = pairs[i];
            const relVx = bodyA.velocity.x - bodyB.velocity.x;
            const relVy = bodyA.velocity.y - bodyB.velocity.y;
            const impactSpeed = Math.hypot(relVx, relVy);
            const parentA = bodyA.parent;
            const parentB = bodyB.parent;
            const metaA = parentA.customMeta;
            const metaB = parentB.customMeta;

            // Acid & lava eat whatever they touch
            const corrosiveA = !!(metaA && metaA.fluidKind && FLUID_TYPES[metaA.fluidKind] && FLUID_TYPES[metaA.fluidKind].corrosion);
            const corrosiveB = !!(metaB && metaB.fluidKind && FLUID_TYPES[metaB.fluidKind] && FLUID_TYPES[metaB.fluidKind].corrosion);
            if (corrosiveA !== corrosiveB) {
                corrode(corrosiveA ? parentB : parentA, corrosiveA ? parentA : parentB, collision);
            }
            // Water thins acid
            if (metaA && metaB && metaA.fluidKind && metaB.fluidKind && metaA.fluidKind !== metaB.fluidKind) {
                mixFluids(parentA, parentB);
            }

            // Glass and ice break and TNT goes off on a hard enough hit, balloons pop on spikes and shards
            if ((metaA && metaA.material) || (metaB && metaB.material)) {
                materialImpact(parentA, parentB, approachSpeed(parentA, parentB, collision), collision);
            }

            // Challenge spikes pop the golden ball
            if (metaA && metaB && ((metaA.isHero && metaB.hazard) || (metaB.isHero && metaA.hazard))) {
                popHero(metaA.isHero ? parentA : parentB);
            }

            // Note blocks sing instead of the usual chime
            const noteBlock = metaA && metaA.note ? parentA : (metaB && metaB.note ? parentB : null);
            if (noteBlock) {
                const hitter = noteBlock === parentA ? parentB : parentA;
                const hitSpeed = Math.hypot(hitter.velocity.x, hitter.velocity.y);
                const minSpeed = hitter.customMeta && hitter.customMeta.isFluid ? 3 : 0.8;
                if (hitSpeed > minSpeed) {
                    ringNoteBlock(noteBlock, hitSpeed);
                    if (noteBlock.customMeta.chime) ringChime(noteBlock);
                }
            } else if (impactSpeed > 2.6) {
                const effectiveMass = bodyA.isStatic ? bodyB.mass : (bodyB.isStatic ? bodyA.mass : Math.min(bodyA.mass, bodyB.mass));
                playCollisionNote(impactSpeed, effectiveMass);
            }

            const fluidOnFluid = bodyA.parent.customMeta && bodyA.parent.customMeta.isFluid
                && bodyB.parent.customMeta && bodyB.parent.customMeta.isFluid;
            if (!fluidOnFluid && impactSpeed > 5.2 && state.particles.length < MAX_SPARKS
                && collision && collision.supports && collision.supports.length > 0) {
                const pt = collision.supports[0];
                const sparkColor = (bodyA.customMeta && bodyA.customMeta.color) || (bodyB.customMeta && bodyB.customMeta.color) || '#fde047';
                const count = Math.min(8, Math.floor(impactSpeed * 0.7));
                for (let s = 0; s < count; s++) {
                    const ang = Math.random() * Math.PI * 2;
                    const spd = 1.5 + Math.random() * 4.5;
                    state.particles.push({
                        x: pt.x,
                        y: pt.y,
                        vx: Math.cos(ang) * spd,
                        vy: Math.sin(ang) * spd,
                        life: 1.0,
                        color: sparkColor
                    });
                }
            }
        }
    });
}

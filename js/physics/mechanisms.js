// Motors, thrusters and breakable joints, stepped before each physics update.
import { Composite, Constraint, world, worldRemove } from '../core/engine.js';
import { state } from '../core/state.js';
import { wakeBody } from './body-utils.js';
import { addForce } from './forces.js';
import { jointStretch, letJointTurn, turnJoint } from './motors.js';
import { localToWorld } from './queries.js';
import { poweredShare } from './electricity.js';
import { driveCarAxle, stepCars } from '../tools/car.js';

// How hard an electric motor turns against its setting (0: it turns freely), by the current through its pin: a current
// through the pin runs through both its bodies, so the less of theirs (pinned to the world: its one body's)
function electricTurn(c) {
    const a = c.bodyA && !c.bodyA.isStatic && c.bodyA.customMeta ? c.bodyA.customMeta.amps || 0 : Infinity;
    const b = c.bodyB && !c.bodyB.isStatic && c.bodyB.customMeta ? c.bodyB.customMeta.amps || 0 : Infinity;
    const amps = Math.min(a, b);
    return amps === Infinity ? 0 : poweredShare(amps);
}

export function stepMotorsThrustersAndBreakables() {
    const constraints = Composite.allConstraints(world);
    const broken = [];

    for (let i = 0; i < constraints.length; i++) {
        const c = constraints[i];
        const cA = c.bodyA;
        const cB = c.bodyB;
        const meta = c.customMeta;
        if (!meta) continue;
        // A pulley's rope has no motor, and a Breakable one snaps by its pull, not its straight length: the solver
        // knows its pull only as it solves it, later in the step (physics/pulley-joints.js stepWorldPulleys)
        if (meta.jointType === 'pulley') continue;

        // A car's axle: driven with the keys (or always, in Auto), braked, or rolling freely
        if (meta.drive) {
            driveCarAxle(c, meta);
        } else if (meta.jointType === 'pin' && meta.motorEnabled && !(meta.motorElectric && !electricTurn(c))) {
            // Motorized pin axle spin (an electric one by the current through its pin: electricTurn)
            const targetAngVel = meta.motorSpeed * 0.045 * (meta.motorElectric ? electricTurn(c) : 1);
            wakeBody(c.bodyA);
            wakeBody(c.bodyB);
            const movA = cA && !cA.isStatic ? cA : null;
            const movB = cB && !cB.isStatic ? cB : null;
            if (movA && movB) {
                // An axle between two bodies turns the lighter one (the wheel) relative to the heavier one
                // (the chassis); spinning the chassis itself would send a car cartwheeling.
                const [rotor, base] = movA.mass <= movB.mass ? [movA, movB] : [movB, movA];
                turnJoint(c, rotor, base, targetAngVel);
            } else if (movA || movB) {
                // Pinned to the world or to a wall: just spin it
                turnJoint(c, movA || movB, null, targetAngVel);
            }
        } else {
            letJointTurn(c); // a motor switched off
        }

        // Breakable stress check
        if (meta.breakStress) {
            if (jointStretch(c) > meta.breakStress) {
                const pA = Constraint.pointAWorld(c);
                const pB = Constraint.pointBWorld(c);
                broken.push(c);
                for (let s = 0; s < 6; s++) {
                    const ang = Math.random() * Math.PI * 2;
                    state.particles.push({
                        x: (pA.x + pB.x) / 2,
                        y: (pA.y + pB.y) / 2,
                        vx: Math.cos(ang) * 3.5,
                        vy: Math.sin(ang) * 3.5,
                        life: 1.0,
                        color: '#fb7185'
                    });
                }
            }
        }
    }

    stepCars();

    if (broken.length > 0) {
        worldRemove(broken);
        broken.forEach(c => { wakeBody(c.bodyA); wakeBody(c.bodyB); });
    }

    // Apply Rocket Thruster forces
    for (let i = 0; i < state.thrusters.length; i++) {
        const t = state.thrusters[i];
        if (!t.body || t.body.isStatic) continue;
        const firing = t.autoFire || state.boostKeyHeld;
        if (!firing) continue;
        wakeBody(t.body);

        const cos = Math.cos(t.body.angle);
        const sin = Math.sin(t.body.angle);
        const worldDir = {
            x: t.localDir.x * cos - t.localDir.y * sin,
            y: t.localDir.x * sin + t.localDir.y * cos
        };
        const worldPos = localToWorld(t.body, t.localPos);
        const forceMag = 0.00075 * t.power * Math.max(0.6, t.body.mass);
        addForce(t.body, worldDir.x * forceMag, worldDir.y * forceMag, worldPos);

        // Exhaust flame particle
        if (Math.random() < 0.65) {
            state.particles.push({
                x: worldPos.x - worldDir.x * 10,
                y: worldPos.y - worldDir.y * 10,
                vx: -worldDir.x * (3 + Math.random() * 2.5) + (Math.random() - 0.5),
                vy: -worldDir.y * (3 + Math.random() * 2.5) + (Math.random() - 0.5),
                life: 0.75,
                color: Math.random() < 0.5 ? '#f97316' : '#fde047'
            });
        }
    }
}

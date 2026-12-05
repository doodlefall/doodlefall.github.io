// Creating rocket thrusters on a body.
import { state } from '../core/state.js';
import { showToast } from '../ui/toast.js';

export function finalizeThrusterCreation(start, endPt) {
    const dx = endPt.x - start.x;
    const dy = endPt.y - start.y;
    const len = Math.hypot(dx, dy);
    // Default upward thrust if clicked without dragging
    const worldDir = len > 8
        ? { x: dx / len, y: dy / len }
        : { x: 0, y: -1 };

    const cos = Math.cos(-start.body.angle);
    const sin = Math.sin(-start.body.angle);
    const localDir = {
        x: worldDir.x * cos - worldDir.y * sin,
        y: worldDir.x * sin + worldDir.y * cos
    };

    const thruster = {
        body: start.body,
        localPos: start.localPos,
        localDir,
        power: state.thrustPower,
        autoFire: state.thrusterAuto,
        color: '#f97316'
    };
    state.thrusters.push(thruster);
    state.actionHistory.push({ bodies: [], constraints: [], thruster });
    showToast(state.thrusterAuto ? 'Auto-Firing Thruster Mounted!' : 'Manual Thruster Mounted (Hold W / ↑)!');
}

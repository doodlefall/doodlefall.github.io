// Picking the next colour from the active palette.
import { state } from '../core/state.js';

export function getNextColor() {
    const palettes = {
        neon: ['#f43f5e', '#d946ef', '#8b5cf6', '#06b6d4', '#10b981', '#eab308'],
        pastel: ['#fda4af', '#f0abfc', '#c4b5fd', '#bae6fd', '#a7f3d0', '#fde68a'],
        earthy: ['#f59e0b', '#10b981', '#14b8a6', '#84cc16', '#eab308', '#fb923c']
    };

    if (state.palette === 'custom') {
        return state.customColor;
    }
    if (state.palette === 'rainbow') {
        state.hueCounter = (state.hueCounter + 14) % 360;
        return `hsl(${state.hueCounter}, 88%, 62%)`;
    }
    const list = palettes[state.palette] || palettes.neon;
    state.hueCounter = (state.hueCounter + 1) % list.length;
    return list[state.hueCounter];
}

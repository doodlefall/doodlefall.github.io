// The directions an outline's sides face (one per direction, as Matter.js 0.19's Axes (MIT) kept them):
// body.axes, which the game copies and turns with the body.
import { Vector } from './vector.js';

// One outward direction of length 1 per side, sides facing the same way (to 3 decimals of their slope)
// kept once: the first such side in the outline's order
function fromVertices(vertices) {
    const axes = {};
    for (let i = 0; i < vertices.length; i++) {
        const j = (i + 1) % vertices.length;
        const normal = Vector.normalise({ x: vertices[j].y - vertices[i].y, y: vertices[i].x - vertices[j].x });
        const gradient = (normal.y === 0) ? Infinity : (normal.x / normal.y);
        axes[gradient.toFixed(3).toString()] = normal;
    }
    return Object.keys(axes).map(key => axes[key]);
}

// Turns every direction by angle (nothing at all for angle 0)
function rotate(axes, angle) {
    if (angle === 0) return;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let i = 0; i < axes.length; i++) {
        const axis = axes[i];
        const xx = axis.x * cos - axis.y * sin;
        axis.y = axis.x * sin + axis.y * cos;
        axis.x = xx;
    }
}

export const Axes = { fromVertices, rotate };

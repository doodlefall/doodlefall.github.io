// Turning a terrain surface line into bodies: fixed strokes along the surface, made of the chosen surface.
import { createStrokeRigidBody } from '../physics/factories.js';
import { applySurface, surfaceColor } from './surfaces.js';

export const GROUND_THICKNESS = 26; // thick enough that fast wheels don't tunnel through
export const GROUND_EPSILON = 2; // px the stroke may simplify away: hills stay round instead of angular
const CHUNK_POINTS = 25; // a stroke keeps at most 29 points, so long ground is split to keep its detail
const MAX_CHUNKS = 5;

// The ground along these points (left to right): a list of fixed stroke bodies whose ends overlap, so
// nothing catches on a seam. Each one carries customMeta.terrain, which the renderer fills under.
export function buildGround(points, surface) {
    if (points.length < 2) return [];
    // Few, long chunks for wide terrain rather than many short ones
    const per = Math.max(CHUNK_POINTS, Math.ceil((points.length - 1) / MAX_CHUNKS) + 1);
    const bodies = [];
    for (let start = 0; start < points.length - 1; start += per - 1) {
        const chunk = points.slice(start, start + per);
        if (chunk.length < 2) break;
        const body = createStrokeRigidBody(chunk, GROUND_THICKNESS, surfaceColor(surface), true, GROUND_EPSILON);
        if (!body) continue;
        applySurface(body, surface);
        bodies.push(body);
    }
    return bodies;
}

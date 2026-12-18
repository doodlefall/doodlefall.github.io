// The game's contact tests between convex parts: the separating-axis test, and a band (a thick ray) swept
// across bodies. These are Matter 0.19's own (Collision.collides and Query.ray), copied operation for
// operation, so they give every answer Matter gave, down to two outlines that only just touch.

// The least overlap of two outlines along the axes, or a number <= 0 as soon as one axis separates them.
// Matter's Collision._overlapAxes.
function leastOverlap(vertsA, vertsB, axes) {
    const countA = vertsA.length;
    const countB = vertsB.length;
    const ax = vertsA[0].x;
    const ay = vertsA[0].y;
    const bx = vertsB[0].x;
    const by = vertsB[0].y;
    let least = Number.MAX_VALUE;
    for (let i = 0; i < axes.length; i++) {
        const nx = axes[i].x;
        const ny = axes[i].y;
        let minA = ax * nx + ay * ny;
        let maxA = minA;
        let minB = bx * nx + by * ny;
        let maxB = minB;
        for (let j = 1; j < countA; j++) {
            const d = vertsA[j].x * nx + vertsA[j].y * ny;
            if (d > maxA) maxA = d;
            else if (d < minA) minA = d;
        }
        for (let j = 1; j < countB; j++) {
            const d = vertsB[j].x * nx + vertsB[j].y * ny;
            if (d > maxB) maxB = d;
            else if (d < minB) minB = d;
        }
        const ab = maxA - minB;
        const ba = maxB - minA;
        const overlap = ab < ba ? ab : ba;
        if (overlap < least) {
            least = overlap;
            if (overlap <= 0) break;
        }
    }
    return least;
}

// Do two convex outlines, each with its vertices and the axes of its edges, overlap? Touching is not
// overlapping.
export function convexOverlap(a, b) {
    return leastOverlap(a.vertices, b.vertices, a.axes) > 0 && leastOverlap(b.vertices, a.vertices, b.axes) > 0;
}

function boundsOverlap(a, b) {
    return a.min.x <= b.max.x && a.max.x >= b.min.x && a.max.y >= b.min.y && a.min.y <= b.max.y;
}

// The edges' normals, one per direction (Matter's Axes.fromVertices: parallel edges share one, keyed by
// slope to 3 decimals)
function axesOf(vertices) {
    const bySlope = {};
    for (let i = 0; i < vertices.length; i++) {
        const j = (i + 1) % vertices.length;
        const x = vertices[j].y - vertices[i].y;
        const y = vertices[i].x - vertices[j].x;
        const length = Math.sqrt(x * x + y * y);
        const axis = length === 0 ? { x: 0, y: 0 } : { x: x / length, y: y / length };
        const slope = axis.y === 0 ? Infinity : axis.x / axis.y;
        bySlope[slope.toFixed(3).toString()] = axis;
    }
    return Object.values(bySlope);
}

// The middle of an outline by area (Matter's Vertices.centre)
function centreOf(vertices) {
    let area = 0;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
        area += (vertices[j].x - vertices[i].x) * (vertices[j].y + vertices[i].y);
    }
    area /= 2;
    let x = 0;
    let y = 0;
    for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i];
        const b = vertices[(i + 1) % vertices.length];
        const cross = a.x * b.y - a.y * b.x;
        x += (a.x + b.x) * cross;
        y += (a.y + b.y) * cross;
    }
    return { x: x / (6 * area), y: y / (6 * area) };
}

// The band from `from` to `to`, `width` wide, as the rectangle Matter's Query.ray made for it
// (Bodies.rectangle around the band's middle, turned to its angle): its corners, axes and bounds. A band
// of no length has no outline (its corners are not numbers) and its bounds hold nothing, so it hits nothing.
export function bandOutline(from, to, width) {
    width = width || 1e-100;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const dx = from.x - to.x;
    const dy = from.y - to.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    const px = 0.5 * (to.x + from.x);
    const py = 0.5 * (to.y + from.y);

    // Drawn from the origin, then moved so that its middle is at (px, py)
    const vertices = [{ x: 0, y: 0 }, { x: length, y: 0 }, { x: length, y: width }, { x: 0, y: width }];
    const axes = axesOf(vertices);
    const centre = centreOf(vertices);
    for (const v of vertices) {
        v.x += -centre.x;
        v.y += -centre.y;
        v.x += px;
        v.y += py;
    }

    // Turned about its middle
    if (angle !== 0) {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        for (const v of vertices) {
            const ox = v.x - px;
            const oy = v.y - py;
            v.x = px + (ox * cos - oy * sin);
            v.y = py + (ox * sin + oy * cos);
        }
        for (const axis of axes) {
            const x = axis.x * cos - axis.y * sin;
            axis.y = axis.x * sin + axis.y * cos;
            axis.x = x;
        }
    }

    const bounds = { min: { x: Infinity, y: Infinity }, max: { x: -Infinity, y: -Infinity } };
    for (const v of vertices) {
        if (v.x > bounds.max.x) bounds.max.x = v.x;
        if (v.x < bounds.min.x) bounds.min.x = v.x;
        if (v.y > bounds.max.y) bounds.max.y = v.y;
        if (v.y < bounds.min.y) bounds.min.y = v.y;
    }
    return { vertices, axes, bounds };
}

// Does the band cross any of bodies? A body is crossed when one of its convex parts overlaps the band
// (part 0 of a body made of several is their hull, and isn't asked).
export function bandHits(bodies, from, to, width) {
    const band = bandOutline(from, to, width);
    for (const body of bodies) {
        if (!boundsOverlap(body.bounds, band.bounds)) continue;
        const parts = body.parts;
        for (let i = parts.length === 1 ? 0 : 1; i < parts.length; i++) {
            const part = parts[i];
            if (boundsOverlap(part.bounds, band.bounds) && convexOverlap(part, band)) return true;
        }
    }
    return false;
}

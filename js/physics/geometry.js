// Sums on outlines: lists of points { x, y } in the world, which runs y-down. The sums are Matter's own
// (Vertices.contains, centre and clockwiseSort), step for step, so the game gets the same numbers to the
// last bit whichever physics engine runs.

// Is pt inside the convex outline vs? vs must go clockwise on screen, as every body's outline does.
export function pointInConvex(vs, pt) {
    const x = pt.x;
    const y = pt.y;
    let a = vs[vs.length - 1];
    for (let i = 0; i < vs.length; i++) {
        const b = vs[i];
        if ((x - a.x) * (b.y - a.y) + (y - a.y) * (a.x - b.x) > 0) return false;
        a = b;
    }
    return true;
}

// The outline's area, positive when it goes clockwise on screen
function signedArea(vs) {
    let sum = 0;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) sum += (vs[j].x - vs[i].x) * (vs[j].y + vs[i].y);
    return sum / 2;
}

// The middle of the area inside the outline (its centre of mass, when it is all the same stuff)
export function polygonCentre(vs) {
    const area = signedArea(vs);
    let x = 0;
    let y = 0;
    for (let i = 0; i < vs.length; i++) {
        const a = vs[i];
        const b = vs[(i + 1) % vs.length];
        const cross = a.x * b.y - a.y * b.x;
        x += (a.x + b.x) * cross;
        y += (a.y + b.y) * cross;
    }
    return { x: x / (6 * area), y: y / (6 * area) };
}

// Puts the points in order round their average, clockwise on screen. Sorts vs itself, and returns it.
export function sortClockwise(vs) {
    let mx = 0;
    let my = 0;
    for (let i = 0; i < vs.length; i++) {
        mx += vs[i].x;
        my += vs[i].y;
    }
    mx /= vs.length;
    my /= vs.length;
    return vs.sort((p, q) => Math.atan2(p.y - my, p.x - mx) - Math.atan2(q.y - my, q.x - mx));
}

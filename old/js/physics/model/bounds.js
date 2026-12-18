// Boxes round outlines ({ min: { x, y }, max: { x, y } }), after Matter.js 0.19's Bounds (MIT).

// A box round vertices (or a box at (0, 0) when left out)
function create(vertices) {
    const bounds = { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } };
    if (vertices) update(bounds, vertices);
    return bounds;
}

// Fits bounds round vertices, then stretches it by velocity (when given) on the side it moves to
function update(bounds, vertices, velocity) {
    bounds.min.x = Infinity;
    bounds.max.x = -Infinity;
    bounds.min.y = Infinity;
    bounds.max.y = -Infinity;
    for (let i = 0; i < vertices.length; i++) {
        const vertex = vertices[i];
        if (vertex.x > bounds.max.x) bounds.max.x = vertex.x;
        if (vertex.x < bounds.min.x) bounds.min.x = vertex.x;
        if (vertex.y > bounds.max.y) bounds.max.y = vertex.y;
        if (vertex.y < bounds.min.y) bounds.min.y = vertex.y;
    }
    if (velocity) {
        if (velocity.x > 0) {
            bounds.max.x += velocity.x;
        } else {
            bounds.min.x += velocity.x;
        }
        if (velocity.y > 0) {
            bounds.max.y += velocity.y;
        } else {
            bounds.min.y += velocity.y;
        }
    }
}

function contains(bounds, point) {
    return point.x >= bounds.min.x && point.x <= bounds.max.x
        && point.y >= bounds.min.y && point.y <= bounds.max.y;
}

function overlaps(boundsA, boundsB) {
    return (boundsA.min.x <= boundsB.max.x && boundsA.max.x >= boundsB.min.x
        && boundsA.max.y >= boundsB.min.y && boundsA.min.y <= boundsB.max.y);
}

function translate(bounds, vector) {
    bounds.min.x += vector.x;
    bounds.max.x += vector.x;
    bounds.min.y += vector.y;
    bounds.max.y += vector.y;
}

// Moves bounds so its top left corner is at position
function shift(bounds, position) {
    const deltaX = bounds.max.x - bounds.min.x;
    const deltaY = bounds.max.y - bounds.min.y;
    bounds.min.x = position.x;
    bounds.max.x = position.x + deltaX;
    bounds.min.y = position.y;
    bounds.max.y = position.y + deltaY;
}

export const Bounds = { create, update, contains, overlaps, translate, shift };

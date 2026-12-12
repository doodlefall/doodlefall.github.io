// Outlines: a body's corner points, in order, after Matter.js 0.19's Vertices (MIT), step for step, so
// every area, centre and inertia comes out as Matter's did, to the last bit. A body's outline goes
// clockwise on screen (the world runs y-down).
import { clamp, extend } from './common.js';
import { Vector } from './vector.js';

// A corner point of a body's outline: where it is, its place in the outline, and its body. Made by a
// constructor rather than as { x, y, ... }: Chrome then keeps x and y as plain numbers, where an object
// literal's would make a new number object on every write (every corner of every body moves every step).
// It is still a plain object to everything else ({}.constructor, the same fields in the same order).
function Corner(x, y, index, body) {
    this.x = x;
    this.y = y;
    this.index = index;
    this.body = body;
    this.isInternal = false;
}
Corner.prototype = Object.prototype;

// New corners for body, at points (a list of { x, y })
function create(points, body) {
    const vertices = [];
    for (let i = 0; i < points.length; i++) {
        const point = points[i];
        vertices.push(new Corner(point.x, point.y, i, body));
    }
    return vertices;
}

// Corners from a path such as 'L 0 0 L 10 0 L 10 10': the numbers are read from the text, as Matter did
// (the polygon makers round theirs to 3 decimals this way)
function fromPath(path, body) {
    const pathPattern = /L?\s*([-\d.e]+)[\s,]*([-\d.e]+)*/ig;
    const points = [];
    path.replace(pathPattern, (match, x, y) => {
        points.push({ x: parseFloat(x), y: parseFloat(y) });
    });
    return create(points, body);
}

// The middle of the area inside the outline
function centre(vertices) {
    const signedArea = area(vertices, true);
    let middle = { x: 0, y: 0 };
    for (let i = 0; i < vertices.length; i++) {
        const j = (i + 1) % vertices.length;
        const cross = Vector.cross(vertices[i], vertices[j]);
        const temp = Vector.mult(Vector.add(vertices[i], vertices[j]), cross);
        middle = Vector.add(middle, temp);
    }
    return Vector.div(middle, 6 * signedArea);
}

// The average of the corners
function mean(vertices) {
    const average = { x: 0, y: 0 };
    for (let i = 0; i < vertices.length; i++) {
        average.x += vertices[i].x;
        average.y += vertices[i].y;
    }
    return Vector.div(average, vertices.length);
}

// The area inside the outline: positive, or with signed true, positive when it goes clockwise on screen
function area(vertices, signed) {
    let area = 0;
    let j = vertices.length - 1;
    for (let i = 0; i < vertices.length; i++) {
        area += (vertices[j].x - vertices[i].x) * (vertices[j].y + vertices[i].y);
        j = i;
    }
    if (signed) return area / 2;
    return Math.abs(area) / 2;
}

// How hard the outline is to spin about (0, 0), for a body of mass spread evenly inside it
function inertia(vertices, mass) {
    let numerator = 0;
    let denominator = 0;
    const v = vertices;
    for (let n = 0; n < v.length; n++) {
        const j = (n + 1) % v.length;
        const cross = Math.abs(Vector.cross(v[j], v[n]));
        numerator += cross * (Vector.dot(v[j], v[j]) + Vector.dot(v[j], v[n]) + Vector.dot(v[n], v[n]));
        denominator += cross;
    }
    return (mass / 6) * (numerator / denominator);
}

// Moves every corner by vector (times scalar, 1 when left out)
function translate(vertices, vector, scalar) {
    scalar = typeof scalar !== 'undefined' ? scalar : 1;
    const translateX = vector.x * scalar;
    const translateY = vector.y * scalar;
    for (let i = 0; i < vertices.length; i++) {
        vertices[i].x += translateX;
        vertices[i].y += translateY;
    }
    return vertices;
}

// Turns every corner by angle about point (nothing at all for angle 0)
function rotate(vertices, angle, point) {
    if (angle === 0) return;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const pointX = point.x;
    const pointY = point.y;
    for (let i = 0; i < vertices.length; i++) {
        const vertex = vertices[i];
        const dx = vertex.x - pointX;
        const dy = vertex.y - pointY;
        vertex.x = pointX + (dx * cos - dy * sin);
        vertex.y = pointY + (dx * sin + dy * cos);
    }
    return vertices;
}

// Is point inside the outline? It must be convex and go clockwise on screen.
function contains(vertices, point) {
    const pointX = point.x;
    const pointY = point.y;
    let vertex = vertices[vertices.length - 1];
    for (let i = 0; i < vertices.length; i++) {
        const nextVertex = vertices[i];
        if ((pointX - vertex.x) * (nextVertex.y - vertex.y) + (pointY - vertex.y) * (vertex.x - nextVertex.x) > 0) {
            return false;
        }
        vertex = nextVertex;
    }
    return true;
}

// Stretches the outline by scaleX and scaleY away from point (its centre when left out)
function scale(vertices, scaleX, scaleY, point) {
    if (scaleX === 1 && scaleY === 1) return vertices;
    point = point || centre(vertices);
    for (let i = 0; i < vertices.length; i++) {
        const delta = Vector.sub(vertices[i], point);
        vertices[i].x = point.x + delta.x * scaleX;
        vertices[i].y = point.y + delta.y * scaleY;
    }
    return vertices;
}

// A new outline with every corner rounded off: radius (one for all, or one per corner, 8 when left out),
// with quality points per corner (-1, the default: more for a bigger radius, from qualityMin to qualityMax)
function chamfer(vertices, radius, quality, qualityMin, qualityMax) {
    if (typeof radius === 'number') {
        radius = [radius];
    } else {
        radius = radius || [8];
    }
    quality = (typeof quality !== 'undefined') ? quality : -1;
    qualityMin = qualityMin || 2;
    qualityMax = qualityMax || 14;

    const newVertices = [];
    for (let i = 0; i < vertices.length; i++) {
        const prevVertex = vertices[i - 1 >= 0 ? i - 1 : vertices.length - 1];
        const vertex = vertices[i];
        const nextVertex = vertices[(i + 1) % vertices.length];
        const currentRadius = radius[i < radius.length ? i : radius.length - 1];

        if (currentRadius === 0) {
            newVertices.push(vertex);
            continue;
        }

        const prevNormal = Vector.normalise({ x: vertex.y - prevVertex.y, y: prevVertex.x - vertex.x });
        const nextNormal = Vector.normalise({ x: nextVertex.y - vertex.y, y: vertex.x - nextVertex.x });
        const diagonalRadius = Math.sqrt(2 * Math.pow(currentRadius, 2));
        const radiusVector = Vector.mult(extend({}, prevNormal), currentRadius);
        const midNormal = Vector.normalise(Vector.mult(Vector.add(prevNormal, nextNormal), 0.5));
        const scaledVertex = Vector.sub(vertex, Vector.mult(midNormal, diagonalRadius));

        let precision = quality;
        if (quality === -1) precision = Math.pow(currentRadius, 0.32) * 1.75; // more points for a bigger radius
        precision = clamp(precision, qualityMin, qualityMax);
        if (precision % 2 === 1) precision += 1;

        const alpha = Math.acos(Vector.dot(prevNormal, nextNormal));
        const theta = alpha / precision;
        for (let j = 0; j < precision; j++) {
            newVertices.push(Vector.add(Vector.rotate(radiusVector, theta * j), scaledVertex));
        }
    }
    return newVertices;
}

// Puts the corners in order round their average, clockwise on screen. Sorts vertices itself, and returns it.
function clockwiseSort(vertices) {
    const middle = mean(vertices);
    vertices.sort((vertexA, vertexB) => Vector.angle(middle, vertexA) - Vector.angle(middle, vertexB));
    return vertices;
}

// true if the outline is convex, false if not, null if it can't tell (fewer than 3 corners, or all in a line)
function isConvex(vertices) {
    let flag = 0;
    const n = vertices.length;
    if (n < 3) return null;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const k = (i + 2) % n;
        let z = (vertices[j].x - vertices[i].x) * (vertices[k].y - vertices[j].y);
        z -= (vertices[j].y - vertices[i].y) * (vertices[k].x - vertices[j].x);
        if (z < 0) {
            flag |= 1;
        } else if (z > 0) {
            flag |= 2;
        }
        if (flag === 3) return false;
    }
    if (flag !== 0) return true;
    return null;
}

// The convex outline round the points (a new list of the same point objects)
function hull(vertices) {
    const upper = [];
    const lower = [];
    vertices = vertices.slice(0);
    vertices.sort((vertexA, vertexB) => {
        const dx = vertexA.x - vertexB.x;
        return dx !== 0 ? dx : vertexA.y - vertexB.y;
    });

    for (let i = 0; i < vertices.length; i += 1) {
        const vertex = vertices[i];
        while (lower.length >= 2 && Vector.cross3(lower[lower.length - 2], lower[lower.length - 1], vertex) <= 0) {
            lower.pop();
        }
        lower.push(vertex);
    }
    for (let i = vertices.length - 1; i >= 0; i -= 1) {
        const vertex = vertices[i];
        while (upper.length >= 2 && Vector.cross3(upper[upper.length - 2], upper[upper.length - 1], vertex) <= 0) {
            upper.pop();
        }
        upper.push(vertex);
    }
    // Each list ends where the other starts
    upper.pop();
    lower.pop();
    return upper.concat(lower);
}

export const Vertices = {
    create, fromPath, centre, mean, area, inertia, translate, rotate, contains, scale, chamfer,
    clockwiseSort, isConvex, hull
};

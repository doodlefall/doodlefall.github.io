// Sums on 2D points and directions ({ x, y }), after Matter.js 0.19's Vector (MIT), step for step: the
// body model's numbers depend on the order every sum is done in.

function create(x, y) {
    return { x: x || 0, y: y || 0 };
}

function clone(vector) {
    return { x: vector.x, y: vector.y };
}

function magnitude(vector) {
    return Math.sqrt((vector.x * vector.x) + (vector.y * vector.y));
}

function magnitudeSquared(vector) {
    return (vector.x * vector.x) + (vector.y * vector.y);
}

// Turned by angle about (0, 0); into output when given, else a new point
function rotate(vector, angle, output) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (!output) output = {};
    const x = vector.x * cos - vector.y * sin;
    output.y = vector.x * sin + vector.y * cos;
    output.x = x;
    return output;
}

// Turned by angle about point; into output when given, else a new point
function rotateAbout(vector, angle, point, output) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (!output) output = {};
    const x = point.x + ((vector.x - point.x) * cos - (vector.y - point.y) * sin);
    output.y = point.y + ((vector.x - point.x) * sin + (vector.y - point.y) * cos);
    output.x = x;
    return output;
}

// Of length 1 (or (0, 0) for (0, 0))
function normalise(vector) {
    const length = magnitude(vector);
    if (length === 0) return { x: 0, y: 0 };
    return { x: vector.x / length, y: vector.y / length };
}

function dot(vectorA, vectorB) {
    return (vectorA.x * vectorB.x) + (vectorA.y * vectorB.y);
}

function cross(vectorA, vectorB) {
    return (vectorA.x * vectorB.y) - (vectorA.y * vectorB.x);
}

// Which side of the line from a through b point c is on (the cross product of b - a and c - a)
function cross3(vectorA, vectorB, vectorC) {
    return (vectorB.x - vectorA.x) * (vectorC.y - vectorA.y) - (vectorB.y - vectorA.y) * (vectorC.x - vectorA.x);
}

function add(vectorA, vectorB, output) {
    if (!output) output = {};
    output.x = vectorA.x + vectorB.x;
    output.y = vectorA.y + vectorB.y;
    return output;
}

function sub(vectorA, vectorB, output) {
    if (!output) output = {};
    output.x = vectorA.x - vectorB.x;
    output.y = vectorA.y - vectorB.y;
    return output;
}

function mult(vector, scalar) {
    return { x: vector.x * scalar, y: vector.y * scalar };
}

function div(vector, scalar) {
    return { x: vector.x / scalar, y: vector.y / scalar };
}

// At a right angle to vector (the other way round when negate is true)
function perp(vector, negate) {
    negate = negate === true ? -1 : 1;
    return { x: negate * -vector.y, y: negate * vector.x };
}

function neg(vector) {
    return { x: -vector.x, y: -vector.y };
}

// The direction from a to b, in radians
function angle(vectorA, vectorB) {
    return Math.atan2(vectorB.y - vectorA.y, vectorB.x - vectorA.x);
}

export const Vector = {
    create, clone, magnitude, magnitudeSquared, rotate, rotateAbout, normalise, dot, cross, cross3, add, sub,
    mult, div, perp, neg, angle,
    _temp: [create(), create(), create(), create(), create(), create()]
};

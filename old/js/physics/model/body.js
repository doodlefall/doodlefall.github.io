// The game's bodies: what Matter.js 0.19's Body (MIT) made and changed, with the same fields, defaults
// and sums, step for step, so a body made or changed here is the one Matter made, to the last bit and with
// its fields in the same order (Rewind and saving copy them). Box2D moves the bodies (js/physics/box2d/):
// nothing here steps or solves anything.
//
// A body is one part or several: body.parts[0] is the body itself, and a compound body's other parts are
// bodies too (with parent set to it). Its corners (vertices) are in the world, and move with it.
// Mass, inertia and density follow Matter's units: mass = density * area (px²), and inertia is 4 times the
// true spin inertia of the shape (Body._inertiaScale), as Matter kept it.
import { Axes } from './axes.js';
import { Bounds } from './bounds.js';
import { choose, extend, sign } from './common.js';
import { nextId } from './ids.js';
import { Vector } from './vector.js';
import { Vertices } from './vertices.js';

const BASE_DELTA = 1000 / 60;

// Makes a body out of options: the defaults below, then every field of options (plain objects in it copied,
// anything else shared), and the sums that follow from its outline. Uses up one id.
function create(options) {
    const defaults = {
        id: nextId(),
        type: 'body',
        label: 'Body',
        parts: [],
        plugin: {},
        angle: 0,
        // A 40 px square, unless options bring an outline (it is made only when it is kept)
        vertices: options && options.vertices !== undefined ? null : Vertices.fromPath('L 0 0 L 40 0 L 40 40 L 0 40'),
        position: { x: 0, y: 0 },
        force: { x: 0, y: 0 },
        torque: 0,
        positionImpulse: { x: 0, y: 0 },
        constraintImpulse: { x: 0, y: 0, angle: 0 },
        totalContacts: 0,
        speed: 0,
        angularSpeed: 0,
        velocity: { x: 0, y: 0 },
        angularVelocity: 0,
        isSensor: false,
        isStatic: false,
        isSleeping: false,
        motion: 0,
        sleepThreshold: 60,
        density: 0.001,
        restitution: 0,
        friction: 0.1,
        frictionStatic: 0.5,
        frictionAir: 0.01,
        collisionFilter: {
            category: 0x0001,
            mask: 0xFFFFFFFF,
            group: 0
        },
        slop: 0.05,
        timeScale: 1,
        render: {
            visible: true,
            opacity: 1,
            strokeStyle: null,
            fillStyle: null,
            lineWidth: null,
            sprite: {
                xScale: 1,
                yScale: 1,
                xOffset: 0,
                yOffset: 0
            }
        },
        events: null,
        bounds: null,
        chamfer: null,
        circleRadius: 0,
        positionPrev: null,
        anglePrev: 0,
        parent: null,
        axes: null,
        area: 0,
        mass: 0,
        inertia: 0,
        deltaTime: 1000 / 60,
        _original: null
    };
    const body = extend(defaults, options);
    initProperties(body, options);
    return body;
}

// The sums that follow from what create was given, in Matter's order
function initProperties(body, options) {
    options = options || {};

    Body.set(body, {
        bounds: body.bounds || Bounds.create(body.vertices),
        positionPrev: body.positionPrev || Vector.clone(body.position),
        anglePrev: body.anglePrev || body.angle,
        vertices: body.vertices,
        parts: body.parts || [body],
        isStatic: body.isStatic,
        isSleeping: body.isSleeping,
        parent: body.parent || body
    });

    Vertices.rotate(body.vertices, body.angle, body.position);
    Axes.rotate(body.axes, body.angle);
    Bounds.update(body.bounds, body.vertices, body.velocity);

    // What options gave outright wins over the sums
    Body.set(body, {
        axes: options.axes || body.axes,
        area: options.area || body.area,
        mass: options.mass || body.mass,
        inertia: options.inertia || body.inertia
    });

    // Colours for drawing it Matter's way (the game draws bodies its own way: see common.js)
    const defaultFillStyle = body.isStatic ? '#14151f' : choose(['#f19648', '#f5d259', '#f55a3c', '#063e7b', '#ececd1']);
    const defaultStrokeStyle = body.isStatic ? '#555' : '#ccc';
    const defaultLineWidth = body.isStatic && body.render.fillStyle === null ? 1 : 0;
    body.render.fillStyle = body.render.fillStyle || defaultFillStyle;
    body.render.strokeStyle = body.render.strokeStyle || defaultStrokeStyle;
    body.render.lineWidth = body.render.lineWidth || defaultLineWidth;
    body.render.sprite.xOffset += -(body.bounds.min.x - body.position.x) / (body.bounds.max.x - body.bounds.min.x);
    body.render.sprite.yOffset += -(body.bounds.min.y - body.position.y) / (body.bounds.max.y - body.bounds.min.y);
}

// A new collision group: a negative one (bodies in it never touch each other) or a positive one (they
// always do)
function nextGroup(isNonColliding) {
    if (isNonColliding) return Body._nextNonCollidingGroupId--;
    return Body._nextCollidingGroupId++;
}

// A new collision category (a bit of its own)
function nextCategory() {
    Body._nextCategory = Body._nextCategory << 1;
    return Body._nextCategory;
}

// Sets fields of body: set(body, { field: value, ... }) or set(body, 'field', value). The fields below go
// through their own setter, so what follows from them changes too; any other is written as it is.
function set(body, settings, value) {
    if (typeof settings === 'string') {
        const property = settings;
        settings = {};
        settings[property] = value;
    }
    for (const property in settings) {
        if (!Object.prototype.hasOwnProperty.call(settings, property)) continue;
        value = settings[property];
        switch (property) {
            case 'isStatic': Body.setStatic(body, value); break;
            case 'isSleeping': setSleeping(body, value); break;
            case 'mass': Body.setMass(body, value); break;
            case 'density': Body.setDensity(body, value); break;
            case 'inertia': Body.setInertia(body, value); break;
            case 'vertices': Body.setVertices(body, value); break;
            case 'position': Body.setPosition(body, value); break;
            case 'angle': Body.setAngle(body, value); break;
            case 'velocity': Body.setVelocity(body, value); break;
            case 'angularVelocity': Body.setAngularVelocity(body, value); break;
            case 'speed': Body.setSpeed(body, value); break;
            case 'angularSpeed': Body.setAngularSpeed(body, value); break;
            case 'parts': Body.setParts(body, value); break;
            case 'centre': Body.setCentre(body, value); break;
            default: body[property] = value;
        }
    }
}

// Asleep or awake, as Matter's Sleeping.set left a body (the game's bodies never sleep: Box2D keeps its own)
function setSleeping(body, isSleeping) {
    const wasSleeping = body.isSleeping;
    if (isSleeping) {
        body.isSleeping = true;
        body.sleepCounter = body.sleepThreshold;
        body.positionImpulse.x = 0;
        body.positionImpulse.y = 0;
        body.positionPrev.x = body.position.x;
        body.positionPrev.y = body.position.y;
        body.anglePrev = body.angle;
        body.speed = 0;
        body.angularSpeed = 0;
        body.motion = 0;
        if (!wasSleeping) trigger(body, 'sleepStart');
    } else {
        body.isSleeping = false;
        body.sleepCounter = 0;
        if (wasSleeping) trigger(body, 'sleepEnd');
    }
}

// Calls what body.events lists under name (Matter's Events.trigger; the game lists nothing there)
function trigger(object, name) {
    const events = object.events;
    if (!events || Object.keys(events).length === 0) return;
    const callbacks = events[name];
    if (!callbacks) return;
    for (let i = 0; i < callbacks.length; i++) callbacks[i].apply(object, [{ name, source: object }]);
}

// Fixed in place (isStatic true: infinite mass, no bounce, full friction) or loose again, with the values
// it had before (kept in part._original meanwhile), for every part
function setStatic(body, isStatic) {
    for (let i = 0; i < body.parts.length; i++) {
        const part = body.parts[i];
        part.isStatic = isStatic;
        if (isStatic) {
            part._original = {
                restitution: part.restitution,
                friction: part.friction,
                mass: part.mass,
                inertia: part.inertia,
                density: part.density,
                inverseMass: part.inverseMass,
                inverseInertia: part.inverseInertia
            };
            part.restitution = 0;
            part.friction = 1;
            part.mass = part.inertia = part.density = Infinity;
            part.inverseMass = part.inverseInertia = 0;
            part.positionPrev.x = part.position.x;
            part.positionPrev.y = part.position.y;
            part.anglePrev = part.angle;
            part.angularVelocity = 0;
            part.speed = 0;
            part.angularSpeed = 0;
            part.motion = 0;
        } else if (part._original) {
            part.restitution = part._original.restitution;
            part.friction = part._original.friction;
            part.mass = part._original.mass;
            part.inertia = part._original.inertia;
            part.density = part._original.density;
            part.inverseMass = part._original.inverseMass;
            part.inverseInertia = part._original.inverseInertia;
            part._original = null;
        }
    }
}

// A new mass; inertia keeps its ratio to the mass, and density follows (mass / area)
function setMass(body, mass) {
    const moment = body.inertia / (body.mass / 6);
    body.inertia = moment * (mass / 6);
    body.inverseInertia = 1 / body.inertia;
    body.mass = mass;
    body.inverseMass = 1 / body.mass;
    body.density = body.mass / body.area;
}

// A new density; the mass (and with it the inertia) follows
function setDensity(body, density) {
    Body.setMass(body, density * body.area);
    body.density = density;
}

function setInertia(body, inertia) {
    body.inertia = inertia;
    body.inverseInertia = 1 / body.inertia;
}

// A new outline, given in the world round the body's position: its corners become the body's own (or are
// copied, if they belong to another body), and the axes, area, mass and inertia follow. The outline's
// centre is the body's position from then on.
function setVertices(body, vertices) {
    if (vertices[0].body === body) {
        body.vertices = vertices;
    } else {
        body.vertices = Vertices.create(vertices, body);
    }
    body.axes = Axes.fromVertices(body.vertices);
    body.area = Vertices.area(body.vertices);
    Body.setMass(body, body.density * body.area);

    // Round its centre, for the inertia
    const centre = Vertices.centre(body.vertices);
    Vertices.translate(body.vertices, centre, -1);
    Body.setInertia(body, Body._inertiaScale * Vertices.inertia(body.vertices, body.mass));

    Vertices.translate(body.vertices, body.position);
    Bounds.update(body.bounds, body.vertices, body.velocity);
}

// Makes body out of parts (bodies): body becomes parts[0] and the parent of each. With autoHull (the
// default) its own outline becomes the convex hull round them all. Its mass, area and inertia are their
// sums, and its position their centre of mass.
function setParts(body, parts, autoHull) {
    parts = parts.slice(0);
    body.parts.length = 0;
    body.parts.push(body);
    body.parent = body;

    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part !== body) {
            part.parent = body;
            body.parts.push(part);
        }
    }
    if (body.parts.length === 1) return;

    autoHull = typeof autoHull !== 'undefined' ? autoHull : true;
    if (autoHull) {
        let vertices = [];
        for (let i = 0; i < parts.length; i++) vertices = vertices.concat(parts[i].vertices);
        Vertices.clockwiseSort(vertices);
        const hull = Vertices.hull(vertices);
        const hullCentre = Vertices.centre(hull);
        Body.setVertices(body, hull);
        Vertices.translate(body.vertices, hullCentre);
    }

    const total = Body._totalProperties(body);
    body.area = total.area;
    body.parent = body;
    body.position.x = total.centre.x;
    body.position.y = total.centre.y;
    body.positionPrev.x = total.centre.x;
    body.positionPrev.y = total.centre.y;

    Body.setMass(body, total.mass);
    Body.setInertia(body, total.inertia);
    Body.setPosition(body, total.centre);
}

// Moves the body's position (its centre of rotation) to centre, or by centre with relative, leaving its
// outline where it is
function setCentre(body, centre, relative) {
    if (!relative) {
        body.positionPrev.x = centre.x - (body.position.x - body.positionPrev.x);
        body.positionPrev.y = centre.y - (body.position.y - body.positionPrev.y);
        body.position.x = centre.x;
        body.position.y = centre.y;
    } else {
        body.positionPrev.x += centre.x;
        body.positionPrev.y += centre.y;
        body.position.x += centre.x;
        body.position.y += centre.y;
    }
}

// Moves the body (every part) to position. With updateVelocity the move becomes its velocity; without,
// its velocity stays as it was.
function setPosition(body, position, updateVelocity) {
    const delta = Vector.sub(position, body.position);
    if (updateVelocity) {
        body.positionPrev.x = body.position.x;
        body.positionPrev.y = body.position.y;
        body.velocity.x = delta.x;
        body.velocity.y = delta.y;
        body.speed = Vector.magnitude(delta);
    } else {
        body.positionPrev.x += delta.x;
        body.positionPrev.y += delta.y;
    }
    for (let i = 0; i < body.parts.length; i++) {
        const part = body.parts[i];
        part.position.x += delta.x;
        part.position.y += delta.y;
        Vertices.translate(part.vertices, delta);
        Bounds.update(part.bounds, part.vertices, body.velocity);
    }
}

// Turns the body (every part) to angle, about its position. With updateVelocity the turn becomes its spin.
function setAngle(body, angle, updateVelocity) {
    const delta = angle - body.angle;
    if (updateVelocity) {
        body.anglePrev = body.angle;
        body.angularVelocity = delta;
        body.angularSpeed = Math.abs(delta);
    } else {
        body.anglePrev += delta;
    }
    for (let i = 0; i < body.parts.length; i++) {
        const part = body.parts[i];
        part.angle += delta;
        Vertices.rotate(part.vertices, delta, body.position);
        Axes.rotate(part.axes, delta);
        Bounds.update(part.bounds, part.vertices, body.velocity);
        if (i > 0) Vector.rotateAbout(part.position, delta, body.position, part.position);
    }
}

// velocity: px per step of 1000/60 ms
function setVelocity(body, velocity) {
    const timeScale = body.deltaTime / Body._baseDelta;
    body.positionPrev.x = body.position.x - velocity.x * timeScale;
    body.positionPrev.y = body.position.y - velocity.y * timeScale;
    body.velocity.x = (body.position.x - body.positionPrev.x) / timeScale;
    body.velocity.y = (body.position.y - body.positionPrev.y) / timeScale;
    body.speed = Vector.magnitude(body.velocity);
}

function getVelocity(body) {
    const timeScale = Body._baseDelta / body.deltaTime;
    return {
        x: (body.position.x - body.positionPrev.x) * timeScale,
        y: (body.position.y - body.positionPrev.y) * timeScale
    };
}

function getSpeed(body) {
    return Vector.magnitude(Body.getVelocity(body));
}

// The same direction, at speed
function setSpeed(body, speed) {
    Body.setVelocity(body, Vector.mult(Vector.normalise(Body.getVelocity(body)), speed));
}

// velocity: radians per step of 1000/60 ms
function setAngularVelocity(body, velocity) {
    const timeScale = body.deltaTime / Body._baseDelta;
    body.anglePrev = body.angle - velocity * timeScale;
    body.angularVelocity = (body.angle - body.anglePrev) / timeScale;
    body.angularSpeed = Math.abs(body.angularVelocity);
}

function getAngularVelocity(body) {
    return (body.angle - body.anglePrev) * Body._baseDelta / body.deltaTime;
}

function getAngularSpeed(body) {
    return Math.abs(Body.getAngularVelocity(body));
}

// The same way round, at speed
function setAngularSpeed(body, speed) {
    Body.setAngularVelocity(body, sign(Body.getAngularVelocity(body)) * speed);
}

function translate(body, translation, updateVelocity) {
    Body.setPosition(body, Vector.add(body.position, translation), updateVelocity);
}

// Turns the body by rotation, about its position or about point
function rotate(body, rotation, point, updateVelocity) {
    if (!point) {
        Body.setAngle(body, body.angle + rotation, updateVelocity);
    } else {
        const cos = Math.cos(rotation);
        const sin = Math.sin(rotation);
        const dx = body.position.x - point.x;
        const dy = body.position.y - point.y;
        Body.setPosition(body, {
            x: point.x + (dx * cos - dy * sin),
            y: point.y + (dx * sin + dy * cos)
        }, updateVelocity);
        Body.setAngle(body, body.angle + rotation, updateVelocity);
    }
}

// Stretches every part by scaleX and scaleY away from point (the body's position when left out); area,
// mass and inertia follow (a fixed compound body keeps its mass), and so does a circle's radius when it
// stays round
function scale(body, scaleX, scaleY, point) {
    let totalArea = 0;
    let totalInertia = 0;
    point = point || body.position;

    for (let i = 0; i < body.parts.length; i++) {
        const part = body.parts[i];
        Vertices.scale(part.vertices, scaleX, scaleY, point);
        part.axes = Axes.fromVertices(part.vertices);
        part.area = Vertices.area(part.vertices);
        Body.setMass(part, body.density * part.area);

        // Round its position, for the inertia
        Vertices.translate(part.vertices, { x: -part.position.x, y: -part.position.y });
        Body.setInertia(part, Body._inertiaScale * Vertices.inertia(part.vertices, part.mass));
        Vertices.translate(part.vertices, { x: part.position.x, y: part.position.y });

        if (i > 0) {
            totalArea += part.area;
            totalInertia += part.inertia;
        }
        part.position.x = point.x + (part.position.x - point.x) * scaleX;
        part.position.y = point.y + (part.position.y - point.y) * scaleY;
        Bounds.update(part.bounds, part.vertices, body.velocity);
    }

    if (body.parts.length > 1) {
        body.area = totalArea;
        if (!body.isStatic) {
            Body.setMass(body, body.density * totalArea);
            Body.setInertia(body, totalInertia);
        }
    }

    if (body.circleRadius) {
        if (scaleX === scaleY) {
            body.circleRadius *= scaleX;
        } else {
            body.circleRadius = null; // no longer a circle
        }
    }
}

// The sums over a body's parts (the body itself when it has no others): mass (a fixed part counts 1),
// area, inertia, and the centre of mass
function totalProperties(body) {
    const properties = { mass: 0, area: 0, inertia: 0, centre: { x: 0, y: 0 } };
    for (let i = body.parts.length === 1 ? 0 : 1; i < body.parts.length; i++) {
        const part = body.parts[i];
        const mass = part.mass !== Infinity ? part.mass : 1;
        properties.mass += mass;
        properties.area += part.area;
        properties.inertia += part.inertia;
        properties.centre = Vector.add(properties.centre, Vector.mult(part.position, mass));
    }
    properties.centre = Vector.div(properties.centre, properties.mass);
    return properties;
}

// The functions call each other through this object, as Matter's did (setParts calls Body.setPosition,
// and so on), so a function replaced here is the one the others call too. The Box2D side's wrappers
// (box2d/compat.js) sit on an object made from this one instead: only the game's own calls go through them.
export const Body = {
    _timeCorrection: true,
    _inertiaScale: 4,
    _nextCollidingGroupId: 1,
    _nextNonCollidingGroupId: -1,
    _nextCategory: 0x0001,
    _baseDelta: BASE_DELTA,
    create, nextGroup, nextCategory, set, setStatic, setMass, setDensity, setInertia, setVertices, setParts,
    setCentre, setPosition, setAngle, setVelocity, getVelocity, getSpeed, setSpeed, setAngularVelocity,
    getAngularVelocity, getAngularSpeed, setAngularSpeed, translate, rotate, scale,
    _totalProperties: totalProperties
};

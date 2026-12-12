// A Box2D body for each of the game's bodies in the world. The game's body (a Matter.js object) keeps its
// shape and every field the game reads; body._b2 holds its Box2D body while it is in the world:
// - id: the b2BodyId; shapes: its b2ShapeIds
// - c, s: cosine and sine of its angle at the last step (step.js turns its corners by the change)
// - vx0, vy0: its velocity before the last step, for impacts
// - the friction, static friction, restitution, air friction, filter, sensor and static flag passed on to
//   Box2D, so a change the game makes to the body's fields can be noticed and passed on (passOnChanges)
// - joints: the game's joints on it, which Box2D destroys with it
import { box2d as B } from './load.js';
import { PER_SECOND, b2, dampingOf } from './world.js';

const MAX_CORNERS = 8; // a Box2D polygon has at most 8 corners

let tmpVec = null;
let tmpRot = null;

// A list of the game's bodies or joints, each holding its index in the list in _b2.slot
export function listAdd(list, thing) {
    thing._b2.slot = list.length;
    list.push(thing);
}

export function listRemove(list, thing) {
    const slot = thing._b2.slot;
    const last = list.pop();
    if (last !== thing) {
        list[slot] = last;
        last._b2.slot = slot;
    }
}

function densityOf(body) {
    if (Number.isFinite(body.density) && body.density > 0) return body.density;
    const original = body._original && body._original.density;
    return Number.isFinite(original) && original > 0 ? original : 0.001;
}

// Grains and drops that hold a slope (sand, lava): Matter's static friction kept its piles standing, and
// its many-sided circles rolled less than Box2D's true ones. Box2D has one friction, so they resist rolling
// instead, by their static friction. Measured on a poured pile of sand (dev/compare.js): with none it
// spreads to 59 px high and 470 wide, with this it stands 78 high and 330 wide (Matter: 77 and 280).
const ROLLING_PER_STATIC_FRICTION = 0.045;

function rollingOf(body) {
    const meta = body.customMeta;
    return meta && meta.isFluid && body.frictionStatic > 0 ? body.frictionStatic * ROLLING_PER_STATIC_FRICTION : 0;
}

// A static friction over 1 (tyres, rubber), in thousandths, for the friction mix (world.js); 0 for the rest
function gripOf(body) {
    return body.frictionStatic > 1 ? BigInt(Math.round(body.frictionStatic * 1000)) : 0n;
}

// The shape definition, set up for body's shapes
function prepareShapeDef(body) {
    const sd = b2.shapeDef;
    sd.density = densityOf(body);
    const m = sd.material; // a reference into sd (see world.js), not a copy
    m.friction = body.friction;
    m.restitution = body.restitution;
    m.rollingResistance = rollingOf(body);
    m.userMaterialId = gripOf(body);
    setFilter(sd.filter, body);
    sd.isSensor = !!body.isSensor;
    sd.enableSensorEvents = true;
    sd.enableContactEvents = true;
    sd.updateBodyMass = false; // once, after the last shape
    return sd;
}

// A jelly's beads share a collision group under Matter, whose joints don't keep joined bodies apart: its
// springs overlap the beads they join. Box2D's joints do (joints.js), so here the beads leave the group and
// bump into the beads of their own jelly that no spring joins, as into anything else.
function setFilter(f, body) {
    const filter = body.collisionFilter;
    f.groupIndex = body.customMeta && body.customMeta.isJellyNode ? 0 : filter.group | 0;
    f.categoryBits = filter.category >>> 0;
    f.maskBits = filter.mask >>> 0;
}

function remember(rec, shapeId, body, part) {
    rec.shapes.push(shapeId);
    b2.shapeOwner[shapeId.index1] = body;
    b2.shapePart[shapeId.index1] = part;
}

// A convex outline (body-local points) as one Box2D polygon, or none when Box2D finds it too thin
function addPolygon(rec, sd, pts, body, part) {
    const hull = B.b2ComputeHull(pts);
    if (hull.count >= 3) {
        const poly = B.b2MakePolygon(hull, 0);
        remember(rec, B.b2CreatePolygonShape(rec.id, sd, poly), body, part);
        poly.delete();
    }
    hull.delete();
}

// Adds a Box2D shape for each part of body: a true circle for Matter's circles, otherwise its outline,
// split into fans of at most 8 corners where it has more (Matter's parts have no dents)
function addShapes(body, rec) {
    const sd = prepareShapeDef(body);
    const px = body.position.x, py = body.position.y;
    const ca = Math.cos(body.angle), sa = Math.sin(body.angle);
    const localX = (x, y) => (x - px) * ca + (y - py) * sa;
    const localY = (x, y) => -(x - px) * sa + (y - py) * ca;
    const parts = body.parts;
    for (let i = parts.length > 1 ? 1 : 0; i < parts.length; i++) {
        const part = parts[i];
        if (part.circleRadius > 0) {
            const c = new B.b2Circle();
            const centre = new B.b2Vec2(localX(part.position.x, part.position.y), localY(part.position.x, part.position.y));
            c.center = centre;
            c.radius = part.circleRadius;
            remember(rec, B.b2CreateCircleShape(rec.id, sd, c), body, part);
            centre.delete();
            c.delete();
            continue;
        }
        const vs = part.vertices;
        const pts = vs.map(v => ({ x: localX(v.x, v.y), y: localY(v.x, v.y) }));
        if (pts.length <= MAX_CORNERS) {
            addPolygon(rec, sd, pts, body, part);
            continue;
        }
        for (let k = 1; k < pts.length - 1; k += MAX_CORNERS - 2) {
            addPolygon(rec, sd, [pts[0], ...pts.slice(k, k + MAX_CORNERS - 1)], body, part);
        }
    }
    sd.isSensor = false;
}

// Gives body a Box2D body, where it stands and moving as it moves now
export function realizeBody(body) {
    if (body._b2) return;
    if (!tmpVec) {
        tmpVec = new B.b2Vec2(0, 0);
        tmpRot = new B.b2Rot();
    }
    const isStatic = !!body.isStatic;
    const bd = b2.bodyDef;
    bd.type = isStatic ? B.b2BodyType.b2_staticBody : B.b2BodyType.b2_dynamicBody;
    tmpVec.x = body.position.x;
    tmpVec.y = body.position.y;
    bd.position = tmpVec;
    const ca = Math.cos(body.angle), sa = Math.sin(body.angle);
    tmpRot.c = ca;
    tmpRot.s = sa;
    bd.rotation = tmpRot;
    tmpVec.x = isStatic ? 0 : body.velocity.x * PER_SECOND;
    tmpVec.y = isStatic ? 0 : body.velocity.y * PER_SECOND;
    bd.linearVelocity = tmpVec;
    bd.angularVelocity = isStatic ? 0 : body.angularVelocity * PER_SECOND;
    const damping = isStatic ? 0 : dampingOf(body.frictionAir);
    bd.linearDamping = damping;
    bd.angularDamping = damping;
    bd.gravityScale = 1;
    bd.enableSleep = false;
    bd.isAwake = true;
    bd.fixedRotation = !isStatic && body.inertia === Infinity;
    const id = B.b2CreateBody(b2.world, bd);
    const filter = body.collisionFilter;
    const rec = {
        id, slot: -1, shapes: [], joints: [],
        c: ca, s: sa, vx0: 0, vy0: 0, scaled: false,
        friction: body.friction, frictionStatic: body.frictionStatic, restitution: body.restitution, frictionAir: body.frictionAir,
        group: filter.group, category: filter.category, mask: filter.mask,
        sensor: !!body.isSensor, isStatic
    };
    body._b2 = rec;
    addShapes(body, rec);
    if (!isStatic) B.b2Body_UpdateMassFromShapes(id);
    listAdd(b2.bodies, body);
}

// Takes body's Box2D body away (its joints with it: they wait for it to come back)
export function destroyBody(body) {
    const rec = body._b2;
    if (!rec) return;
    for (const shape of rec.shapes) {
        b2.shapeOwner[shape.index1] = undefined;
        b2.shapePart[shape.index1] = undefined;
    }
    for (const c of rec.joints) forgetJoint(c);
    B.b2DestroyBody(rec.id);
    listRemove(b2.bodies, body);
    body._b2 = null;
}

// A joint Box2D destroyed with one of its bodies: it is made again once both are in the world
function forgetJoint(c) {
    if (!c._b2) return;
    for (const other of [c.bodyA, c.bodyB]) {
        const list = other && other._b2 && other._b2.joints;
        if (!list) continue;
        const at = list.indexOf(c);
        if (at >= 0) list.splice(at, 1);
    }
    listRemove(b2.joints, c);
    c._b2 = null;
    b2.jointsWaiting = true;
}

// Builds body's Box2D body again, for a change to its shape
export function rebuildBody(body) {
    if (!body._b2) return;
    destroyBody(body);
    realizeBody(body);
    b2.jointsWaiting = true;
}

// Passes on what the game changed in body's fields since the last step. Returns true when body has to be
// built again (it became or stopped being a sensor), which the caller does after its loop over the bodies.
export function passOnChanges(body) {
    const rec = body._b2;
    if (body.friction !== rec.friction) {
        rec.friction = body.friction;
        for (const s of rec.shapes) B.b2Shape_SetFriction(s, body.friction);
    }
    if (body.frictionStatic !== rec.frictionStatic) {
        rec.frictionStatic = body.frictionStatic;
        const grip = gripOf(body);
        for (const s of rec.shapes) B.b2Shape_SetUserMaterial(s, grip);
    }
    if (body.restitution !== rec.restitution) {
        rec.restitution = body.restitution;
        for (const s of rec.shapes) B.b2Shape_SetRestitution(s, body.restitution);
    }
    if (body.frictionAir !== rec.frictionAir) {
        rec.frictionAir = body.frictionAir;
        const damping = rec.isStatic ? 0 : dampingOf(body.frictionAir);
        B.b2Body_SetLinearDamping(rec.id, damping);
        B.b2Body_SetAngularDamping(rec.id, damping);
    }
    const filter = body.collisionFilter;
    if (filter.group !== rec.group || filter.category !== rec.category || filter.mask !== rec.mask) {
        rec.group = filter.group;
        rec.category = filter.category;
        rec.mask = filter.mask;
        setFilter(b2.filter, body);
        for (const s of rec.shapes) B.b2Shape_SetFilter(s, b2.filter);
    }
    if (!!body.isStatic !== rec.isStatic) passOnType(body);
    return !!body.isSensor !== rec.sensor;
}

// ---- What the game's Body functions change ---------------------------------------------------------
// Each runs after Matter's own function has changed the game's body.

export function passOnTransform(body) {
    const rec = body._b2;
    if (!rec) return;
    rec.c = Math.cos(body.angle);
    rec.s = Math.sin(body.angle);
    B.b2Body_SetTransformXY(rec.id, body.position.x, body.position.y, rec.c, rec.s);
}

export function passOnVelocity(body) {
    const rec = body._b2;
    if (!rec || rec.isStatic) return;
    B.b2Body_SetLinearVelocityXY(rec.id, body.velocity.x * PER_SECOND, body.velocity.y * PER_SECOND);
}

export function passOnSpin(body) {
    const rec = body._b2;
    if (!rec || rec.isStatic) return;
    B.b2Body_SetAngularVelocity(rec.id, body.angularVelocity * PER_SECOND);
}

// Fixed in place or loose (Matter's Body.setStatic)
export function passOnType(body) {
    const rec = body._b2;
    if (!rec) return;
    rec.isStatic = !!body.isStatic;
    B.b2Body_SetType(rec.id, rec.isStatic ? B.b2BodyType.b2_staticBody : B.b2BodyType.b2_dynamicBody);
    if (rec.isStatic) return;
    passOnMass(body);
    const damping = dampingOf(body.frictionAir);
    B.b2Body_SetLinearDamping(rec.id, damping);
    B.b2Body_SetAngularDamping(rec.id, damping);
    rec.frictionAir = body.frictionAir;
    passOnVelocity(body);
    passOnSpin(body);
}

// A new density or mass: Box2D works mass and spin inertia out from the shapes again
export function passOnMass(body) {
    const rec = body._b2;
    if (!rec || rec.isStatic) return;
    const density = densityOf(body);
    for (const s of rec.shapes) B.b2Shape_SetDensity(s, density, false);
    B.b2Body_UpdateMassFromShapes(rec.id);
}

// Matter's Body.setInertia. Box2D keeps the true spin inertia of the shape (Matter's is 4 times that), so
// only Infinity, a body that never turns, is passed on.
export function passOnInertia(body) {
    const rec = body._b2;
    if (!rec || rec.isStatic) return;
    B.b2Body_SetFixedRotation(rec.id, body.inertia === Infinity);
}

export function wake(body) {
    const rec = body._b2;
    if (rec && !rec.isStatic) B.b2Body_SetAwake(rec.id, true);
}

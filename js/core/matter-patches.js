// Speed-ups patched into Matter.js 0.19's internals. None of them changes what the simulation does: with
// or without them every body ends up in the same place, to the last bit (js/dev/simcheck.js checks that).
// Most of a step's time goes into Matter once there are hundreds of droplets, and so did all of the memory a
// step used up, which the browser then had to stop and clear out every few seconds.
import { usingBox2D } from '../physics/box2d/load.js';

// ---- Finding a pair from its two bodies ----------------------------------------------------------
// Matter keeps the touching pairs in a table under a text key ('A12B34') and builds that key again for every
// overlapping pair, every step. Each body keeps the pairs it has with bodies of a higher id instead (in
// body.pairBook), so the key is only built when a pair is new.
function pairOf(bodyA, bodyB) {
    if (bodyA.id < bodyB.id) {
        const book = bodyA.pairBook;
        return book ? book.get(bodyB.id) : undefined;
    }
    const book = bodyB.pairBook;
    return book ? book.get(bodyA.id) : undefined;
}

function bookPair(pair) {
    const low = pair.bodyA.id < pair.bodyB.id ? pair.bodyA : pair.bodyB;
    const high = low === pair.bodyA ? pair.bodyB : pair.bodyA;
    (low.pairBook || (low.pairBook = new Map())).set(high.id, pair);
}

function unbookPair(pair) {
    const low = pair.bodyA.id < pair.bodyB.id ? pair.bodyA : pair.bodyB;
    const high = low === pair.bodyA ? pair.bodyB : pair.bodyA;
    if (low.pairBook) low.pairBook.delete(high.id);
}

function setLength(list, length) {
    if (list.length !== length) list.length = length;
}

function installPairBook() {
    const { Body, Pair, Pairs } = Matter;

    // Every body has the field from the start, so they all keep the same layout in memory
    const createBody = Body.create;
    Body.create = function (options) {
        const body = createBody(options);
        body.pairBook = null;
        return body;
    };

    // Matter's own polygon test still asks for the key: a pair that exists hands back the one it has
    const makeId = Pair.id;
    Pair.id = function (bodyA, bodyB) {
        const pair = pairOf(bodyA, bodyB);
        return pair ? pair.id : makeId(bodyA, bodyB);
    };

    const clearPairs = Pairs.clear;
    Pairs.clear = function (pairs) {
        for (let i = 0; i < pairs.list.length; i++) unbookPair(pairs.list[i]);
        return clearPairs(pairs);
    };
}

// ---- Corner points -------------------------------------------------------------------------------
// A shape is a list of corner points, and they all move every step (a droplet has 10). Matter makes each
// one as an object literal of five fields, and Chrome keeps the x and y of such an object in a way that
// makes a new 12-byte number object on every write and takes about ten times as long as a plain write. In a
// pool that was tens of thousands of them a step, most of the memory the browser had to clear out. Made by a
// constructor the same object doesn't have that; it is still a plain object ({}.constructor, same fields in
// the same order), so nothing else can tell.
function installCorners() {
    function Corner(x, y, index, body) {
        this.x = x;
        this.y = y;
        this.index = index;
        this.body = body;
        this.isInternal = false;
    }
    Corner.prototype = Object.prototype;

    Matter.Vertices.create = function (points, body) {
        const vertices = [];
        for (let i = 0; i < points.length; i++) {
            const point = points[i];
            vertices.push(new Corner(point.x, point.y, i, body));
        }
        return vertices;
    };
}

// ---- Two circles ---------------------------------------------------------------------------------
// Matter tests every pair as polygons (a droplet is a 10-sided polygon), which is the most expensive part
// of a step once there are thousands of droplets. Two plain circles only need a distance check; the
// result is filled in exactly like Matter's own (normal from bodyB toward bodyA, polygon corners as
// contact points), so the solver can't tell the difference.
function circlesCollide(bodyA, bodyB, pairs) {
    const Collision = Matter.Collision;
    const Vertices = Matter.Vertices;
    const dx = bodyB.position.x - bodyA.position.x;
    const dy = bodyB.position.y - bodyA.position.y;
    const rSum = bodyA.circleRadius + bodyB.circleRadius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= rSum * rSum) return null;

    const pair = pairs && pairOf(bodyA, bodyB);
    let collision;
    if (pair) {
        collision = pair.collision;
    } else {
        collision = Collision.create(bodyA, bodyB);
        collision.collided = true;
        collision.bodyA = bodyA.id < bodyB.id ? bodyA : bodyB;
        collision.bodyB = bodyA.id < bodyB.id ? bodyB : bodyA;
        collision.parentA = collision.bodyA.parent;
        collision.parentB = collision.bodyB.parent;
    }
    const a = collision.bodyA;
    const b = collision.bodyB;

    const dist = Math.sqrt(distSq);
    const normal = collision.normal;
    if (dist > 1e-6) {
        normal.x = (a.position.x - b.position.x) / dist;
        normal.y = (a.position.y - b.position.y) / dist;
    } else {
        normal.x = 0;
        normal.y = 1;
    }
    collision.tangent.x = -normal.y;
    collision.tangent.y = normal.x;
    collision.depth = rSum - dist;
    collision.penetration.x = normal.x * collision.depth;
    collision.penetration.y = normal.y * collision.depth;

    // Contact points, picked the same way Matter does
    const supports = collision.supports;
    const supportsB = Collision._findSupports(a, b, normal, 1);
    let count = 0;
    if (Vertices.contains(a.vertices, supportsB[0])) supports[count++] = supportsB[0];
    if (Vertices.contains(a.vertices, supportsB[1])) supports[count++] = supportsB[1];
    if (count < 2) {
        const supportsA = Collision._findSupports(b, a, normal, -1);
        if (Vertices.contains(b.vertices, supportsA[0])) supports[count++] = supportsA[0];
        if (count < 2 && Vertices.contains(b.vertices, supportsA[1])) supports[count++] = supportsA[1];
    }
    if (count === 0) supports[count++] = supportsB[0];
    supports.length = count;
    return collision;
}

function installCollisionSweep() {
    const { Collision, Detector } = Matter;
    const polygonsCollide = Collision.collides;

    Collision.collides = function (bodyA, bodyB, pairs) {
        if (!bodyA.circleRadius || !bodyB.circleRadius || bodyA.parent !== bodyA || bodyB.parent !== bodyB) {
            return polygonsCollide(bodyA, bodyB, pairs);
        }
        return circlesCollide(bodyA, bodyB, pairs);
    };

    // Matter's sweep along x, pair for pair in the same order, with two circles sent straight to their own
    // test. The list it returns is the same one every step (Engine.update reads it and lets it go), so that a
    // step with thousands of contacts doesn't grow a new one each time.
    const found = [];
    Detector.collisions = function (detector) {
        const pairs = detector.pairs;
        const bodies = detector.bodies;
        const bodiesLength = bodies.length;
        const canCollide = Detector.canCollide;
        let count = 0;

        bodies.sort(Detector._compareBoundsX);

        for (let i = 0; i < bodiesLength; i++) {
            const bodyA = bodies[i];
            const boundsA = bodyA.bounds;
            const boundXMax = boundsA.max.x;
            const boundYMax = boundsA.max.y;
            const boundYMin = boundsA.min.y;
            const bodyAStatic = bodyA.isStatic || bodyA.isSleeping;
            const partsALength = bodyA.parts.length;
            const partsASingle = partsALength === 1;
            const circleA = partsASingle && bodyA.circleRadius > 0;

            for (let j = i + 1; j < bodiesLength; j++) {
                const bodyB = bodies[j];
                const boundsB = bodyB.bounds;
                if (boundsB.min.x > boundXMax) break;
                if (boundYMax < boundsB.min.y || boundYMin > boundsB.max.y) continue;
                if (bodyAStatic && (bodyB.isStatic || bodyB.isSleeping)) continue;
                if (!canCollide(bodyA.collisionFilter, bodyB.collisionFilter)) continue;

                const partsBLength = bodyB.parts.length;
                if (partsASingle && partsBLength === 1) {
                    const collision = circleA && bodyB.circleRadius > 0
                        ? circlesCollide(bodyA, bodyB, pairs)
                        : polygonsCollide(bodyA, bodyB, pairs);
                    if (collision) found[count++] = collision;
                } else {
                    // Bodies made of several parts: each part against each part (part 0 is the whole body)
                    const partsBStart = partsBLength > 1 ? 1 : 0;
                    for (let k = partsALength > 1 ? 1 : 0; k < partsALength; k++) {
                        const partA = bodyA.parts[k];
                        const boundsPartA = partA.bounds;
                        for (let m = partsBStart; m < partsBLength; m++) {
                            const partB = bodyB.parts[m];
                            const boundsPartB = partB.bounds;
                            if (boundsPartA.min.x > boundsPartB.max.x || boundsPartA.max.x < boundsPartB.min.x
                                || boundsPartA.max.y < boundsPartB.min.y || boundsPartA.min.y > boundsPartB.max.y) {
                                continue;
                            }
                            const collision = Collision.collides(partA, partB, pairs);
                            if (collision) found[count++] = collision;
                        }
                    }
                }
            }
        }
        setLength(found, count);
        return found;
    };
}

// ---- Keeping the list of pairs -------------------------------------------------------------------
// Matter 0.19 drops every finished contact with its own splice(), which is quadratic when water keeps
// making and breaking thousands of contacts, and it empties and refills a list of contact points for every
// pair, every step, which leaves the old list behind as garbage. Same bookkeeping, in one pass, with the
// lists written over in place.
function installPairsUpdate() {
    const { Contact, Pair, Pairs } = Matter;

    Pair.update = function (pair, collision, timestamp) {
        const parentA = collision.parentA;
        const parentB = collision.parentB;
        pair.isActive = true;
        pair.timeUpdated = timestamp;
        pair.collision = collision;
        pair.separation = collision.depth;
        pair.inverseMass = parentA.inverseMass + parentB.inverseMass;
        pair.friction = parentA.friction < parentB.friction ? parentA.friction : parentB.friction;
        pair.frictionStatic = parentA.frictionStatic > parentB.frictionStatic ? parentA.frictionStatic : parentB.frictionStatic;
        pair.restitution = parentA.restitution > parentB.restitution ? parentA.restitution : parentB.restitution;
        pair.slop = parentA.slop > parentB.slop ? parentA.slop : parentB.slop;
        collision.pair = pair;

        // A contact point is kept under its corner's number, so what the solver learned about it last step
        // is still there this step
        const contacts = pair.contacts;
        const activeContacts = pair.activeContacts;
        const supports = collision.supports;
        const cornersOfA = parentA.vertices.length;
        let count = 0;
        for (let i = 0; i < supports.length; i++) {
            const support = supports[i];
            const contactId = support.body === parentA ? support.index : cornersOfA + support.index;
            activeContacts[count++] = contacts[contactId] || (contacts[contactId] = Contact.create(support));
        }
        setLength(activeContacts, count);
    };
    const updatePair = Pair.update;

    Pairs.update = function (pairs, collisions, timestamp) {
        const list = pairs.list;
        const table = pairs.table;
        const collisionStart = pairs.collisionStart;
        const collisionEnd = pairs.collisionEnd;
        const collisionActive = pairs.collisionActive;
        let started = 0;
        let ended = 0;
        let active = 0;

        for (let i = 0; i < list.length; i++) {
            list[i].confirmedActive = false;
        }

        for (let i = 0; i < collisions.length; i++) {
            const collision = collisions[i];
            let pair = collision.pair;
            if (pair) {
                if (pair.isActive) collisionActive[active++] = pair;
                else collisionStart[started++] = pair;
                updatePair(pair, collision, timestamp);
                pair.confirmedActive = true;
            } else {
                pair = Pair.create(collision, timestamp);
                table[pair.id] = pair;
                bookPair(pair);
                collisionStart[started++] = pair;
                list.push(pair);
            }
        }

        // Deactivate pairs that stopped touching; forget them unless a sleeping body keeps them around
        let keep = 0;
        for (let i = 0; i < list.length; i++) {
            const pair = list[i];
            if (!pair.confirmedActive) {
                Pair.setActive(pair, false, timestamp);
                collisionEnd[ended++] = pair;
                if (!pair.collision.bodyA.isSleeping && !pair.collision.bodyB.isSleeping) {
                    delete table[pair.id];
                    unbookPair(pair);
                    continue;
                }
            }
            list[keep++] = pair;
        }
        list.length = keep;
        setLength(collisionStart, started);
        setLength(collisionEnd, ended);
        setLength(collisionActive, active);
    };
}

// ---- Moving a body -------------------------------------------------------------------------------
// Matter's Body.update for a body of one part (nearly all of them), with the same sums in the same order
// but in one pass over its corners: they are moved, turned and measured for the bounding box together, and
// the sine and cosine of the turn are worked out once instead of twice.
function installBodyUpdate() {
    const { Body, Common } = Matter;
    const updateBody = Body.update;

    Body.update = function (body, deltaTime) {
        if (body.parts.length !== 1) return updateBody(body, deltaTime);

        deltaTime = (deltaTime !== undefined ? deltaTime : 1000 / 60) * body.timeScale;
        const deltaTimeSquared = deltaTime * deltaTime;
        const correction = Body._timeCorrection ? deltaTime / (body.deltaTime || deltaTime) : 1;
        const frictionAir = 1 - body.frictionAir * (deltaTime / Common._baseDelta);
        const position = body.position;
        const positionPrev = body.positionPrev;
        const velocity = body.velocity;
        const velocityPrevX = (position.x - positionPrev.x) * correction;
        const velocityPrevY = (position.y - positionPrev.y) * correction;

        velocity.x = velocityPrevX * frictionAir + body.force.x / body.mass * deltaTimeSquared;
        velocity.y = velocityPrevY * frictionAir + body.force.y / body.mass * deltaTimeSquared;
        positionPrev.x = position.x;
        positionPrev.y = position.y;
        position.x += velocity.x;
        position.y += velocity.y;
        body.deltaTime = deltaTime;

        body.angularVelocity = (body.angle - body.anglePrev) * frictionAir * correction
            + body.torque / body.inertia * deltaTimeSquared;
        body.anglePrev = body.angle;
        body.angle += body.angularVelocity;

        const vertices = body.vertices;
        const count = vertices.length;
        const moveX = velocity.x;
        const moveY = velocity.y;
        const turn = body.angularVelocity;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        if (turn !== 0) {
            const cos = Math.cos(turn);
            const sin = Math.sin(turn);
            const centreX = position.x;
            const centreY = position.y;
            for (let i = 0; i < count; i++) {
                const vertex = vertices[i];
                const dx = vertex.x + moveX - centreX;
                const dy = vertex.y + moveY - centreY;
                const x = centreX + (dx * cos - dy * sin);
                const y = centreY + (dx * sin + dy * cos);
                vertex.x = x;
                vertex.y = y;
                if (x > maxX) maxX = x;
                if (x < minX) minX = x;
                if (y > maxY) maxY = y;
                if (y < minY) minY = y;
            }
            const axes = body.axes;
            for (let i = 0; i < axes.length; i++) {
                const axis = axes[i];
                const x = axis.x * cos - axis.y * sin;
                axis.y = axis.x * sin + axis.y * cos;
                axis.x = x;
            }
        } else {
            for (let i = 0; i < count; i++) {
                const vertex = vertices[i];
                const x = vertex.x + moveX;
                const y = vertex.y + moveY;
                vertex.x = x;
                vertex.y = y;
                if (x > maxX) maxX = x;
                if (x < minX) minX = x;
                if (y > maxY) maxY = y;
                if (y < minY) minY = y;
            }
        }

        // The box reaches ahead by this step's movement, as Matter's does
        const bounds = body.bounds;
        if (moveX > 0) maxX += moveX;
        else minX += moveX;
        if (moveY > 0) maxY += moveY;
        else minY += moveY;
        bounds.min.x = minX;
        bounds.max.x = maxX;
        bounds.min.y = minY;
        bounds.max.y = maxY;
    };
}

// ---- The solver ----------------------------------------------------------------------------------
// Matter pushes touching bodies apart and then trades their speeds, each in several passes over every pair,
// and every pass walks the same chain of objects again (the pair, its collision, the two bodies, their
// position and previous position, each contact point) to do a little arithmetic. Here the numbers are
// copied into flat arrays once, all the passes run on those, and the results are copied back. The sums are
// Matter's, operation for operation in the same order, so the bodies end up where Matter would put them;
// what doesn't change from one pass to the next (how far a contact is from each body's middle, and its
// share of the push) is worked out once instead of every pass.
function installSolver() {
    const { Body, Bounds, Common, Composite, Constraint, Detector, Engine, Events, Pairs, Resolver, Sleeping, Vertices } = Matter;

    // A body gets a slot in the arrays the first time a pair mentions it (body.solverSlot, -1 when it has none)
    const createBody = Body.create;
    Body.create = function (options) {
        const body = createBody(options);
        body.solverSlot = -1;
        return body;
    };

    const slotBodies = [];
    let slotCount = 0;
    let movable = new Uint8Array(256); // per slot: neither static nor asleep

    function releaseSlots() {
        for (let slot = 0; slot < slotCount; slot++) {
            slotBodies[slot].solverSlot = -1;
            slotBodies[slot] = null;
        }
        slotCount = 0;
    }

    function grown(array, length) {
        if (array.length >= length) return array;
        const bigger = new array.constructor(Math.max(length, array.length * 2));
        bigger.set(array);
        return bigger;
    }

    // -- Pushing overlapping bodies apart --
    const PUSH = 3; // per slot: the push so far (x, y) and the body's share of each new one
    const GAP = 6; // per pair: normal x, y, overlap x, y, the slop allowed, the gap still to close
    let pushes = new Float64Array(256 * PUSH);
    let gaps = new Float64Array(256 * GAP);
    let gapSlots = new Int32Array(256 * 3); // per pair: slot of A, slot of B, 1 when either is static

    function pushSlot(body, dampen) {
        const slot = slotCount++;
        movable = grown(movable, slot + 1);
        pushes = grown(pushes, (slot + 1) * PUSH);
        body.solverSlot = slot;
        slotBodies[slot] = body;
        movable[slot] = body.isStatic || body.isSleeping ? 0 : 1;
        const o = slot * PUSH;
        pushes[o] = body.positionImpulse.x;
        pushes[o + 1] = body.positionImpulse.y;
        pushes[o + 2] = dampen / body.totalContacts;
        return slot;
    }

    // Resolver.solvePosition, all its passes
    function solvePositions(pairs, delta, damping, iterations) {
        if (iterations <= 0) return;
        if (slotCount > 0) releaseSlots(); // a step that was cut short
        const positionDampen = Resolver._positionDampen * (damping || 1);
        const slopDampen = Common.clamp(delta / Common._baseDelta, 0, 1);
        const pairsLength = pairs.length;
        gaps = grown(gaps, pairsLength * GAP);
        gapSlots = grown(gapSlots, pairsLength * 3);

        let count = 0;
        for (let i = 0; i < pairsLength; i++) {
            const pair = pairs[i];
            if (!pair.isActive || pair.isSensor) continue;
            const collision = pair.collision;
            const bodyA = collision.parentA;
            const bodyB = collision.parentB;
            const normal = collision.normal;
            const penetration = collision.penetration;
            let slotA = bodyA.solverSlot;
            if (!(slotA >= 0)) slotA = pushSlot(bodyA, positionDampen);
            let slotB = bodyB.solverSlot;
            if (!(slotB >= 0)) slotB = pushSlot(bodyB, positionDampen);
            const o = count * GAP;
            gaps[o] = normal.x;
            gaps[o + 1] = normal.y;
            gaps[o + 2] = penetration.x;
            gaps[o + 3] = penetration.y;
            gaps[o + 4] = pair.slop * slopDampen;
            const s = count * 3;
            gapSlots[s] = slotA;
            gapSlots[s + 1] = slotB;
            gapSlots[s + 2] = bodyA.isStatic || bodyB.isStatic ? 1 : 0;
            count++;
        }

        // (the arrays may have been swapped for bigger ones while filling: these are the final ones)
        const gap = gaps;
        const slots = gapSlots;
        const push = pushes;
        const canMove = movable;
        for (let pass = 0; pass < iterations; pass++) {
            // how far each pair still overlaps, with the pushes given so far
            for (let p = 0, o = 0, s = 0; p < count; p++, o += GAP, s += 3) {
                const a = slots[s] * PUSH;
                const b = slots[s + 1] * PUSH;
                gap[o + 5] = gap[o] * (push[b] + gap[o + 2] - push[a])
                    + gap[o + 1] * (push[b + 1] + gap[o + 3] - push[a + 1]);
            }
            for (let p = 0, o = 0, s = 0; p < count; p++, o += GAP, s += 3) {
                const slotA = slots[s];
                const slotB = slots[s + 1];
                const normalX = gap[o];
                const normalY = gap[o + 1];
                let positionImpulse = gap[o + 5] - gap[o + 4];
                if (slots[s + 2] === 1) positionImpulse *= 2;
                if (canMove[slotA] === 1) {
                    const a = slotA * PUSH;
                    const share = push[a + 2];
                    push[a] += normalX * positionImpulse * share;
                    push[a + 1] += normalY * positionImpulse * share;
                }
                if (canMove[slotB] === 1) {
                    const b = slotB * PUSH;
                    const share = push[b + 2];
                    push[b] -= normalX * positionImpulse * share;
                    push[b + 1] -= normalY * positionImpulse * share;
                }
            }
        }

        // back onto the pairs and bodies
        for (let i = 0, o = 5; i < pairsLength; i++) {
            const pair = pairs[i];
            if (!pair.isActive || pair.isSensor) continue;
            pair.separation = gap[o];
            o += GAP;
        }
        for (let slot = 0; slot < slotCount; slot++) {
            if (canMove[slot] === 0) continue;
            const positionImpulse = slotBodies[slot].positionImpulse;
            positionImpulse.x = push[slot * PUSH];
            positionImpulse.y = push[slot * PUSH + 1];
        }
        releaseSlots();
    }

    // -- Trading speeds at the contact points --
    // per slot: position x, y, angle; previous position x, y, angle; 1/mass, 1/inertia; and the speed Matter
    // works out for the body each time one of its pairs comes up (x, y, turning), which it leaves on the body
    const MOVE = 12;
    const TOUCH = 8; // per pair: normal x, y, tangent x, y, friction limit, friction, 1 + bounce, gap
    const POINT = 7; // per contact: its offset from A (x, y) and from B (x, y), its share, and the two impulses
    let moves = new Float64Array(256 * MOVE);
    let touches = new Float64Array(256 * TOUCH);
    let touchSlots = new Int32Array(256 * 4); // per pair: slot of A, slot of B, first contact, one past its last
    let points = new Float64Array(512 * POINT);
    // Where a contact's two impulses are kept: its own row, except that Matter can list the same contact
    // twice for a pair (it numbers the corners of a body of several parts so that two can share a number),
    // and then both entries must work on the one pair of impulses, as they do in Matter
    let impulseRows = new Int32Array(512);

    function moveSlot(body) {
        const slot = slotCount++;
        movable = grown(movable, slot + 1);
        moves = grown(moves, (slot + 1) * MOVE);
        body.solverSlot = slot;
        slotBodies[slot] = body;
        movable[slot] = body.isStatic || body.isSleeping ? 0 : 1;
        const o = slot * MOVE;
        moves[o] = body.position.x;
        moves[o + 1] = body.position.y;
        moves[o + 2] = body.angle;
        moves[o + 3] = body.positionPrev.x;
        moves[o + 4] = body.positionPrev.y;
        moves[o + 5] = body.anglePrev;
        moves[o + 6] = body.inverseMass;
        moves[o + 7] = body.inverseInertia;
        return slot;
    }

    // Resolver.preSolveVelocity, then Resolver.solveVelocity, all its passes
    function solveVelocities(pairs, delta, iterations) {
        if (slotCount > 0) releaseSlots();
        const timeScale = delta / Common._baseDelta;
        const timeScaleSquared = timeScale * timeScale;
        const timeScaleCubed = timeScaleSquared * timeScale;
        const restingThresh = -Resolver._restingThresh * timeScale;
        const restingThreshTangent = Resolver._restingThreshTangent;
        const frictionNormalMultiplier = Resolver._frictionNormalMultiplier * timeScale;
        const frictionMaxStatic = Resolver._frictionMaxStatic;
        const pairsLength = pairs.length;
        touches = grown(touches, pairsLength * TOUCH);
        touchSlots = grown(touchSlots, pairsLength * 4);

        let count = 0;
        let pointCount = 0;
        for (let i = 0; i < pairsLength; i++) {
            const pair = pairs[i];
            if (!pair.isActive || pair.isSensor) continue;
            const collision = pair.collision;
            const bodyA = collision.parentA;
            const bodyB = collision.parentB;
            const normalX = collision.normal.x;
            const normalY = collision.normal.y;
            const contacts = pair.activeContacts;
            const contactsLength = contacts.length;
            let slotA = bodyA.solverSlot;
            if (!(slotA >= 0)) slotA = moveSlot(bodyA);
            let slotB = bodyB.solverSlot;
            if (!(slotB >= 0)) slotB = moveSlot(bodyB);
            const a = slotA * MOVE;
            const b = slotB * MOVE;
            const o = count * TOUCH;
            touches[o] = normalX;
            touches[o + 1] = normalY;
            touches[o + 2] = collision.tangent.x;
            touches[o + 3] = collision.tangent.y;
            touches[o + 4] = pair.friction * pair.frictionStatic * frictionNormalMultiplier;
            touches[o + 5] = pair.friction;
            touches[o + 6] = 1 + pair.restitution;
            touches[o + 7] = pair.separation;
            const s = count * 4;
            touchSlots[s] = slotA;
            touchSlots[s + 1] = slotB;
            touchSlots[s + 2] = pointCount;
            touchSlots[s + 3] = pointCount + contactsLength;
            count++;

            points = grown(points, (pointCount + contactsLength) * POINT);
            impulseRows = grown(impulseRows, pointCount + contactsLength);
            const firstPoint = pointCount;
            const contactShare = 1 / contactsLength;
            const inverseMassTotal = bodyA.inverseMass + bodyB.inverseMass;
            const inverseInertiaA = moves[a + 7];
            const inverseInertiaB = moves[b + 7];
            for (let j = 0; j < contactsLength; j++) {
                const contact = contacts[j];
                const contactVertex = contact.vertex;
                const offsetAX = contactVertex.x - moves[a];
                const offsetAY = contactVertex.y - moves[a + 1];
                const offsetBX = contactVertex.x - moves[b];
                const offsetBY = contactVertex.y - moves[b + 1];
                const oAcN = offsetAX * normalY - offsetAY * normalX;
                const oBcN = offsetBX * normalY - offsetBY * normalX;
                const k = pointCount * POINT;
                points[k] = offsetAX;
                points[k + 1] = offsetAY;
                points[k + 2] = offsetBX;
                points[k + 3] = offsetBY;
                points[k + 4] = contactShare / (inverseMassTotal + inverseInertiaA * oAcN * oAcN + inverseInertiaB * oBcN * oBcN);
                points[k + 5] = contact.normalImpulse;
                points[k + 6] = contact.tangentImpulse;
                let row = pointCount;
                for (let earlier = 0; earlier < j; earlier++) {
                    if (contacts[earlier] === contact) {
                        row = firstPoint + earlier;
                        break;
                    }
                }
                impulseRows[pointCount] = row * POINT;
                pointCount++;
            }
        }

        const move = moves;
        const touch = touches;
        const slots = touchSlots;
        const point = points;
        const rows = impulseRows;
        const canMove = movable;

        // Resolver.preSolveVelocity: last step's impulses are given again as a head start
        for (let p = 0, o = 0, s = 0; p < count; p++, o += TOUCH, s += 4) {
            const slotA = slots[s];
            const slotB = slots[s + 1];
            const a = slotA * MOVE;
            const b = slotB * MOVE;
            const normalX = touch[o];
            const normalY = touch[o + 1];
            const tangentX = touch[o + 2];
            const tangentY = touch[o + 3];
            for (let k = slots[s + 2] * POINT, end = slots[s + 3] * POINT; k < end; k += POINT) {
                const normalImpulse = point[k + 5];
                const tangentImpulse = point[k + 6];
                if (normalImpulse !== 0 || tangentImpulse !== 0) {
                    const impulseX = normalX * normalImpulse + tangentX * tangentImpulse;
                    const impulseY = normalY * normalImpulse + tangentY * tangentImpulse;
                    if (canMove[slotA] === 1) {
                        move[a + 3] += impulseX * move[a + 6];
                        move[a + 4] += impulseY * move[a + 6];
                        move[a + 5] += move[a + 7] * (point[k] * impulseY - point[k + 1] * impulseX);
                    }
                    if (canMove[slotB] === 1) {
                        move[b + 3] -= impulseX * move[b + 6];
                        move[b + 4] -= impulseY * move[b + 6];
                        move[b + 5] -= move[b + 7] * (point[k + 2] * impulseY - point[k + 3] * impulseX);
                    }
                }
            }
        }

        // Resolver.solveVelocity
        for (let pass = 0; pass < iterations; pass++) {
            for (let p = 0, o = 0, s = 0; p < count; p++, o += TOUCH, s += 4) {
                const slotA = slots[s];
                const slotB = slots[s + 1];
                const a = slotA * MOVE;
                const b = slotB * MOVE;
                const movableA = canMove[slotA] === 1;
                const movableB = canMove[slotB] === 1;
                const normalX = touch[o];
                const normalY = touch[o + 1];
                const tangentX = touch[o + 2];
                const tangentY = touch[o + 3];
                const friction = touch[o + 4];
                const pairFriction = touch[o + 5];
                const bounce = touch[o + 6];
                const separation = touch[o + 7];
                const inverseMassA = move[a + 6];
                const inverseInertiaA = move[a + 7];
                const inverseMassB = move[b + 6];
                const inverseInertiaB = move[b + 7];

                // the bodies' speeds as they stand, from where they are and where they were
                const velocityAX = move[a] - move[a + 3];
                const velocityAY = move[a + 1] - move[a + 4];
                const velocityBX = move[b] - move[b + 3];
                const velocityBY = move[b + 1] - move[b + 4];
                const angularVelocityA = move[a + 2] - move[a + 5];
                const angularVelocityB = move[b + 2] - move[b + 5];
                move[a + 8] = velocityAX;
                move[a + 9] = velocityAY;
                move[a + 10] = angularVelocityA;
                move[b + 8] = velocityBX;
                move[b + 9] = velocityBY;
                move[b + 10] = angularVelocityB;

                for (let c = slots[s + 2], end = slots[s + 3]; c < end; c++) {
                    const k = c * POINT;
                    const m = rows[c];
                    const offsetAX = point[k];
                    const offsetAY = point[k + 1];
                    const offsetBX = point[k + 2];
                    const offsetBY = point[k + 3];
                    const share = point[k + 4];

                    const velocityPointAX = velocityAX - offsetAY * angularVelocityA;
                    const velocityPointAY = velocityAY + offsetAX * angularVelocityA;
                    const relativeVelocityX = velocityPointAX - (velocityBX - offsetBY * angularVelocityB);
                    const relativeVelocityY = velocityPointAY - (velocityBY + offsetBX * angularVelocityB);
                    const normalVelocity = normalX * relativeVelocityX + normalY * relativeVelocityY;
                    const tangentVelocity = tangentX * relativeVelocityX + tangentY * relativeVelocityY;

                    // coulomb friction
                    const normalOverlap = separation + normalVelocity;
                    let normalForce = Math.min(normalOverlap, 1);
                    normalForce = normalOverlap < 0 ? 0 : normalForce;
                    const frictionLimit = normalForce * friction;
                    let tangentImpulse;
                    let maxFriction;
                    if (tangentVelocity < -frictionLimit || tangentVelocity > frictionLimit) {
                        maxFriction = tangentVelocity > 0 ? tangentVelocity : -tangentVelocity;
                        tangentImpulse = pairFriction * (tangentVelocity > 0 ? 1 : -1) * timeScaleCubed;
                        if (tangentImpulse < -maxFriction) tangentImpulse = -maxFriction;
                        else if (tangentImpulse > maxFriction) tangentImpulse = maxFriction;
                    } else {
                        tangentImpulse = tangentVelocity;
                        maxFriction = frictionMaxStatic;
                    }

                    let normalImpulse = bounce * normalVelocity * share;
                    tangentImpulse *= share;

                    // a hard hit clears what the contact remembered; a resting one adds to it, held at zero
                    if (normalVelocity < restingThresh) {
                        point[m + 5] = 0;
                    } else {
                        const before = point[m + 5];
                        let after = before + normalImpulse;
                        if (after > 0) after = 0;
                        point[m + 5] = after;
                        normalImpulse = after - before;
                    }
                    if (tangentVelocity < -restingThreshTangent || tangentVelocity > restingThreshTangent) {
                        point[m + 6] = 0;
                    } else {
                        const before = point[m + 6];
                        let after = before + tangentImpulse;
                        if (after < -maxFriction) after = -maxFriction;
                        if (after > maxFriction) after = maxFriction;
                        point[m + 6] = after;
                        tangentImpulse = after - before;
                    }

                    const impulseX = normalX * normalImpulse + tangentX * tangentImpulse;
                    const impulseY = normalY * normalImpulse + tangentY * tangentImpulse;
                    if (movableA) {
                        move[a + 3] += impulseX * inverseMassA;
                        move[a + 4] += impulseY * inverseMassA;
                        move[a + 5] += (offsetAX * impulseY - offsetAY * impulseX) * inverseInertiaA;
                    }
                    if (movableB) {
                        move[b + 3] -= impulseX * inverseMassB;
                        move[b + 4] -= impulseY * inverseMassB;
                        move[b + 5] -= (offsetBX * impulseY - offsetBY * impulseX) * inverseInertiaB;
                    }
                }
            }
        }

        // back onto the bodies and the contact points
        for (let slot = 0; slot < slotCount; slot++) {
            const body = slotBodies[slot];
            const o = slot * MOVE;
            if (canMove[slot] === 1) {
                body.positionPrev.x = move[o + 3];
                body.positionPrev.y = move[o + 4];
                body.anglePrev = move[o + 5];
            }
            if (iterations > 0) {
                body.velocity.x = move[o + 8];
                body.velocity.y = move[o + 9];
                body.angularVelocity = move[o + 10];
            }
        }
        if (iterations > 0) {
            for (let i = 0, c = 0; i < pairsLength; i++) {
                const pair = pairs[i];
                if (!pair.isActive || pair.isSensor) continue;
                const contacts = pair.activeContacts;
                for (let j = 0; j < contacts.length; j++, c++) {
                    const m = rows[c];
                    contacts[j].normalImpulse = point[m + 5];
                    contacts[j].tangentImpulse = point[m + 6];
                }
            }
        }
        releaseSlots();
    }

    // Resolver.postSolvePosition: the pushes are applied. A body of one part (nearly all of them) has its
    // corners moved and its bounding box measured in one go.
    Resolver.postSolvePosition = function (bodies) {
        const positionWarming = Resolver._positionWarming;
        for (let i = 0; i < bodies.length; i++) {
            const body = bodies[i];
            const positionImpulse = body.positionImpulse;
            const impulseX = positionImpulse.x;
            const impulseY = positionImpulse.y;
            const velocity = body.velocity;
            body.totalContacts = 0;
            if (impulseX === 0 && impulseY === 0) continue;

            if (body.parts.length === 1) {
                const vertices = body.vertices;
                let minX = Infinity;
                let maxX = -Infinity;
                let minY = Infinity;
                let maxY = -Infinity;
                for (let j = 0; j < vertices.length; j++) {
                    const vertex = vertices[j];
                    const x = vertex.x + impulseX;
                    const y = vertex.y + impulseY;
                    vertex.x = x;
                    vertex.y = y;
                    if (x > maxX) maxX = x;
                    if (x < minX) minX = x;
                    if (y > maxY) maxY = y;
                    if (y < minY) minY = y;
                }
                if (velocity.x > 0) maxX += velocity.x;
                else minX += velocity.x;
                if (velocity.y > 0) maxY += velocity.y;
                else minY += velocity.y;
                const bounds = body.bounds;
                bounds.min.x = minX;
                bounds.max.x = maxX;
                bounds.min.y = minY;
                bounds.max.y = maxY;
                body.position.x += impulseX;
                body.position.y += impulseY;
            } else {
                for (let j = 0; j < body.parts.length; j++) {
                    const part = body.parts[j];
                    Vertices.translate(part.vertices, positionImpulse);
                    Bounds.update(part.bounds, part.vertices, velocity);
                    part.position.x += impulseX;
                    part.position.y += impulseY;
                }
            }

            // moved without changing its speed
            body.positionPrev.x += impulseX;
            body.positionPrev.y += impulseY;
            if (impulseX * velocity.x + impulseY * velocity.y < 0) {
                // it is moving against the push: forget it
                positionImpulse.x = 0;
                positionImpulse.y = 0;
            } else {
                positionImpulse.x *= positionWarming;
                positionImpulse.y *= positionWarming;
            }
        }
    };

    // Matter's Engine.update, step for step, with the two solvers above in place of its pass loops
    Engine.update = function (engine, delta) {
        const startTime = Common.now();
        const world = engine.world;
        const detector = engine.detector;
        const pairs = engine.pairs;
        const timing = engine.timing;
        const timestamp = timing.timestamp;

        delta = typeof delta !== 'undefined' ? delta : Common._baseDelta;
        delta *= timing.timeScale;
        timing.timestamp += delta;
        timing.lastDelta = delta;

        const event = { timestamp: timing.timestamp, delta };
        Events.trigger(engine, 'beforeUpdate', event);

        const allBodies = Composite.allBodies(world);
        const allConstraints = Composite.allConstraints(world);
        if (world.isModified) {
            Detector.setBodies(detector, allBodies);
            Composite.setModified(world, false, false, true);
        }
        if (engine.enableSleeping) Sleeping.update(allBodies, delta);

        Engine._bodiesApplyGravity(allBodies, engine.gravity);
        if (delta > 0) Engine._bodiesUpdate(allBodies, delta);

        Constraint.preSolveAll(allBodies);
        for (let i = 0; i < engine.constraintIterations; i++) Constraint.solveAll(allConstraints, delta);
        Constraint.postSolveAll(allBodies);

        detector.pairs = engine.pairs;
        const collisions = Detector.collisions(detector);
        Pairs.update(pairs, collisions, timestamp);
        if (engine.enableSleeping) Sleeping.afterCollisions(pairs.list);
        if (pairs.collisionStart.length > 0) Events.trigger(engine, 'collisionStart', { pairs: pairs.collisionStart });

        const positionDamping = Common.clamp(20 / engine.positionIterations, 0, 1);
        Resolver.preSolvePosition(pairs.list);
        solvePositions(pairs.list, delta, positionDamping, engine.positionIterations);
        Resolver.postSolvePosition(allBodies);

        Constraint.preSolveAll(allBodies);
        for (let i = 0; i < engine.constraintIterations; i++) Constraint.solveAll(allConstraints, delta);
        Constraint.postSolveAll(allBodies);

        solveVelocities(pairs.list, delta, engine.velocityIterations);
        Engine._bodiesUpdateVelocities(allBodies);

        if (pairs.collisionActive.length > 0) Events.trigger(engine, 'collisionActive', { pairs: pairs.collisionActive });
        if (pairs.collisionEnd.length > 0) Events.trigger(engine, 'collisionEnd', { pairs: pairs.collisionEnd });

        Engine._bodiesClearForces(allBodies);
        Events.trigger(engine, 'afterUpdate', event);
        engine.timing.lastElapsed = Common.now() - startTime;
        return engine;
    };
}

// Everything the patches lean on, as Matter 0.19 has it
function matterIsAsExpected() {
    const M = window.Matter;
    const has = (object, ...names) => !!object && names.every(name => typeof object[name] === 'function');
    const isNumber = (object, ...names) => !!object && names.every(name => typeof object[name] === 'number');
    return !!M
        && M.version === '0.19.0' // the solver and the step are Matter 0.19's own, line for line
        && has(M.Body, 'create', 'update')
        && has(M.Bounds, 'update')
        && has(M.Collision, 'collides', 'create', '_findSupports')
        && has(M.Common, 'clamp', 'now') && isNumber(M.Common, '_baseDelta')
        && has(M.Composite, 'allBodies', 'allConstraints', 'setModified')
        && has(M.Constraint, 'preSolveAll', 'solveAll', 'postSolveAll')
        && has(M.Contact, 'create')
        && has(M.Detector, 'collisions', 'canCollide', 'setBodies', '_compareBoundsX')
        && has(M.Engine, 'update', '_bodiesApplyGravity', '_bodiesUpdate', '_bodiesUpdateVelocities', '_bodiesClearForces')
        && has(M.Events, 'trigger')
        && has(M.Pair, 'create', 'update', 'setActive', 'id')
        && has(M.Pairs, 'update', 'clear')
        && has(M.Resolver, 'preSolvePosition', 'postSolvePosition')
        && isNumber(M.Resolver, '_restingThresh', '_restingThreshTangent', '_positionDampen', '_positionWarming',
            '_frictionNormalMultiplier', '_frictionMaxStatic')
        && has(M.Sleeping, 'update', 'afterCollisions')
        && has(M.Vertices, 'contains', 'create', 'translate');
}

export function initMatterPatches() {
    if (!matterIsAsExpected()) return; // a different Matter: it runs as it comes
    installCorners();
    if (usingBox2D) return; // Box2D moves the bodies: Matter's solver and collisions never run
    installPairBook();
    installCollisionSweep();
    installPairsUpdate();
    installBodyUpdate();
    installSolver();
}

// What touches what, from Box2D's events: a contact goes on the list when two shapes begin to touch and
// comes off when they stop (or when either body leaves the world), and a sensor overlap the same way. The
// game reads them through js/physics/contacts.js, as under Matter.
import { box2d as B } from './load.js';
import { b2 } from './world.js';

// A contact's index1 → { gen, id, a, b, recA, recB, partA, partB }: the contact (its generation tells a
// reused index apart), the game's two bodies, their Box2D records when it began (a body that left the
// world since has a new one, or none), and the parts of them that touch
const touching = new Map();
// A sensor shape's index1 · 2²¹ + the other shape's index1 → { key, a, b, recA, recB }, a being the sensor
const sensing = new Map();
const SHAPE_KEY = 2 ** 21;

const begun = []; // the contacts that began in the last step
const impactFns = [];

// The record handed to eachContact's fn, reused for every contact. depth and point are read from Box2D
// only when the fn asks for them.
const contact = {
    sensor: false,
    entry: null,
    fetched: false,
    depthNow: 0,
    pointNow: { x: 0, y: 0 },
    hasPoint: false,
    get depth() {
        if (!this.fetched) fetchContact(this);
        return this.depthNow;
    },
    get point() {
        if (!this.fetched) fetchContact(this);
        return this.hasPoint ? this.pointNow : null;
    }
};

// Reads the touching points of contact entry e: into out.depthNow (the deepest overlap, px) and
// out.pointNow (the first point), and the normal from a to b into normalNow. The point is a new object each
// time, as the game may keep it past the call (materials.js keeps where glass was hit, and breaks it there
// after the step): one object for every contact, it took the point of whatever was read after.
const normalNow = { x: 0, y: 0 };
function readManifold(e, out) {
    out.fetched = true;
    out.depthNow = 0;
    out.hasPoint = false;
    normalNow.x = 0;
    normalNow.y = 0;
    if (!e.id || !B.b2Contact_IsValid(e.id)) return;
    const data = B.b2Contact_GetData(e.id); // a copy: deleted below
    const m = data.manifold; // references into data: not deleted
    const n = m.normal;
    normalNow.x = n.x;
    normalNow.y = n.y;
    for (let i = 0; i < m.pointCount; i++) {
        const p = m.GetPoint(i); // a copy
        if (-p.separation > out.depthNow) out.depthNow = -p.separation;
        if (i === 0) {
            const anchor = p.anchorA;
            out.pointNow = { x: e.a.position.x + anchor.x, y: e.a.position.y + anchor.y };
            out.hasPoint = true;
        }
        p.delete();
    }
    data.delete();
}

function fetchContact(c) {
    if (c.sensor) {
        c.fetched = true;
        c.depthNow = 0;
        c.hasPoint = false;
        return;
    }
    readManifold(c.entry, c);
}

function stillHere(e) {
    return e.a._b2 === e.recA && e.b._b2 === e.recB;
}

// fn(a, b, contact) for each two things touching after the last step, then each overlap with a sensor.
// (Over the maps' values: a loop over their entries makes a [key, value] pair for each, thousands a pass
// in a pool, every few steps.)
export function eachBox2DContact(fn) {
    for (const e of touching.values()) {
        if (!stillHere(e)) {
            touching.delete(e.id.index1);
            continue;
        }
        contact.sensor = false;
        contact.entry = e;
        contact.fetched = false;
        fn(e.a, e.b, contact);
    }
    for (const e of sensing.values()) {
        if (!stillHere(e)) {
            sensing.delete(e.key);
            continue;
        }
        contact.sensor = true;
        contact.entry = e;
        contact.fetched = false;
        fn(e.a, e.b, contact);
    }
    contact.entry = null;
}

// fn(a, b, impact) each time two things begin to touch (see js/physics/contacts.js for impact's fields)
export function onBox2DImpact(fn) {
    impactFns.push(fn);
}

// After each step: the contacts and sensor overlaps that began and ended, then the impacts
export function readContactEvents() {
    const ev = B.b2World_GetContactEvents(b2.world);
    for (let i = 0; i < ev.endCount; i++) {
        const id = ev.GetEndEvent(i).contactId;
        const e = touching.get(id.index1);
        if (e && e.gen === id.generation) touching.delete(id.index1);
    }
    begun.length = 0;
    for (let i = 0; i < ev.beginCount; i++) {
        const event = ev.GetBeginEvent(i);
        const shapeA = event.shapeIdA, shapeB = event.shapeIdB, id = event.contactId;
        event.delete();
        const a = b2.shapeOwner[shapeA.index1], b = b2.shapeOwner[shapeB.index1];
        if (!a || !b) continue;
        const e = {
            gen: id.generation, id, a, b, recA: a._b2, recB: b._b2,
            partA: b2.shapePart[shapeA.index1], partB: b2.shapePart[shapeB.index1]
        };
        touching.set(id.index1, e);
        begun.push(e);
    }
    ev.delete();

    const sv = B.b2World_GetSensorEvents(b2.world);
    for (let i = 0; i < sv.endCount; i++) {
        const event = sv.GetEndEvent(i);
        sensing.delete(event.sensorShapeId.index1 * SHAPE_KEY + event.visitorShapeId.index1);
    }
    for (let i = 0; i < sv.beginCount; i++) {
        const event = sv.GetBeginEvent(i);
        const a = b2.shapeOwner[event.sensorShapeId.index1], b = b2.shapeOwner[event.visitorShapeId.index1];
        if (!a || !b) continue;
        const key = event.sensorShapeId.index1 * SHAPE_KEY + event.visitorShapeId.index1;
        sensing.set(key, { key, a, b, recA: a._b2, recB: b._b2 });
    }
    sv.delete();

    if (impactFns.length > 0 && begun.length > 0) fireImpacts();
}

// Everything goes (the world was cleared)
export function forgetContacts() {
    keepImpact(); // (cleared by an impact fn: the hit it was handed keeps its manifold)
    touching.clear();
    sensing.clear();
    begun.length = 0;
}

// ---- Impacts --------------------------------------------------------------------------------------
// The record handed to the impact fns, reused for every hit. Its point and approach come from the contact's
// manifold, a few calls into Box2D, so they are read when first asked for: most hits never need them (drops
// landing on drops). They read as they would have when the hit was handed out: should a fn take a body out
// of the world first, which ends its contacts, the manifold is read just before (keepImpact).
const probe = { fetched: false, depthNow: 0, pointNow: { x: 0, y: 0 }, hasPoint: false };
const impact = {
    speed: 0,
    mass: 0,
    speedA: 0,
    speedB: 0,
    entry: null, // the contact being handed out, until its manifold is read
    dvx: 0, // a's speed less b's, going into the step
    dvy: 0,
    approachNow: 0,
    get point() {
        if (this.entry) fetchImpact();
        return probe.hasPoint ? probe.pointNow : null;
    },
    get approach() {
        if (this.entry) fetchImpact();
        return this.approachNow;
    }
};

function fetchImpact() {
    readManifold(impact.entry, probe);
    impact.entry = null;
    impact.approachNow = Math.abs(impact.dvx * normalNow.x + impact.dvy * normalNow.y);
}

// Before a body leaves the world or changes type, or the world is cleared, while a hit is being handed out:
// the hit keeps its manifold (box2d/body.js)
export function keepImpact() {
    if (impact.entry) fetchImpact();
}

// The speeds are the ones the bodies had going into the step. Speed and mass are those of the part that
// hit, as under Matter, where a part of a body made of several never has a speed of its own.
function fireImpacts() {
    for (let i = 0; i < begun.length; i++) {
        const e = begun[i];
        const a = e.a, b = e.b, pa = e.partA, pb = e.partB;
        const vax = e.recA.vx0, vay = e.recA.vy0, vbx = e.recB.vx0, vby = e.recB.vy0;
        const pax = pa === a ? vax : pa.velocity.x, pay = pa === a ? vay : pa.velocity.y;
        const pbx = pb === b ? vbx : pb.velocity.x, pby = pb === b ? vby : pb.velocity.y;
        impact.entry = e;
        impact.dvx = vax - vbx;
        impact.dvy = vay - vby;
        impact.speed = Math.hypot(pax - pbx, pay - pby);
        impact.mass = pa.isStatic ? pb.mass : (pb.isStatic ? pa.mass : Math.min(pa.mass, pb.mass));
        impact.speedA = Math.hypot(vax, vay);
        impact.speedB = Math.hypot(vbx, vby);
        for (let k = 0; k < impactFns.length; k++) impactFns[k](a, b, impact);
    }
    impact.entry = null;
    begun.length = 0;
}

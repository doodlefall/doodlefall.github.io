// The liquid lab's WebAssembly solver (native/liquid/liquid.c, loaded by vendor/liquid/liquid.js), behind the same
// face as the script one in solver.js, so lab.js, compare.js and the lab page run either. The drops' arrays are
// views into the module's memory; the measures and the fingerprint are solver.js's own code, run over them.
//     await loadWasmLiquid();  const l = new WasmLiquid({ radius: 5.8 });
import { loadLiquid, newLiquidInstance } from '../../../vendor/liquid/liquid.js';
import { KINDS, Liquid } from './solver.js';

export const loadWasmLiquid = loadLiquid;

const F = { x: 0, y: 1, vx: 2, vy: 3, kind: 4, pStart: 5, PX: 6, PY: 7, sType: 8, bodyIn: 9, impulse: 10, radius: 11, staticPressure: 12, sBody: 13, id: 14 };
const G = { n: 0, steps: 1, contacts: 2, bodyContacts: 3, overflow: 4, hits: 5, shapes: 6, bodies: 7 };
// Stage 1's settings (lq_set), by name
export const SETTINGS = { staticStrength: 0, staticRelaxation: 1, staticIterations: 2, maxStatic: 3, dropMass: 4,
    surfaceDamping: 5, calmSpeed: 6, surfaceWeight: 7, densityGain: 8, restWeight: 9, densityLeak: 10,
    limitIterations: 11, limitWeight: 12, limitRelax: 13, limitSpeed: 14 };
export const BODY_IN = 11;   // x, y, cos, sin, vx, vy, spin (px and rad a step), centre x, y, 1/mass, 1/inertia
export const MAX_BODIES = 2048;

export class WasmLiquid {
    constructor(opts = {}) {
        const o = { width: 1600, height: 900, radius: 5, gravity: 0.1188, iterations: 2, max: 20000,
            pressure: 0.05, maxPressure: 0.25, damping: 1, tensionPressure: 0.2, tensionNormal: 0.2, powder: 0.5, ...opts };
        Object.assign(this, o);
        this.D = o.radius * 2;
        this.solver = 'wasm';
        const w = this.w = newLiquidInstance();
        w.lq_init(o.max, o.width, o.height, o.radius, o.gravity, o.iterations, o.pressure, o.maxPressure, o.damping,
            o.tensionPressure, o.tensionNormal, o.powder);
        KINDS.forEach((k, i) => w.lq_set_kind(i, k.mass, k.viscous, k.tensile ? 1 : 0, k.powder ? 1 : 0));
        for (const [name, id] of Object.entries(SETTINGS)) if (o[name] !== undefined) { this[name] = o[name]; w.lq_set(id, o[name]); }
        this.views = new Map();
        this.buffer = null;
        this.sync();
    }

    // The drops' arrays move every sub-step (the sort swaps them): read them through these after any call
    view(which, Type, length) {
        const buf = this.w.memory.buffer;
        if (buf !== this.buffer) { this.views.clear(); this.buffer = buf; }
        const ptr = this.w.lq_ptr(which), key = ptr * 8 + which;
        let v = this.views.get(key);
        if (!v) { v = new Type(buf, ptr, length); this.views.set(key, v); }
        return v;
    }

    sync() {
        const m = this.max;
        this.x = this.view(F.x, Float32Array, m); this.y = this.view(F.y, Float32Array, m);
        this.vx = this.view(F.vx, Float32Array, m); this.vy = this.view(F.vy, Float32Array, m);
        this.kind = this.view(F.kind, Uint8Array, m);
        this.id = this.view(F.id, Int32Array, m);
    }

    get n() { return this.w.lq_get(G.n); }
    get steps() { return this.w.lq_get(G.steps); }
    get contacts() { return this.w.lq_get(G.contacts); }
    get bodyContacts() { return this.w.lq_get(G.bodyContacts); }
    get overflow() { return this.w.lq_get(G.overflow) !== 0; }
    get hits() { return this.w.lq_get(G.hits); }
    get shapes() { return this.w.lq_get(G.shapes); }

    // polygons: convex, each an array of { x, y } in either winding, fixed in the world
    setShapes(polygons) {
        this.setShapeList(polygons.map(points => ({ type: 'polygon', body: -1, points })));
    }

    // list: { type: 'polygon', body, points: [{ x, y }, ...] } or { type: 'circle', body, x, y, r }; body is the
    // index of the body (setBodies) the shape is on, in that body's own frame, or -1 for fixed in the world
    setShapeList(list) {
        const w = this.w;
        let floats = 0;
        for (const s of list) floats += s.type === 'circle' ? 3 : s.points.length * 2;
        const at = w.lq_shapes_begin(list.length, floats), dataAt = w.lq_shapes_input_data();
        const head = new Int32Array(w.memory.buffer, at, list.length * 3), data = new Float32Array(w.memory.buffer, dataAt, floats);
        let k = 0;
        list.forEach((s, i) => {
            const circle = s.type === 'circle';
            head[i * 3] = circle ? 1 : 0; head[i * 3 + 1] = s.body ?? -1; head[i * 3 + 2] = circle ? 1 : s.points.length;
            if (circle) { data[k++] = s.x; data[k++] = s.y; data[k++] = s.r; } else for (const v of s.points) { data[k++] = v.x; data[k++] = v.y; }
        });
        w.lq_shapes_end();
        w.lq_place_shapes();
        const count = this.shapes;
        this.shapeList = list;
        this.pStart = this.view(F.pStart, Int32Array, count + 1);
        const verts = this.pStart[count];
        this.PX = this.view(F.PX, Float32Array, verts);
        this.PY = this.view(F.PY, Float32Array, verts);
        this.sType = this.view(F.sType, Int32Array, count);
        this.radius = this.view(F.radius, Float32Array, count);
        this.sBody = this.view(F.sBody, Int32Array, count);
        this.sync();
    }

    // The bodies' input block: BODY_IN floats a body; fill it, then setBodies(count), before every step
    bodyInput() { return this.view(F.bodyIn, Float32Array, MAX_BODIES * BODY_IN); }
    setBodies(count) { this.w.lq_bodies(count); }
    resetBody(b) { this.w.lq_body_reset(b); }
    // The impulses the last step gave each body: x, y, turning (mass·px a step)
    impulses() { return this.view(F.impulse, Float32Array, MAX_BODIES * 3); }
    staticPressure() { return this.view(F.staticPressure, Float32Array, this.max); }
    set(name, value) { this[name] = value; this.w.lq_set(SETTINGS[name], value); }

    add(x, y, vx = 0, vy = 0, kind = 0) {
        return this.w.lq_add(x, y, vx, vy, kind) >= 0;
    }

    clear() { this.w.lq_clear(); }

    // count steps in one call into the module
    step(count = 1) { this.w.lq_step(count); this.sync(); }

    // A step's parts, for lab.js's parts()
    beginStep() { this.w.lq_begin_step(); }
    place(s) { this.w.lq_place_bodies(s); }
    sort() { this.w.lq_sort(); this.sync(); }
    findContacts() { this.w.lq_find_contacts(); }
    findShapeContacts() { this.w.lq_find_shape_contacts(); }
    solve(dt) { this.w.lq_solve(dt); this.w.lq_limit_density(dt); }
    collide(dt) { this.w.lq_collide(dt); }
    move(dt) { this.w.lq_move(dt); }
    cull() { this.w.lq_cull(); }
    finishStep() { this.w.lq_finish_step(); }
}

// The same fill, measures and fingerprint as the script solver: they read only n, x, y, vx, vy and D
for (const name of ['fill', 'meanSpeed', 'extent', 'fingerprint']) WasmLiquid.prototype[name] = Liquid.prototype[name];

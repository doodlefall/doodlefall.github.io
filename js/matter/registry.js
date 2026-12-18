// The registry of matter (docs/material-framework.md, stage 1): every kind the game knows (solids, plain, drops,
// gases), each defined once in solids.js, drops.js and gases.js, with the properties schema.js declares. This module
// compiles them (once, when first imported: it only builds values) into what the rest of the game reads:
//   - the kinds' names in the registry's order (solids, plain, drops, gases), and each kind's number, its id;
//   - flags: every yes/no property is a bit, has(name, FLAG.prop) is the test a name check becomes. A name that is
//     not a kind (undefined: a body with no material) has none;
//   - numbers: every number-valued property in a Float64Array by id (NaN where a kind doesn't have it), for reads by
//     index later (stages 2 and 5);
//   - records: kindOf(name) is the kind's definition (NO_KIND for a name that is none), recordOf(name) the part of it
//     that MATERIALS or FLUID_TYPES held.
// Nothing here is frozen, but nothing may change it: the game reads these as constants. initMatter() (main.js, first)
// checks every kind against the schema and stops the game, naming the kind and the property, if one is wrong.
import { PROPERTIES } from './schema.js';
import { SOLIDS } from './solids.js';
import { DROPS } from './drops.js';
import { GASES } from './gases.js';

export const PHASES = ['solid', 'plain', 'drop', 'gas'];
const DEFS = { ...SOLIDS, ...DROPS, ...GASES };

export const KIND_NAMES = Object.keys(DEFS);
export const KIND_COUNT = KIND_NAMES.length;
const ID = new Map(KIND_NAMES.map((name, id) => [name, id]));
export const PHASE = Uint8Array.from(KIND_NAMES, name => PHASES.indexOf(DEFS[name].phase));

// A kind's id, or -1 for a name that is no kind
export function idOf(name) {
    const id = ID.get(name);
    return id === undefined ? -1 : id;
}

export const NO_KIND = {};

// The kind's definition, or NO_KIND (no properties) for a name that is none
export function kindOf(name) {
    const id = ID.get(name);
    return id === undefined ? NO_KIND : DEFS[name];
}

export function isKind(name) {
    return ID.has(name);
}

// The kinds of one phase ('solid', 'plain', 'drop', 'gas'), or of several ('solid plain drop'), in the registry's order
export function kindsOf(phases) {
    const want = phases.split(' ');
    return KIND_NAMES.filter(name => want.includes(DEFS[name].phase));
}

// ---- Flags --------------------------------------------------------------------------------------------------
// One bit for each yes/no property, in the schema's order; each kind's bits in WORDS 32-bit words
const BOOLEANS = Object.keys(PROPERTIES).filter(prop => PROPERTIES[prop].type === 'boolean');
export const FLAG = Object.fromEntries(BOOLEANS.map((prop, bit) => [prop, bit]));
const WORDS = Math.max(1, Math.ceil(BOOLEANS.length / 32));
export const FLAGS = new Uint32Array(KIND_COUNT * WORDS);
for (let id = 0; id < KIND_COUNT; id++) {
    const def = DEFS[KIND_NAMES[id]];
    BOOLEANS.forEach((prop, bit) => {
        if (def[prop] === true) FLAGS[id * WORDS + (bit >> 5)] |= 1 << (bit & 31);
    });
}

// Does the kind of this name have the flag? (false for a name that is no kind, as undefined === 'metal' is)
export function has(name, flag) {
    const id = ID.get(name);
    return id !== undefined && (FLAGS[id * WORDS + (flag >> 5)] & (1 << (flag & 31))) !== 0;
}

// The kinds with the flag, in the registry's order
export function kindsWith(flag) {
    return KIND_NAMES.filter(name => has(name, flag));
}

// ---- Numbers ------------------------------------------------------------------------------------------------
const NUMBERS = new Map();
for (const prop of Object.keys(PROPERTIES)) {
    if (PROPERTIES[prop].type !== 'number') continue;
    const values = new Float64Array(KIND_COUNT).fill(NaN);
    KIND_NAMES.forEach((name, id) => {
        if (typeof DEFS[name][prop] === 'number') values[id] = DEFS[name][prop];
    });
    NUMBERS.set(prop, values);
}

// A number-valued property of every kind, by id (NaN where a kind doesn't have it)
export function numbersOf(prop) {
    const values = NUMBERS.get(prop);
    if (!values) throw new Error(`matter: ${prop} is not a number property`);
    return values;
}

// ---- Records and tables ---------------------------------------------------------------------------------------
const RECORDS = new Map();
for (const name of KIND_NAMES) {
    const def = DEFS[name];
    const record = {};
    for (const prop of Object.keys(def)) {
        const decl = PROPERTIES[prop];
        if (decl && decl.record.split(' ').includes(def.phase)) record[prop] = def[prop];
    }
    RECORDS.set(name, record);
}

// The part of a kind's definition that MATERIALS (a solid) or FLUID_TYPES (a drop) held, in its order
export function recordOf(name) {
    return RECORDS.get(name);
}

// name -> its record, for the kinds of these phases
export function recordsOf(phases) {
    return Object.fromEntries(kindsOf(phases).map(name => [name, RECORDS.get(name)]));
}

// name -> the property's value, for every kind that has it (of these phases, or any), in the registry's order
export function tableOf(prop, phases = null) {
    const out = {};
    for (const name of phases ? kindsOf(phases) : KIND_NAMES) {
        if (DEFS[name][prop] !== undefined) out[name] = DEFS[name][prop];
    }
    return out;
}

// ---- Checks ---------------------------------------------------------------------------------------------------
function typeOk(type, v) {
    if (type === 'array') return Array.isArray(v);
    if (type === 'object') return v !== null && typeof v === 'object' && !Array.isArray(v);
    return typeof v === type;
}

// Every fault in the registry, as text (none: [])
export function registryFaults() {
    const faults = [];
    const fault = (name, text) => faults.push(`${name}: ${text}`);
    for (const name of KIND_NAMES) {
        const def = DEFS[name];
        const phase = def.phase;
        if (!PHASES.includes(phase)) {
            fault(name, `phase ${phase} is none of ${PHASES.join(', ')}`);
            continue;
        }
        for (const prop of Object.keys(def)) {
            const decl = PROPERTIES[prop];
            if (!decl) fault(name, `${prop} is not a property (schema.js)`);
            else if (!decl.phases.split(' ').includes(phase)) fault(name, `${prop} is not a property of a ${phase}`);
            else if (!typeOk(decl.type, def[prop])) fault(name, `${prop} should be a ${decl.type}`);
        }
        for (const prop of Object.keys(PROPERTIES)) {
            if (PROPERTIES[prop].required.split(' ').includes(phase) && def[prop] === undefined) fault(name, `has no ${prop}`);
        }
        // References
        if (def.leaves !== undefined && !(def.leaves === 'lump' || ID.has(def.leaves))) fault(name, `leaves ${def.leaves}, which is no kind`);
        if (def.smokes && !(ID.has(def.smokes.gas) && DEFS[def.smokes.gas].phase === 'gas')) fault(name, `smokes ${def.smokes.gas}, which is no gas`);
        // Complete for what it does
        const burnsSolid = phase === 'solid' && def.burnTime > 0;
        if (burnsSolid && !def.cellRules) fault(name, 'burns but has no cellRules');
        if ((burnsSolid || def.fuel) && !def.flameLook) fault(name, 'burns but has no flameLook');
        if (def.fuel && !def.burns) fault(name, 'is a fuel but has no burns');
        if (def.burns && !def.fuel) fault(name, 'has burns but is no fuel');
        if (phase === 'drop' && !def.liquidLook) fault(name, 'is a drop with no liquidLook');
        if (phase === 'drop' && def.glLayer === undefined) fault(name, 'is a drop with no glLayer');
        if ((def.coolLook === undefined) !== (def.coolGlLayer === undefined)) fault(name, 'needs both coolLook and coolGlLayer, or neither');
    }
    // Liquid layers: one look each
    const layers = new Map();
    for (const name of kindsOf('drop')) {
        for (const [layer, look] of [[DEFS[name].glLayer, name], [DEFS[name].coolGlLayer, name + 'Cool']]) {
            if (layer === undefined) continue;
            if (layers.has(layer)) fault(name, `glLayer ${layer} is ${layers.get(layer)}'s too`);
            layers.set(layer, look);
        }
    }
    return faults;
}

// Pair rules (physics/materials.js CONTACT_RULES: [kind, kind, rule]): each side is a drop kind, 'solid' (any body of a
// material) or 'thing' (one without). where: for the message
export function checkPairRules(rules, where) {
    const faults = [];
    for (const [x, y] of rules) {
        for (const side of [x, y]) {
            const ok = side === 'solid' || side === 'thing' || (ID.has(side) && DEFS[side].phase === 'drop');
            if (!ok) faults.push(`${where}: the rule [${x}, ${y}] names ${side}, which is no drop kind, 'solid' or 'thing'`);
        }
    }
    if (faults.length > 0) throw new Error(`matter: ${faults.length} fault(s) in pair rules\n${faults.join('\n')}`);
}

// Start-up (main.js, first): stops the game if a kind is wrong
export function initMatter() {
    const faults = registryFaults();
    if (faults.length > 0) throw new Error(`matter: ${faults.length} fault(s) in the registry (js/matter/)\n${faults.join('\n')}`);
}

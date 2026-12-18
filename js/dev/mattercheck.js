// The registry's check (docs/material-framework.md, stage 1). From the console of a started game (or in node: it
// imports nothing but js/matter/ and the copy of the old tables):
//   await (await import('/js/dev/mattercheck.js')).check()      [] is right
// It compares every table js/matter/tables.js makes from the registry against the hand-written table it replaced, as
// that was at commit f7eda4b (js/dev/matter-old-tables.js, cut from the source by a script): the same keys and values
// (numbers with Object.is, so to the last bit; arrays, objects and sets all the way down), and the same key order
// unless the table is in ORDER_FREE (nothing reads it in order: each says what reads it). Then the compiled registry
// against its own definitions: each number in numbersOf() the definition's, each flag set exactly where the
// definition says true, each record the definition's record properties in its order. And registryFaults() is [].
// Each fault is a line of text.
import * as OLD from './matter-old-tables.js';
import * as NEW from '../matter/tables.js';
import { FLAG, KIND_NAMES, has, idOf, kindOf, numbersOf, recordOf, registryFaults } from '../matter/registry.js';
import { PROPERTIES } from '../matter/schema.js';

// Tables nothing reads in order (checked 2026-12-18 by searching every use): they are compared without key order
const ORDER_FREE = {
    CELL_RULES: 'cellRulesOf(name) only',
    SMOKES: "smokeFrom: SMOKES[material] || SMOKES[fluidKind] || SMOKES.other",
    EATS: "acid.js kindOf(meta) by key, and Object.keys(EATS).filter(etches): ['metal'] in either order",
    STOPS: 'blast.js by key',
    CLOSES: 'a Set: blast.js .has only',
    HOLDS: 'blast.js by key',
    BREAK_STYLES: 'styleOf by key, glassworks BREAK_STYLES.glass',
    DEBRIS: 'breakDebris by key',
    BREAK_NOTES: 'fracture.js and the hammer by key',
    HEAT_CHARS: 'a Set: heat.js chars() .has only',
    GRID_WHOLE: 'a Set: grid.js .has only',
    CHAR_LOOK: 'a Set: render/materials.js .has only',
    FLASH_COLORS: 'drawCrackFlash by key',
    STRETCH_BY_MATERIAL: 'stretchNearWell by key',
    BURN_LOOKS: 'burn-look.js lookOf by key',
    FLAME_KINDS: 'fire.js kindOf by key, and KINDS.rubber, .coal, .wood',
    GAS_LOOK: 'render/gas.js GAS_KINDS.map(k => LOOK[k])',
    LIQUID_LOOKS: 'by key only (liquids.js, liquids-gl.js, dispensers.js); the layers are GL_LAYERS',
    POUR_KINDS: 'pour-sound.js by key',
    WOODY: 'fire-sound.js by key',
    FOOD_WORDS: 'feeding.js by key',
    FOOD_CASE: 'feeding.js by key'
};

// [old table, the table made from the registry, what is added to it in the module that uses it]
function pairs() {
    const oldFeed = [...Object.keys(OLD.MATERIALS), 'plain', ...Object.keys(OLD.FLUID_TYPES)];
    const smokesOther = { other: OLD.SMOKES.other }; // (gas.js adds it beside the kinds)
    const breakChar = { char: OLD.BREAK_STYLES.char }; // (fracture.js adds it beside the kinds)
    return {
        MATERIALS: [OLD.MATERIALS, NEW.MATERIALS],
        FLUID_TYPES: [OLD.FLUID_TYPES, NEW.FLUID_TYPES],
        FLUID_HINTS: [OLD.FLUID_HINTS, NEW.FLUID_HINTS],
        CELL_RULES: [OLD.CELL_RULES, NEW.CELL_RULES],
        GAS_KINDS: [OLD.GAS_KINDS, NEW.GAS_KINDS],
        GAS_KIND: [OLD.GAS_KIND, NEW.GAS_INDEX],
        GAS_STEAM: [OLD.GAS_STEAM, NEW.GAS_INDEX.steam],
        GAS_SMOKE: [OLD.GAS_SMOKE, NEW.GAS_INDEX.smoke],
        GAS_SOOT: [OLD.GAS_SOOT, NEW.GAS_INDEX.soot],
        GAS_HYDROGEN: [OLD.GAS_HYDROGEN, NEW.GAS_INDEX.hydrogen],
        GAS_RISE: [OLD.GAS_RISE, NEW.GAS_RISE],
        GAS_FULL: [OLD.GAS_FULL, NEW.GAS_FULL],
        GAS_SPREAD: [OLD.GAS_SPREAD, NEW.GAS_SPREAD],
        GAS_HALF_LIFE: [OLD.GAS_HALF_LIFE, NEW.GAS_HALF_LIFE],
        GAS_CAP: [OLD.GAS_CAP, NEW.GAS_CAP],
        SMOKES: [OLD.SMOKES, { ...NEW.SMOKES, ...smokesOther }],
        EATS: [OLD.EATS, NEW.ACID_EATS],
        STOPS: [OLD.STOPS, NEW.BLAST_STOPS],
        CLOSES: [OLD.CLOSES, NEW.BLAST_CLOSES],
        HOLDS: [OLD.HOLDS, NEW.BLAST_HOLDS],
        BREAK_STYLES: [OLD.BREAK_STYLES, { ...NEW.BREAK_STYLES, ...breakChar }],
        DEBRIS: [OLD.DEBRIS, NEW.BREAK_DEBRIS],
        BREAK_NOTES: [OLD.BREAK_NOTES, NEW.BREAK_NOTES],
        FUELS: [OLD.FUELS, NEW.FUELS],
        FUEL_COOLS: [OLD.FUEL_COOLS, NEW.FUEL_COOLS],
        HEAT_CHARS: [OLD.HEAT_CHARS, NEW.SKIN_BURNS],
        GRID_WHOLE: [OLD.GRID_WHOLE, NEW.NO_CELLS],
        HOLE_BOILS: [OLD.HOLE_BOILS, NEW.HOLE_BOILS],
        CHAR_LOOK: [OLD.CHAR_LOOK, NEW.BURN_LOOKED],
        FLASH_COLORS: [OLD.FLASH_COLORS, NEW.CRACK_FLASHES],
        STRETCH_BY_MATERIAL: [OLD.STRETCH_BY_MATERIAL, NEW.WELL_STRETCH],
        BURN_LOOKS: [OLD.BURN_LOOKS, NEW.BURN_LOOKS],
        FLAME_KINDS: [OLD.FLAME_KINDS, NEW.FLAME_LOOKS],
        GAS_LOOK: [OLD.GAS_LOOK, NEW.GAS_LOOKS],
        LIQUID_LOOKS: [OLD.LIQUID_LOOKS, NEW.LIQUID_LOOKS],
        GL_LAYERS: [OLD.GL_LAYERS, NEW.GL_LAYERS],
        POUR_KINDS: [OLD.POUR_KINDS, NEW.POUR_SOUNDS],
        WOODY: [OLD.WOODY, NEW.FIRE_POPS],
        DISPENSER_KINDS: [OLD.DISPENSER_KINDS, NEW.DISPENSER_KINDS],
        GRAINY: [OLD.GRAINY, NEW.GRAINY],
        FOOD_WORDS: [OLD.FOOD_WORDS, NEW.FOOD_WORDS],
        FOOD_CASE: [OLD.FOOD_CASE, NEW.FOOD_CASE],
        FEED_FOODS: [oldFeed, NEW.FEED_FOODS]
    };
}

// Where a and b differ (paths), keys in order unless ordered is false
function differ(a, b, path, ordered, out) {
    if (typeof a === 'number' || typeof b === 'number') {
        if (!Object.is(a, b)) out.push(`${path}: ${a} against ${b}`);
        return;
    }
    if (a === b) return;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
        out.push(`${path}: ${JSON.stringify(a)} against ${JSON.stringify(b)}`);
        return;
    }
    if (a instanceof Set || b instanceof Set) {
        if (!(a instanceof Set && b instanceof Set)) return void out.push(`${path}: a Set against something else`);
        const x = [...a];
        const y = [...b];
        if (!ordered) {
            x.sort();
            y.sort();
        }
        differ(x, y, path, true, out);
        return;
    }
    if (Array.isArray(a) !== Array.isArray(b)) return void out.push(`${path}: an array against an object`);
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (Array.isArray(a)) {
        if (a.length !== b.length) out.push(`${path}: ${a.length} items against ${b.length}`);
    } else {
        const missing = ka.filter(k => !(k in b));
        const extra = kb.filter(k => !(k in a));
        if (missing.length) out.push(`${path}: missing ${missing.join(', ')}`);
        if (extra.length) out.push(`${path}: extra ${extra.join(', ')}`);
        if (ordered && !missing.length && !extra.length && ka.join() !== kb.join()) out.push(`${path}: keys in order ${kb.join(', ')} against ${ka.join(', ')}`);
    }
    for (const k of ka) if (k in b) differ(a[k], b[k], `${path}.${k}`, true, out);
}

// The derived tables against the old ones
export function checkTables() {
    const out = [];
    for (const [name, [old, made]] of Object.entries(pairs())) differ(old, made, name, !ORDER_FREE[name], out);
    return out;
}

// Tables compared without order whose order does differ (none of them is read in order: ORDER_FREE says what reads each)
export function reordered() {
    const out = [];
    for (const [name, [old, made]] of Object.entries(pairs())) {
        if (!ORDER_FREE[name]) continue;
        const ko = old instanceof Set ? [...old] : Object.keys(old);
        const km = made instanceof Set ? [...made] : Object.keys(made);
        if (ko.join() !== km.join()) out.push(`${name}: ${ORDER_FREE[name]}`);
    }
    return out;
}

// The compiled registry against its definitions
export function checkCompiled() {
    const out = [];
    for (const name of KIND_NAMES) {
        const def = kindOf(name);
        const id = idOf(name);
        for (const prop of Object.keys(PROPERTIES)) {
            const decl = PROPERTIES[prop];
            if (decl.type === 'number') {
                const want = typeof def[prop] === 'number' ? def[prop] : NaN;
                if (!Object.is(numbersOf(prop)[id], want)) out.push(`numbers ${prop} of ${name}: ${numbersOf(prop)[id]} against ${want}`);
            }
            if (decl.type === 'boolean' && has(name, FLAG[prop]) !== (def[prop] === true)) out.push(`flag ${prop} of ${name}: ${has(name, FLAG[prop])}`);
        }
        const record = recordOf(name);
        const want = Object.keys(def).filter(p => PROPERTIES[p] && PROPERTIES[p].record.split(' ').includes(def.phase));
        if (Object.keys(record).join() !== want.join()) out.push(`record of ${name}: ${Object.keys(record).join()} against ${want.join()}`);
        for (const p of want) if (!Object.is(record[p], def[p])) out.push(`record of ${name}: ${p}`);
    }
    for (const flag of Object.keys(FLAG)) if (has(undefined, FLAG[flag]) || has('nothing', FLAG[flag])) out.push(`flag ${flag} set for no kind`);
    return out;
}

export function check() {
    return [...registryFaults(), ...checkTables(), ...checkCompiled()];
}

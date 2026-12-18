// The kind tables the game had written by hand before the registry (docs/material-framework.md, stage 1), made from
// it: the same keys and values, and the same key order where a table is read in order. Each is imported by the
// module that used to write it, under its old name. js/dev/mattercheck.js proves them equal to the old ones.
import { FLAG, kindOf, kindsOf, kindsWith, recordsOf, tableOf } from './registry.js';

// physics/materials.js, physics/fluids.js
export const MATERIALS = recordsOf('solid');
export const FLUID_TYPES = recordsOf('drop');
export const FLUID_HINTS = tableOf('hint', 'drop');

// physics/cell-rules.js
export const CELL_RULES = tableOf('cellRules');

// physics/gas.js: the gases by their place in the field (KIND), and their numbers by that place
export const GAS_KINDS = kindsOf('gas');
export const GAS_INDEX = Object.fromEntries(GAS_KINDS.map((name, i) => [name, i]));
const byGas = prop => GAS_KINDS.map(name => kindOf(name)[prop]);
export const GAS_RISE = byGas('rise');
export const GAS_FULL = byGas('full');
export const GAS_SPREAD = byGas('spread');
export const GAS_HALF_LIFE = byGas('halfLife');
export const GAS_CAP = byGas('cap');
// What burns gives off: { kind: the gas's place, rate } (gas.js adds `other`, for what has none of its own)
export const SMOKES = Object.fromEntries(Object.entries(tableOf('smokes')).map(([name, s]) => [name, { kind: GAS_INDEX[s.gas], rate: s.rate }]));

// physics/acid.js
export const ACID_EATS = tableOf('acidEats');

// physics/blast.js
export const BLAST_STOPS = tableOf('blastStops');
export const BLAST_CLOSES = new Set(kindsWith(FLAG.blastCloses));
export const BLAST_HOLDS = tableOf('blastHolds');

// physics/fracture.js (it adds the style of charred wood, `char`)
export const BREAK_STYLES = tableOf('breakStyle');
export const BREAK_DEBRIS = tableOf('breakDebris');
export const BREAK_NOTES = tableOf('breakNotes');

// physics/fuels.js
export const FUELS = tableOf('burns');
export const FUEL_COOLS = tableOf('unlitCools');

// physics/heat.js, physics/grid.js
export const SKIN_BURNS = new Set(kindsWith(FLAG.skinBurns));
export const NO_CELLS = new Set(kindsWith(FLAG.noCells));

// toys/holes/whirl.js
export const HOLE_BOILS = tableOf('holeBoils');

// render/materials.js, render/bodies.js, render/burn-look.js, render/fire.js, render/gas.js
export const BURN_LOOKED = new Set(Object.keys(tableOf('burnLook')));
export const CRACK_FLASHES = tableOf('crackFlash');
export const WELL_STRETCH = tableOf('wellStretch');
export const BURN_LOOKS = tableOf('burnLook');
export const FLAME_LOOKS = tableOf('flameLook');
export const GAS_LOOKS = tableOf('look', 'gas');

// render/liquid-looks.js: each drop's look, and molten glass's cooling one under its name + 'Cool'; the looks in the
// order of their colour channels on the graphics card
export const LIQUID_LOOKS = {};
const layers = [];
for (const name of kindsOf('drop')) {
    const kind = kindOf(name);
    LIQUID_LOOKS[name] = kind.liquidLook;
    layers.push([kind.glLayer, name]);
    if (kind.coolLook) {
        LIQUID_LOOKS[name + 'Cool'] = kind.coolLook;
        layers.push([kind.coolGlLayer, name + 'Cool']);
    }
}
export const GL_LAYERS = layers.sort((a, b) => a[0] - b[0]).map(l => l[1]);

// audio/pour-sound.js, audio/fire-sound.js
export const POUR_SOUNDS = tableOf('pourSound');
export const FIRE_POPS = tableOf('firePops');

// toys/dispensers.js
export const DISPENSER_KINDS = kindsWith(FLAG.dispensed);
export const GRAINY = kindsWith(FLAG.pouredAsGrains);

// challenges/feeding.js, editor/level.js: what a black hole can be fed (the solids, plain and the drops), how a goal
// names a few of them, and the names not all in small letters (a goal's food is read in any case)
export const FEED_FOODS = kindsOf('solid plain drop');
export const FOOD_WORDS = tableOf('foodWord');
export const FOOD_CASE = Object.fromEntries(FEED_FOODS.filter(n => n !== n.toLowerCase()).map(n => [n.toLowerCase(), n]));

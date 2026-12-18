// Pair rules: what happens where two kinds meet (docs/material-framework.md, stage 4). Values only, like the rest of
// js/matter/: a rule is named here and written as a function where it acts (physics/materials.js, fuels.js,
// glassworks.js, fluids.js); physics/pairs.js puts the two together into one table by the kinds' numbers.
//
// A row is [x, y, rule, numbers]:
// - x and y: a drop kind; 'solid' (a body of a material); 'thing' (a body of neither); 'fuel' (any drop of fuel: a
//   kind with `fuel`).
// - rule: the name of the function, which gets the two in the order the row names them (x first), then the contact,
//   then the numbers; or null: nothing happens, whatever a wider row says.
// - numbers: what the rule is given (an object of numbers and flags), or nothing.
// A pair of things takes the row that names their kinds most closely: a kind, 'solid' or 'thing' counts 2 a side,
// 'fuel' 1. Two rows that fit a pair equally closely are a fault (physics/pairs.js pairFaults, at start-up), and so
// is a rule with no function (materials.js checkPairFunctions, once fuels.js has handed its rules over).

// Touching, in a tick of the materials step (materials.js touchPair)
export const TOUCH_RULES = [
    // Drops of lava keep each other hot, and are one body of lava (materials.js coolLava)
    ['lava', 'lava', 'lavaJoins'],
    ['lava', 'water', 'lavaQuenched'],
    ['lava', 'acid', 'lavaQuenchedByAcid'],
    // Lava heats what it touches, and is spent by it (materials.js touchLava). Molten glass does the same, as hot as
    // it is and half as fast, and isn't spent (it cools by its own rules: glassworks.js)
    ['lava', 'solid', 'lavaOnSolid'],
    ['moltenGlass', 'solid', 'moltenOnSolid', { take: 0.5 }],
    ['water', 'solid', 'waterOnSolid'],
    // Sand and ash heaped on a thing smother its fire (materials.js grainsToSmother), ash half as well; sand on a
    // thing hotter than lava melts (glassworks.js heatSand)
    ['sand', 'solid', 'grainsSmother', { by: 1, melts: true }],
    ['ash', 'solid', 'grainsSmother', { by: 0.5, melts: false }],
    // What lies on what, and between two bodies of a material, heat and fire (materials.js touchSolids)
    ['solid', 'solid', 'solidsTouch'],
    ['solid', 'thing', 'solidsTouch'],
    // Molten glass meeting other drops and plain things, and sand in lava (glassworks.js)
    ['moltenGlass', 'moltenGlass', 'moltenMeetsMolten'],
    ['moltenGlass', 'lava', 'moltenOnLava'],
    ['moltenGlass', 'water', 'moltenQuenched', { acid: false }],
    ['moltenGlass', 'acid', 'moltenQuenched', { acid: true }], // (acid is mostly water: it flashes off, with fumes)
    ['moltenGlass', 'sand', 'moltenOnSand'],
    ['moltenGlass', 'thing', 'moltenChilled'], // (the floor, a wall, a plain thing: cold)
    ['sand', 'lava', 'sandInLava'],
    // Drops of fuel (fuels.js): two drops of fuel pass fire on through the fuels' own grid, not here
    ['fuel', 'lava', 'fuelOnLava', { heat: 1.1, strength: 1 }],
    ['powder', 'acid', 'acidOnPowder'], // (acid on the other fuels: nothing)
    ['powder', 'water', 'powderSoaks'],
    ['oil', 'water', 'oilSpits'], // (water under oil is a pond it floats on; landing on hot oil it throws it)
    ['fuel', 'water', 'fuelDoused'], // (tar and cinders)
    ['oil', 'sand', 'oilSoaksIntoSand'],
    ['cinder', 'ash', null], // (embers keep glowing under their own ash: it holds their heat in)
    ['fuel', 'sand', 'fuelSmothered', { weight: 1 }],
    ['fuel', 'ash', 'fuelSmothered', { weight: 0.5 }],
    ['fuel', 'solid', 'fuelOnBody', { wets: true }],
    ['powder', 'solid', 'fuelOnBody', { wets: false }], // (grains lying on a thing don't wet it)
    ['fuel', 'thing', 'fuelSticks']
];

// Two drops of different kinds mixing, when they hit and while they lie together (fluids.js mixFluids)
export const MIX_RULES = [
    ['acid', 'ash', 'acidEatsAsh'],
    ['acid', 'water', 'acidThins']
];

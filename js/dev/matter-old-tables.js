// The hand-written kind tables as they were at commit f7eda4b, cut from their source by a script
// (docs/material-framework.md, stage 1): js/dev/mattercheck.js compares the tables made from the registry
// (js/matter/) against these, so the check can be rerun once the hand-written ones are gone. Not loaded by the
// game. Each is `export const <alias> = <the value as written>` (comments in it kept); a value that names
// another constant of its file has that constant cut too, above it.

const CELL_CHARS = {
    unlit: { catchesAlone: 0.5 },
    burning: { eat: 2, lick: { up: 40, side: 12, down: 4 } },
    spent: { seconds: 2, heat: 0.8, holds: 0.05 },
    stress: 4,
    wet: { drop: 1, cools: 0.2, blocks: 0.15, drying: 0.045, heat: 0.45, fireDries: 3 }
};
const CELL_MELTS = {
    ...CELL_CHARS,
    unlit: { catchesAlone: 0.3 },
    burning: { eat: 2, lick: { up: 60, side: 24, down: 8 } },
    spent: { seconds: 0.3, heat: 0.5, holds: 0 }
};
const CELL_FLAKES = {
    ...CELL_CHARS,
    unlit: { catchesAlone: 0.3 },
    burning: { eat: 0.6, lick: { up: 90, side: 30, down: 10 } },
    spent: { seconds: 0.6, heat: 0.5, holds: 0.02 }
};
const CELL_GLOWS = {
    ...CELL_CHARS,
    burning: { eat: 0.6, lick: CELL_CHARS.burning.lick }
};
export const CELL_RULES = {
    paper: CELL_FLAKES,
    wood: CELL_CHARS,
    coal: CELL_GLOWS,
    charcoal: CELL_CHARS,
    rubber: CELL_MELTS
};
export const MATERIALS = {
    wood: {
        tidal: 9,
        hint: "Light, floats. Thin sticks light fast, thick logs slowly and burn long, but a lone log goes out; wet, it won't burn. Acid chars it black and eats it slowly.",
        label: 'Wood', emoji: '🪵', color: '#b45309', density: 0.4, friction: 0.6, restitution: 0.2,
        conduct: 0.04, specificHeat: 1.7, absorbs: 0.85,
        ignite: 0.3, // lights at about 300 °C
        cook: 2.4, // a 14 px stick lights in about a second in a strong fire, a log in about ten
        tinder: 3, // a hot spark lights a twig, a few a stick; a log hardly notices them
        burnTime: 0.6, // a 12 px plank burns about 8 s in the open, a 30 px log about 20 (faster for the game: 2026-12-13)
        burnHeat: 1, // a wood fire burns at about 1,000 °C
        selfThick: 22, // sticks and planks burn on their own; a log needs others beside it
        shrinksTo: 0.7, // its flames burn off its gases and its char cracks away: it is smaller by the end of them
        // (not by much more: pieces of a heap would stop touching and a fire would not spread through it)...
        leaves: 'charcoal', // ...and the rest breaks into glowing charcoal
        ash: 1, // (wood ash is about 1% of the wood: licence, so it shows)
        acid: 0.1, soaks: true
    },
    paper: {
        tidal: 5,
        hint: 'Light and thin. A spark lights it, and it burns in seconds with tall flames, leaving flakes of ash: a stroke of it is a fuse. Wet, it goes limp, tears easily and won\'t light.',
        label: 'Paper', emoji: '📜', color: '#f3ecd8', density: 0.3, friction: 0.5, restitution: 0.05,
        conduct: 0.03, specificHeat: 1.3,
        absorbs: 0.6, // (white: it reflects a good part of a fire's glow)
        ignite: 0.23, // lights at about 230 °C...
        cook: 0.3, // ...almost at once: a 5 px sheet in a tenth of a second in a flame, from a spark
        catches: 6, // its thin edge warms at once where a flame touches it
        thin: 12, // a sheet: the heat that reaches its faces warms it through, so a candle's flame lights it
        tinder: 3, // and a spark lights it
        sheet: 4, // (real paper drawn this big is about 4 or 5 px thick)
        burnTime: 0.3, // a 5 px sheet burns in about 2 s, a thick 14 px stroke in 4 to 6
        burnHeat: 0.9,
        shrinksTo: 0.08, // it curls, blackens and burns almost all away...
        ash: 5, // ...into flakes of ash (licence: more than the real thing, so they show)
        wetStrength: 0.08, // soaked, it keeps a twelfth of its strength: it goes limp and tears
        yields: 4, // (a 200x5 strip holds about 2 dry; 0.16 soaked, less than it weighs across a gap)
        acid: 0.5, soaks: true
    },
    metal: {
        tidal: 3.5,
        hint: 'Heavy, sinks. Heats fast and glows dull red, cherry, orange, then yellow-white; never burns. Red-hot it softens: a hot beam folds under a load, joints on it stretch. Water cools it fast. Acid etches it where it lies: it pits, wears thin and gives way, fizzing hydrogen that burns.',
        label: 'Metal', emoji: '🔩', color: '#94a3b8', density: 3, friction: 0.3, restitution: 0.1,
        conduct: 0.5, specificHeat: 0.5,
        // Heat runs along it 75 times as fast as along wood (steel's real ratio is about 100), and it loses half as
        // much to the air: a beam from a hot tray carries the heat 400 px to a wooden post and lights it in about 20 s
        spreads: 3, airCools: 0.5,
        absorbs: 0.6, // bare metal reflects some of it
        weakens: true, // half as strong at about 600 °C, a tenth at 800 (solids.js)
        yields: 90, // a 300x12 beam holds 173 cold (21 stone blocks of 40 px), 81 at 600 °C, 19 at 800
        quench: 3, // water cools it fast: it carries the heat out to the water
        acid: 0.06 // (slow enough to watch it eat in: physics/etch-shape.js wears it where it is wet)
    },
    coal: {
        tidal: 13,
        hint: 'Hard to light: it takes a long, strong heat (lava does it slowly). Then glows for minutes, very hot, cracking and spitting sparks as it burns. Acid barely touches it.',
        label: 'Coal', emoji: '⚫', color: '#292524', density: 1.3, friction: 0.7, restitution: 0.05,
        conduct: 0.05, specificHeat: 1.3, absorbs: 1,
        ignite: 0.5, // it has to be held at 400-600 °C
        cook: 12, // for a long time: a 16 px lump lights in about 20 s in a strong fire, so a heap's coal catches as a
        // front that runs through it in a minute or so
        burnTime: 2.5, // and glows on for a minute or so, twice as long as wood: a heap's coal is out 2-3 minutes after
        // it lit
        burnHeat: 1.4, // hotter than wood
        selfThick: 22, // a big lump on its own goes out: coal burns in a bed
        shrinksTo: 0.3, // it burns down to a small glowing core...
        crumbles: true, // ...crumbling into smaller pieces on the way
        ash: 1.5, // coal leaves more ash than wood (and clinker)
        spits: true, // it cracks and pops as it burns, throwing sparks (solids.js)
        acid: 0.005, warmAfterWater: 0.45
    },
    charcoal: {
        tidal: 8,
        hint: 'What wood leaves when its flames are done: black and light. Lights far more easily than coal and glows hot with hardly a flame, so a burnt-out fire can be lit again.',
        label: 'Charcoal', emoji: '⬛', color: '#2b2b30', density: 0.3, friction: 0.6, restitution: 0.1,
        conduct: 0.05, specificHeat: 1, absorbs: 1,
        ignite: 0.3, // about 300-350 °C, as wood...
        cook: 0.8, // ...and it has no gases to drive off first: a 10 px ember lights in half a second in a fire
        catches: 4, // its rough, porous surface glows at once where a flame touches it
        tinder: 2, // and where a spark lands: a hot one lights a small ember
        burnTime: 6, // it glows on, longer than coal for its thickness (a heap's embers about as long as its coal: a
        // pile is out 2-3 minutes after it lit); its last embers go out unburnt once the bed around them has burnt
        // down (selfThick), and the charcoal they leave can be lit again
        burnHeat: 1.15, // and hot (about 1,100 °C) with hardly a flame (render/fire.js)
        selfThick: 4, // even a small ember goes out alone: it glows only in a bed of embers or a fire
        shrinksTo: 0.3,
        ash: 0.8,
        acid: 0.003
    },
    ice: {
        tidal: 15,
        hint: 'Slippery and floats. Melts into water near heat, or in acid; a hard hit cracks it.',
        label: 'Ice', emoji: '🧊', color: '#a5f3fc', density: 0.63, friction: 0.02, frictionStatic: 0.02, // (0.9 of
        // water's, as real ice)
        restitution: 0.05, conduct: 0.3, specificHeat: 2.1, absorbs: 0.9,
        melts: 0.05, // (licence: it keeps in a warm room, and melts on anything hot, as on a pan over a fire)
        acid: 0.4, brittle: 15
    },
    glass: {
        tidal: 20,
        hint: "Shatters when something heavy or fast hits it. Acid can't eat it; lava melts it.",
        label: 'Glass', emoji: '🔷', color: '#bae6fd', density: 1.2, friction: 0.2, restitution: 0.15,
        conduct: 0.1, specificHeat: 0.84, absorbs: 0.8, brittle: 37, acid: 0,
        softens: 0.7, // it softens and glows from about 700 °C...
        meltsAt: 0.85 // ...flows from about 850 °C and runs freely at 1,000: in lava, or a strong fire
    },
    rubber: {
        tidal: 4.5,
        hint: 'Very bouncy and grippy. Hot, it goes soft and loses its bounce; then it catches at once, burns hot with black smoke and melts into burning tar that drips onto what is below. Acid barely touches it.',
        label: 'Rubber', emoji: '🟣', color: '#db2777', density: 0.9, friction: 1, frictionStatic: 1.2,
        restitution: 0.92, conduct: 0.03, absorbs: 1,
        specificHeat: 1, // (really about 2, as wood: but only its skin has to warm to give off gas, so it warms as
        // fast as something half as heavy, and a fire runs through a heap of it in 10-20 s)
        ignite: 0.35, // about 350 °C with a flame near
        cook: 0.15, // then its surface softens and gives off gas: it catches at once
        catches: 30, // from the rubber burning beside it: a rubber fire runs through a heap in seconds
        burnTime: 0.6, // and burns out in seconds, a piece of a heap in about 10: a heap burns down through itself in
        // 10-20 s...
        seals: true, // ...melting over what it lies on as it burns: that gets no air, chars meanwhile, and catches once
        // the rubber on it has burnt away
        burnHeat: 1.3, // and hot: a rubber fire burns at about 1,300 °C
        // (no selfThick: a tyre burns on alone, melting as it goes)
        shrinksTo: 0.2, // it melts and burns away to a fifth of itself, dripping burning tar as it goes (fuels.js)...
        leaves: 'tar', // ...and what is left melts into tar too, which sets into a black lump as it cools
        ash: 0.5,
        acid: 0.005, smoke: '#18181b'
    },
    stone: {
        tidal: 11,
        hint: 'Heavy and tough: acid and lava barely touch it, and it never burns. Slow to heat, and a big stone stays hot a long time; hot, water cracks it apart.',
        label: 'Stone', emoji: '🪨', color: '#78716c', density: 2.4, friction: 0.8, restitution: 0.05,
        conduct: 0.15, specificHeat: 0.8, absorbs: 0.85, acid: 0,
        shock: 0.35 // hotter than about 350 °C, water cracks it: miners split rock with fire and water
    },
    tnt: {
        tidal: 9,
        hint: 'Heat lights the fuse, a hard knock sets it off. Water puts the fuse out. The blast is a wave: what it overpowers breaks its own way, what hides behind something solid is spared, and boxed in, it blows out of the open side.',
        label: 'TNT', emoji: '🧨', color: '#dc2626', density: 0.7, friction: 0.6, restitution: 0.1,
        conduct: 0.04, specificHeat: 1, absorbs: 0.85, ignite: 0.3, fuse: 72, explodeImpact: 75, acid: 0.1, soaks: true
    },
    balloon: {
        tidal: 0,
        hint: 'Floats up and lifts what it is tied to. Pops easily: heat, sharp things, a blast or a little acid.',
        label: 'Balloon', emoji: '🎈', color: '#f472b6', density: 0.12, friction: 0.3, restitution: 0.6,
        frictionAir: 0.03, conduct: 0.03, specificHeat: 1, absorbs: 0.7, lift: 0.7, pops: 0.2, acid: 0.1
    }
}; // physics/materials.js MATERIALS
export const FLUID_TYPES = {
    water: { label: 'Water', emoji: '💧', color: '#38bdf8', count: 3, radius: 0.3, restitution: 0.15, friction: 0.002, frictionStatic: 0, density: 0.7, frictionAir: 0.008 },
    sand: { label: 'Sand', emoji: '⏳', color: '#fbbf24', count: 4, radius: 0.26, restitution: 0.05, friction: 0.75, frictionStatic: 0.9, density: 1.6, frictionAir: 0.008 },
    acid: { label: 'Acid', emoji: '🧪', color: '#a3e635', count: 3, radius: 0.3, restitution: 0.1, friction: 0.002, frictionStatic: 0, density: 0.8, frictionAir: 0.008, alwaysAwake: true, corrosion: 1 },
    lava: { label: 'Lava', emoji: '🌋', color: '#f97316', count: 3, radius: 0.34, restitution: 0, friction: 0.35, frictionStatic: 0.5, density: 1.8, frictionAir: 0.04, alwaysAwake: true, corrosion: 1.7 },
    // What fires leave (physics/burning.js), and the brush paints: fine, light and grey. It drifts down slowly (thick
    // air for its weight: about 100 px a second at most), settles in drifts (it grips), and a fire's own rides its
    // plume and fades slowly. A thick layer smothers a fire a little.
    ash: { label: 'Ash', emoji: '🌫️', color: '#a8a29e', count: 4, radius: 0.2, restitution: 0.02, friction: 0.6, frictionStatic: 0.8, density: 0.5, frictionAir: 0.15 },
    // What sand and glass melt into in lava (physics/glassworks.js): thick (it drags and doesn't bounce), and
    // lighter than lava, so it floats on a pool of it. It sets into glass beads as it cools. Not on the brush.
    moltenGlass: { label: 'Molten glass', emoji: '🔶', color: '#fdba74', count: 3, radius: 0.3, restitution: 0, friction: 0.15, frictionStatic: 0.2, density: 1.5, frictionAir: 0.06, alwaysAwake: true },
    // What acid leaves of what it eats (physics/acid.js): grey-green grains that settle like sand and stay
    slag: { label: 'Slag', emoji: '🟫', color: '#7d8b6a', count: 4, radius: 0.23, restitution: 0.05, friction: 0.7, frictionStatic: 0.85, density: 1.4, frictionAir: 0.008 },
    // Fuels (physics/fuels.js): they heat, cook, light, burn down and go out, drop by drop. Oil is lighter than water
    // and slippery; tar, what burning rubber melts into, is thick and sticky (and kept awake: it holds on to what it
    // touches); gunpowder pours like sand.
    oil: { label: 'Oil', emoji: '🛢️', color: '#ca8a04', count: 3, radius: 0.3, restitution: 0.05, friction: 0.001, frictionStatic: 0, density: 0.55, frictionAir: 0.01, fuel: true },
    tar: { label: 'Tar', emoji: '🌑', color: '#18181b', count: 2, radius: 0.26, restitution: 0, friction: 0.9, frictionStatic: 1, density: 1.1, frictionAir: 0.02, fuel: true, alwaysAwake: true },
    powder: { label: 'Gunpowder', emoji: '💥', color: '#3f3f46', count: 4, radius: 0.26, restitution: 0.05, friction: 0.7, frictionStatic: 0.85, density: 1.2, frictionAir: 0.008, fuel: true },
    // Cinders: glowing grit of charcoal that burnt wood crumbles into when it is knocked, and the crumbs too small
    // to be embers (physics/burning.js). Light (charcoal is), gritty, and it heaps; it glows a while and turns to
    // ash. A fuel, so it burns by fuels.js's model, hundreds at a time. Not on the brush.
    cinder: { label: 'Cinders', emoji: '🔥', color: '#ea580c', count: 3, radius: 0.2, restitution: 0.05, friction: 0.65, frictionStatic: 0.85, density: 0.45, frictionAir: 0.02, fuel: true }
}; // physics/fluids.js FLUID_TYPES
export const FLUID_HINTS = {
    water: 'Puts fires out and soaks wood. Floats wood and ice.',
    sand: 'Heavy grains that pile up. Smothers fire.',
    acid: 'Runny. Eats metal fastest, fizzing hydrogen; paper, ice and balloons quickly; wood slowly, charring it black; coal and rubber hardly at all; glass and stone not at all. Sets gunpowder off after a second of fizzing. Each drop is used up by what it eats; water thins it and ash neutralises it.',
    lava: 'Thick and heavy. Melts what it touches and sets wood alight. A splash cools to stone in the open, a pool stays molten; water or acid turns it to stone at once.',
    ash: 'Light and grey: drifts down slowly and settles in drifts. A thick layer smothers a fire a little.',
    oil: 'Slippery, and floats on water. Lights from a flame and burns on top of water for half a minute. Water on burning oil makes it spit and spread; sand smothers it.',
    powder: 'Pours like sand. Lit, a trail burns along like a fuse and a heap erupts in a fountain of burning grains and a fireball; packed in a closed box it bangs. Acid fizzes on it and sets it off. Wet, it won\'t light.'
}; // physics/fluids.js FLUID_HINTS
export const GAS_KINDS = ['steam', 'smoke', 'soot', 'fumes', 'hydrogen']; // physics/gas.js GAS_KINDS
export const GAS_STEAM = 0; // physics/gas.js STEAM
export const GAS_SMOKE = 1; // physics/gas.js SMOKE
export const GAS_SOOT = 2; // physics/gas.js SOOT
export const GAS_HYDROGEN = 4; // physics/gas.js HYDROGEN
export const GAS_KIND = { steam: 0, smoke: 1, soot: 2, fumes: 3, hydrogen: 4 }; // physics/gas.js KIND
export const GAS_RISE = [6, 3.5, 3.5, 2, 14]; // physics/gas.js RISE
export const GAS_FULL = [4, 3, 3, 3, 0.5]; // physics/gas.js FULL
export const GAS_SPREAD = [0.06, 0.05, 0.05, 0.08, 0.12]; // physics/gas.js SPREAD
export const GAS_HALF_LIFE = [6, 5, 5, 4, 40]; // physics/gas.js HALF_LIFE
export const GAS_CAP = [3000, 3000, 3000, 1500, 1500]; // physics/gas.js CAP
export const SMOKES = {
    wood: { kind: GAS_SMOKE, rate: 1 },
    coal: { kind: GAS_SMOKE, rate: 0.12 },
    charcoal: { kind: GAS_SMOKE, rate: 0.04 },
    rubber: { kind: GAS_SOOT, rate: 2 },
    // Drops of fuel (physics/fuels.js): oil and tar burn sooty, gunpowder in a puff of white-grey smoke
    oil: { kind: GAS_SOOT, rate: 1.2 },
    tar: { kind: GAS_SOOT, rate: 2 },
    powder: { kind: GAS_SMOKE, rate: 1.5 },
    other: { kind: GAS_SMOKE, rate: 0.5 }
}; // physics/gas.js SMOKES
export const EATS = {
    wood: { eats: 100, fumes: 1, slag: 0.5, blackens: true },
    paper: { eats: 100, fumes: 1, slag: 0.3, blackens: true },
    coal: { eats: 100, fumes: 0.8, slag: 0.8 },
    charcoal: { eats: 100, fumes: 0.6, slag: 0.4 },
    rubber: { eats: 100, fumes: 1.2, slag: 0.6 },
    metal: { eats: 30, hydrogen: true, slag: 0.3, etches: true }, // (metal salts; it is eaten spot by spot: etch.js)
    ice: { eats: 150 }, // (it melts into water: fluids.js)
    tnt: { eats: 100, fumes: 1.4, slag: 0.5 },
    balloon: { eats: 100, fumes: 0.6, slag: 0.1 },
    plain: { eats: 450, fumes: 1, slag: 0.7 }
}; // physics/acid.js EATS
export const STOPS = { stone: 0.7, metal: 0.8, rubber: 0.9, wood: 0.4, coal: 0.5, charcoal: 0.2, ice: 0.3, glass: 0.2, paper: 0.03, tnt: 0.4, balloon: 0 }; // physics/blast.js STOPS
export const CLOSES = new Set(['stone', 'metal', 'rubber']); // physics/blast.js CLOSES
export const HOLDS = {
    glass: 0.04, ice: 0.0625, charcoal: 0.077, paper: 0.11, wood: 0.21, coal: 0.31, stone: 0.3, metal: 1.8,
    rubber: Infinity, balloon: Infinity, tnt: Infinity
}; // physics/blast.js HOLDS
export const BREAK_STYLES = {
    glass: { pattern: 'radial', seg: 10, amp: 2.2, teeth: 0, smooth: false },
    ice: { pattern: 'cells', cell: 22, seg: 7, amp: 3, teeth: 0.15, smooth: false },
    stone: { pattern: 'cells', cell: 19, seg: 5, amp: 3.5, teeth: 0, smooth: true },
    coal: { pattern: 'cells', cell: 14, seg: 4, amp: 3, teeth: 0.1, smooth: true },
    charcoal: { pattern: 'cells', cell: 12, seg: 3, amp: 1.6, teeth: 0.2, smooth: false }, // crumbly, in cubes
    char: { pattern: 'checks', seg: 3, amp: 1.6, teeth: 0.2, smooth: false }, // charred wood: along its char cracks
    wood: { pattern: 'grain', seg: 3, amp: 1.2, teeth: 0.45, smooth: false },
    tnt: { pattern: 'grain', seg: 3, amp: 1.2, teeth: 0.45, smooth: false },
    metal: { pattern: 'tear', tears: 1, seg: 2.5, amp: 1.6, teeth: 0.1, smooth: false },
    rubber: { pattern: 'tear', tears: 1, seg: 5, amp: 1.8, teeth: 0, smooth: true },
    balloon: { pattern: 'tear', tears: 1, seg: 5, amp: 1.8, teeth: 0, smooth: true },
    paper: { pattern: 'tear', tears: 2, seg: 2.5, amp: 1.4, teeth: 0.35, smooth: true }, // soft, with frayed fibres
    plain: { pattern: 'cells', cell: 20, seg: 5, amp: 2.4, teeth: 0.1, smooth: false }
}; // physics/fracture.js BREAK_STYLES
export const DEBRIS = {
    glass: [['#e0f2fe', 10, 'spark'], ['#ffffff', 8, 'bit'], ['#7dd3fc', 6, 'bit']],
    ice: [['#ffffff', 10, 'bit'], ['rgba(224,242,254,0.6)', 7, 'puff']],
    stone: [['rgba(168,162,158,0.5)', 9, 'puff'], ['#78716c', 10, 'bit'], ['#d6d3d1', 5, 'bit']],
    coal: [['rgba(28,25,23,0.6)', 9, 'puff'], ['#1c1917', 8, 'bit'], ['#fb923c', 6, 'ember']],
    charcoal: [['rgba(120,113,108,0.45)', 8, 'puff'], ['#27272a', 6, 'bit'], ['#f97316', 7, 'ember']],
    wood: [['#d97706', 10, 'spark'], ['#78350f', 8, 'bit'], ['rgba(214,211,209,0.35)', 3, 'puff']],
    tnt: [['#d97706', 8, 'spark'], ['#dc2626', 6, 'bit']],
    metal: [['#fde047', 12, 'spark'], ['#fb923c', 10, 'spark'], ['#e2e8f0', 4, 'bit']],
    rubber: [['#db2777', 8, 'bit'], ['rgba(24,24,27,0.4)', 3, 'puff']],
    balloon: [['#ffffff', 6, 'bit']],
    paper: [['#f3ecd8', 8, 'bit'], ['#d6d3d1', 4, 'bit']],
    plain: [['#ffffff', 6, 'spark'], [null, 10, 'bit']]
}; // physics/fracture.js DEBRIS
export const BREAK_NOTES = { // (the hammer plays them too: tools/hammer.js)
    glass: ['E6', 'B5'], ice: ['F5', 'C6'], stone: ['G2', 'D3'], coal: ['C3', 'G3'], charcoal: ['E3', 'B3'], wood: ['D3', 'A3'],
    tnt: ['D3', 'A3'], metal: ['A4', 'E5'], rubber: ['G3', 'C4'], balloon: ['A5', 'E6'], paper: ['E4', 'B4'], plain: ['C4', 'G4']
}; // physics/fracture.js BREAK_NOTES
export const FUELS = {
    oil: {
        ignite: 0.3, // cooking oil's fire point is about 300 °C...
        cook: 0.08, // ...and a drop beside a flame lights in a fraction of a second
        burnTime: 30, // a slick burns for about half a minute, then is used up
        burnHeat: 1,
        spread: 12, // a fire runs across a slick at about 40 px a second
        takes: 0.8,
        flames: 2, // a burning slick's flames stand far taller than it is deep: it burns as big as twice its area
        smothers: 1,
        sparks: true
    },
    tar: {
        ignite: 0.35, // as the rubber it came from
        cook: 0.2,
        burnTime: 7, // a drip burns a few seconds where it lands
        burnHeat: 1.1,
        spread: 5,
        takes: 1,
        flames: 1,
        smothers: 2
    },
    powder: {
        ignite: 0.3, // black powder lights at about 300 °C
        cook: 0.05, // at once in a flame
        burnTime: 0.75, // a grain of the brush's at size 14 (GRAIN_R) is gone in 3/4 s
        grain: true, // (burnTime by its size, not its area)
        burnHeat: 1.5, // and burns very hot
        spread: 0, // (its own grains light by their gas: POWDER_GAS)
        takes: 0.8,
        airless: true,
        smothers: 0,
        sparks: true
    },
    // Cinders (glowing grit of charcoal: burning.js) are made burning. They glow hot with hardly a flame, a few
    // seconds each in the open and longer in a heap (what lies under other grit smoulders), then turn to ash; water
    // or a covering of sand or ash puts one out for good: it is ash then (cinderToAsh), too small to light again.
    cinder: {
        ignite: 0.3,
        cook: 0.1,
        burnTime: 22, // a cinder of 2.5 px glows about 8 s in the open, a heap's twice that
        burnHeat: 1.1, // as hot as charcoal
        spread: 2, // a bed of it keeps its own glow going
        takes: 1,
        flames: 0.35, // little flame for its size
        smothers: 1,
        sparks: true
    }
}; // physics/fuels.js FUELS
export const FUEL_COOLS = { oil: 0.6, tar: 0.25, powder: 0.6, cinder: 0.8 }; // physics/fuels.js COOLS
export const HEAT_CHARS = new Set(['wood', 'coal', 'charcoal']); // physics/heat.js CHARS
export const GRID_WHOLE = new Set(['balloon']); // physics/grid.js WHOLE
export const HOLE_BOILS = { water: 1.4, acid: 0.4 }; // toys/holes/whirl.js BOILS
export const CHAR_LOOK = new Set(['wood', 'paper', 'coal', 'charcoal', 'rubber']); // render/materials.js CHAR_LOOK
export const FLASH_COLORS = {
    glass: '#e0f2fe', ice: '#ffffff', stone: '#f5f5f4', coal: '#fb923c', charcoal: '#fdba74', wood: '#fde68a', tnt: '#fde68a',
    metal: '#fdba74', rubber: '#f9a8d4', paper: '#ffffff'
}; // render/materials.js FLASH_COLORS
export const STRETCH_BY_MATERIAL = { rubber: 2, balloon: 1.6, metal: 1.3, glass: 0.4, stone: 0.5, ice: 0.6 }; // render/bodies.js STRETCH_BY_MATERIAL
export const BURN_LOOKS = {
    // (it chars ahead of its fire as the heat soaks in, charIn [from, to, most], and its whole face chars the longer it
    // burns, faceChar: the most black, as the flames on its face would in the round, so it reads as one burning log)
    wood: { block: 11, grain: 1.7, crack: 2.2, fine: 0.8, fineShow: 0.45, face: [24, 21, 20], scorch: [92, 46, 14], scorchMost: 0.8, faceGlow: 0.16, charIn: [0.35, 0.9, 0.78], faceChar: 0.82 },
    // (thin flakes along its sheets, grey-black: burnt paper keeps a sheen; it scorches tan to brown)
    paper: { layers: { along: 240, across: 60, sheets: 20, width: 0.7, show: 0.85, block: 30, crack: 1, crackShow: 0.7 }, face: [32, 31, 32], scorch: [104, 60, 24], scorchMost: 0.85, faceGlow: 0.25, front: true },
    // (angular lumps, black, greying under ash as they burn down, glowing red-orange in their cracks)
    coal: { block: 9, grain: 1, crack: 1.6, fine: 0.7, fineShow: 0.4, face: [26, 25, 26], faceGlow: 0.3, hot: 0.68, ash: [118, 112, 106], ashShow: 0.5 },
    // (it darkens as it softens, then burns black and blistered, molten orange between its bubbles)
    rubber: { block: 8, grain: 1, crack: 1.4, fine: 0.8, fineShow: 0.3, face: [22, 13, 16], scorch: [70, 14, 34], scorchMost: 0.7, faceGlow: 0.1, hot: 0.62, crackShow: 0.6 },
    // (cubes, as charcoal cracks, under a pale film of ash, glowing hot all over and brightest in the cracks)
    charcoal: { block: 7, grain: 1, crack: 1.3, fine: 0.6, fineShow: 0.35, face: [44, 42, 44], faceGlow: 0.45, hot: 0.8, ash: [138, 132, 126], ashShow: 0.4 }
}; // render/burn-look.js LOOKS
export const FLAME_KINDS = {
    wood: { flame: 1, ember: 0.75, soot: 0.1, sparks: 1 },
    coal: { flame: 0.38, ember: 1.35, soot: 0, sparks: 1.8, glows: true },
    // Charcoal glows hot with hardly a flame and hardly any smoke: its gases are gone
    charcoal: { flame: 0.18, ember: 1.6, soot: 0, sparks: 1.2, glows: true },
    rubber: { flame: 1.15, ember: 0.45, soot: 1, sparks: 0.35 },
    // Paper flares up in tall, bright flames and is soon gone
    paper: { flame: 1.7, ember: 0.3, soot: 0, sparks: 0.7 },
    // Fuels (physics/fuels.js), drawn as small flames: oil and tar sooty, gunpowder fierce, with many sparks
    oil: { flame: 1.1, ember: 0.3, soot: 0.55, sparks: 0.3 },
    tar: { flame: 0.8, ember: 0.5, soot: 1, sparks: 0.2 },
    powder: { flame: 0.75, ember: 0.2, soot: 0, sparks: 3 },
    // Cinders glow as charcoal does, with hardly a flame
    cinder: { flame: 0.15, ember: 1.5, soot: 0, sparks: 0.5, glows: true }
}; // render/fire.js KINDS
export const GAS_LOOK = {
    steam: { rgb: [236, 241, 247], most: 0.8, half: 1.6 },
    smoke: { rgb: [150, 143, 137], most: 0.88, half: 0.45 },
    soot: { rgb: [58, 50, 46], most: 0.94, half: 0.35 },
    fumes: { rgb: [212, 236, 140], most: 0.55, half: 1.4 },
    hydrogen: { rgb: [214, 232, 255], most: 0.16, half: 0.5 }
}; // render/gas.js LOOK
export const LIQUID_LOOKS = {
    water: {
        rim: [186, 230, 253, 0.8], body: [56, 189, 248, 0.5], core: [12, 105, 210, 0.74],
        blob: 2.6, diffuse: 0.45, spec: 0.95, shine: 28
    },
    acid: {
        rim: [217, 249, 157, 0.95], body: [163, 230, 53, 0.82], core: [77, 124, 15, 0.94],
        blob: 2.6, diffuse: 0.4, spec: 0.7, shine: 22, glow: true, bubbles: true,
        // Acid that has taken up metal salts (or been thinned): murky olive, going to a green-brown, a little duller
        murky: { rim: [190, 178, 104, 0.95], body: [118, 106, 40, 0.88], core: [58, 46, 14, 0.96] }
    },
    lava: {
        rim: [110, 22, 18, 0.97], body: [220, 66, 10, 0.98], core: [251, 146, 60, 1],
        blob: 2.5, diffuse: 0.3, spec: 0.35, shine: 14, glow: true, embers: true
    },
    sand: {
        rim: [180, 125, 40, 0.98], body: [234, 179, 8, 1], core: [214, 158, 46, 1],
        blob: 2.0, diffuse: 0.55, spec: 0.08, shine: 8,
        grains: ['rgba(120, 80, 20, 0.55)', 'rgba(254, 243, 199, 0.6)', 'rgba(161, 98, 7, 0.5)']
    },
    // Soft, dull and grey, a little lighter at the edge, with dark and pale flecks (bits of char)
    ash: {
        rim: [214, 211, 209, 0.85], body: [168, 162, 158, 0.95], core: [120, 113, 108, 1],
        blob: 2.2, diffuse: 0.5, spec: 0.03, shine: 6, fades: true,
        grains: ['rgba(41, 37, 36, 0.5)', 'rgba(245, 245, 244, 0.55)', 'rgba(87, 83, 78, 0.45)']
    },
    // Molten glass (physics/glassworks.js), drawn by how hot it is: hot, a glowing orange you can half see through,
    // glossy, with a bright yellow edge (lava's is dark)...
    moltenGlass: {
        rim: [255, 214, 130, 0.85], body: [251, 130, 35, 0.7], core: [255, 176, 60, 0.9],
        blob: 2.5, diffuse: 0.3, spec: 0.7, shine: 30, glow: true
    },
    // ...and cooling, clearer, a pale glassy edge round a deeper amber, glowing less, on its way to the clear glass
    // it sets into (a bead glows dull red until it cools: render/materials.js)
    moltenGlassCool: {
        rim: [224, 242, 254, 0.75], body: [253, 186, 116, 0.24], core: [254, 215, 170, 0.3],
        blob: 2.5, diffuse: 0.35, spec: 0.95, shine: 34, glow: true
    },
    // What acid leaves: dull grey-green, gritty, with dark and pale flecks
    slag: {
        rim: [150, 163, 128, 0.95], body: [112, 126, 94, 1], core: [82, 94, 70, 1],
        blob: 2.0, diffuse: 0.55, spec: 0.06, shine: 8,
        grains: ['rgba(40, 48, 32, 0.55)', 'rgba(214, 224, 190, 0.5)', 'rgba(96, 112, 64, 0.5)']
    },
    // Fuels (physics/fuels.js). Oil: golden, see-through and glossy
    oil: {
        rim: [253, 224, 71, 0.7], body: [234, 179, 8, 0.5], core: [161, 98, 7, 0.72],
        blob: 2.6, diffuse: 0.4, spec: 1, shine: 34
    },
    // Tar: black, thick and wet-looking
    tar: {
        rim: [63, 63, 70, 0.97], body: [28, 25, 23, 1], core: [10, 10, 12, 1],
        blob: 2.3, diffuse: 0.5, spec: 0.85, shine: 30
    },
    // Cinders (physics/burning.js): glowing grit of charcoal, orange to yellow inside a dark crust, with black flecks
    // of char and bright ones where it glows hottest
    cinder: {
        rim: [87, 22, 10, 0.95], body: [214, 72, 14, 1], core: [253, 160, 50, 1],
        blob: 2.0, diffuse: 0.5, spec: 0.1, shine: 8, glow: true,
        grains: ['rgba(28, 25, 23, 0.7)', 'rgba(254, 240, 138, 0.75)', 'rgba(41, 37, 36, 0.55)']
    },
    // Gunpowder: dark grey grains, matte, with flecks; wet grains darker (wetGrain)
    powder: {
        rim: [82, 82, 91, 0.97], body: [52, 52, 58, 1], core: [32, 32, 36, 1],
        blob: 2.0, diffuse: 0.55, spec: 0.06, shine: 8,
        grains: ['rgba(161, 161, 170, 0.5)', 'rgba(9, 9, 11, 0.6)', 'rgba(113, 113, 122, 0.45)'], wetGrain: 'rgba(30, 58, 138, 0.75)'
    }
}; // render/liquid-looks.js LOOKS
export const GL_LAYERS = ['sand', 'lava', 'acid', 'water', 'ash', 'moltenGlass', 'moltenGlassCool', 'slag', 'oil', 'tar', 'powder', 'cinder']; // render/liquid-looks.js GL_LAYERS
export const POUR_KINDS = {
    water: { hz: 1100, q: 1.4, burble: 0.35, plink: [650, 1500], plinks: 1, gain: 1 },
    acid: { hz: 1500, q: 1.6, burble: 0.4, plink: [900, 1900], plinks: 0.8, gain: 1, fizz: 0.45 },
    oil: { hz: 520, q: 2.2, burble: 0.25, plink: [330, 700], plinks: 0.4, gain: 1.25 },
    lava: { hz: 210, q: 1.1, burble: 0.3, plink: [110, 240], plinks: 0.3, gain: 7, plinkGain: 2.5 },
    sand: { grains: 2600, loud: 1 },
    powder: { grains: 3200, loud: 0.75 },
    ash: { grains: 4200, loud: 1.6 } // (still the softest: its hiss is high and thin)
}; // audio/pour-sound.js KINDS
export const WOODY = { wood: 1, charcoal: 1, coal: 2 }; // audio/fire-sound.js WOODY
export const DISPENSER_KINDS = ['water', 'sand', 'acid', 'lava', 'ash', 'oil', 'powder']; // toys/dispensers.js DISPENSER_KINDS
export const GRAINY = ['sand', 'ash', 'powder']; // toys/dispensers.js GRAINY
export const FOOD_WORDS = { plain: 'plain things', tnt: 'TNT', moltenGlass: 'molten glass', powder: 'gunpowder' }; // challenges/feeding.js FOOD_WORDS
export const FOOD_CASE = { moltenglass: 'moltenGlass' }; // challenges/feeding.js FOOD_CASE

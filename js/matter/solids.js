// The solids: every material a body can be made of, and plain (a body with no material). Each kind is defined
// once here; what each property means is in schema.js. The first part of each (to "Beside MATERIALS") is what
// MATERIALS[name] holds (physics/materials.js), in its order; the rest is what the other tables said about it.
// Their order is the registry's: the material chips, the editor's lists and every list of kinds come in it.
import { CHARS, FLAKES, GLOWS, MELTS } from './cell-rules.js';

export const SOLIDS = {
    wood: {
        phase: 'solid',
        conducts: 0, // dry wood doesn't (wet, it does by its water: docs/electricity.md)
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
        acid: 0.1, soaks: true,
        // Beside MATERIALS
        charChecks: true,
        lavaTakes: 4,
        painter: 'grain',
        madeAsCrate: true,
        crackPattern: 'checks',
        acidEats: { eats: 100, fumes: 1, slag: 0.5, blackens: true },
        smokes: { gas: 'smoke', rate: 1 },
        cellRules: CHARS,
        skinBurns: true,
        blastStops: 0.4, blastHolds: 0.21,
        breakStyle: { pattern: 'grain', seg: 3, amp: 1.2, teeth: 0.45, smooth: false },
        breakDebris: [['#d97706', 10, 'spark'], ['#78350f', 8, 'bit'], ['rgba(214,211,209,0.35)', 3, 'puff']],
        breakNotes: ['D3', 'A3'],
        crackFlash: '#fde68a',
        // (it chars ahead of its fire as the heat soaks in, charIn [from, to, most], and its whole face chars the longer it
        // burns, faceChar: the most black, as the flames on its face would in the round, so it reads as one burning log)
        burnLook: { block: 11, grain: 1.7, crack: 2.2, fine: 0.8, fineShow: 0.45, face: [24, 21, 20], scorch: [92, 46, 14], scorchMost: 0.8, faceGlow: 0.16, charIn: [0.35, 0.9, 0.78], faceChar: 0.82 },
        flameLook: { flame: 1, ember: 0.75, soot: 0.1, sparks: 1 },
        firePops: 1
    },
    paper: {
        phase: 'solid',
        conducts: 0,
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
        acid: 0.5, soaks: true,
        // Beside MATERIALS
        stackOfSheets: true, ridesPlume: true, tearsCharred: true,
        lavaTakes: 4,
        painter: 'ruled',
        crackPattern: 'edge',
        acidEats: { eats: 100, fumes: 1, slag: 0.3, blackens: true },
        cellRules: FLAKES,
        blastStops: 0.03, blastHolds: 0.11,
        breakStyle: { pattern: 'tear', tears: 2, seg: 2.5, amp: 1.4, teeth: 0.35, smooth: true }, // soft, with frayed fibres
        breakDebris: [['#f3ecd8', 8, 'bit'], ['#d6d3d1', 4, 'bit']],
        breakNotes: ['E4', 'B4'],
        crackFlash: '#ffffff',
        // (thin flakes along its sheets, grey-black: burnt paper keeps a sheen; it scorches tan to brown)
        burnLook: { layers: { along: 240, across: 60, sheets: 20, width: 0.7, show: 0.85, block: 30, crack: 1, crackShow: 0.7 }, face: [32, 31, 32], scorch: [104, 60, 24], scorchMost: 0.85, faceGlow: 0.25, front: true },
        // (it flares up in tall, bright flames and is soon gone)
        flameLook: { flame: 1.7, ember: 0.3, soot: 0, sparks: 0.7 }
    },
    metal: {
        phase: 'solid',
        conducts: 1, // the conductor: every other value is against it
        blowsAt: 1, // a thin wire melts through at about 1,000 °C (copper melts at 1,085)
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
        acid: 0.06, // (slow enough to watch it eat in: physics/etch-shape.js wears it where it is wet)
        // Beside MATERIALS
        lavaTakes: 8,
        painter: 'sheen',
        struck: 'rings',
        magnetic: true,
        incandescent: true,
        acidEats: { eats: 30, hydrogen: true, slag: 0.3, etches: true }, // (metal salts; it is eaten spot by spot: etch.js)
        blastStops: 0.8, blastCloses: true, blastHolds: 1.8,
        breakStyle: { pattern: 'tear', tears: 1, seg: 2.5, amp: 1.6, teeth: 0.1, smooth: false },
        breakDebris: [['#fde047', 12, 'spark'], ['#fb923c', 10, 'spark'], ['#e2e8f0', 4, 'bit']],
        breakNotes: ['A4', 'E5'],
        crackFlash: '#fdba74',
        wellStretch: 1.3
    },
    coal: {
        phase: 'solid',
        conducts: 0,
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
        acid: 0.005, warmAfterWater: 0.45,
        // Beside MATERIALS
        neverSleeps: true, quenchCracks: true, crumbsOfItself: true,
        lavaTakes: 1,
        painter: 'speckled',
        holeMeal: 'stokes',
        crackPattern: 'fissures',
        emberCracks: true,
        acidEats: { eats: 100, fumes: 0.8, slag: 0.8 },
        smokes: { gas: 'smoke', rate: 0.12 },
        // (each cell burns about three times as fast as its whole-body burnTime says, as wood was sped up, so a big lump
        // visibly burns down: 2026-12-14)
        cellRules: GLOWS,
        skinBurns: true,
        blastStops: 0.5, blastHolds: 0.31,
        breakStyle: { pattern: 'cells', cell: 14, seg: 4, amp: 3, teeth: 0.1, smooth: true },
        breakDebris: [['rgba(28,25,23,0.6)', 9, 'puff'], ['#1c1917', 8, 'bit'], ['#fb923c', 6, 'ember']],
        breakNotes: ['C3', 'G3'],
        crackFlash: '#fb923c',
        // (angular lumps, black, greying under ash as they burn down, glowing red-orange in their cracks)
        burnLook: { block: 9, grain: 1, crack: 1.6, fine: 0.7, fineShow: 0.4, face: [26, 25, 26], faceGlow: 0.3, hot: 0.68, ash: [118, 112, 106], ashShow: 0.5 },
        flameLook: { flame: 0.38, ember: 1.35, soot: 0, sparks: 1.8, glows: true },
        firePops: 2 // (it pops higher and sharper)
    },
    charcoal: {
        phase: 'solid',
        conducts: 0.02, // a little: it is carbon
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
        acid: 0.003,
        // Beside MATERIALS
        allChar: true,
        lavaTakes: 4,
        painter: 'checks',
        emberCracks: true,
        acidEats: { eats: 100, fumes: 0.6, slag: 0.4 },
        smokes: { gas: 'smoke', rate: 0.04 },
        cellRules: CHARS,
        skinBurns: true,
        blastStops: 0.2, blastHolds: 0.077,
        breakStyle: { pattern: 'cells', cell: 12, seg: 3, amp: 1.6, teeth: 0.2, smooth: false }, // crumbly, in cubes
        breakDebris: [['rgba(120,113,108,0.45)', 8, 'puff'], ['#27272a', 6, 'bit'], ['#f97316', 7, 'ember']],
        breakNotes: ['E3', 'B3'],
        crackFlash: '#fdba74',
        // (cubes, as charcoal cracks, under a pale film of ash, glowing hot all over and brightest in the cracks)
        burnLook: { block: 7, grain: 1, crack: 1.3, fine: 0.6, fineShow: 0.35, face: [44, 42, 44], faceGlow: 0.45, hot: 0.8, ash: [138, 132, 126], ashShow: 0.4 },
        // (it glows hot with hardly a flame and hardly any smoke: its gases are gone)
        flameLook: { flame: 0.18, ember: 1.6, soot: 0, sparks: 1.2, glows: true },
        firePops: 1
    },
    ice: {
        phase: 'solid',
        conducts: 0,
        tidal: 15,
        hint: 'Slippery and floats. Melts into water near heat, or in acid; a hard hit cracks it.',
        label: 'Ice', emoji: '🧊', color: '#a5f3fc', density: 0.63, friction: 0.02, frictionStatic: 0.02, // (0.9 of
        // water's, as real ice)
        restitution: 0.05, conduct: 0.3, specificHeat: 2.1, absorbs: 0.9,
        melts: 0.05, // (licence: it keeps in a warm room, and melts on anything hot, as on a pan over a fire)
        acid: 0.4, brittle: 15,
        // Beside MATERIALS
        groundHolds: true,
        lavaTakes: 1,
        painter: 'frost',
        holeMeal: 'chills',
        seeThrough: { shape: 0.55, stroke: 0.6, edgeWidth: 1.4, edgeColor: 'rgba(255,255,255,0.75)' },
        acidEats: { eats: 150 }, // (it melts into water: fluids.js)
        blastStops: 0.3, blastHolds: 0.0625,
        breakStyle: { pattern: 'cells', cell: 22, seg: 7, amp: 3, teeth: 0.15, smooth: false },
        breakDebris: [['#ffffff', 10, 'bit'], ['rgba(224,242,254,0.6)', 7, 'puff']],
        breakNotes: ['F5', 'C6'],
        crackFlash: '#ffffff',
        wellStretch: 0.6
    },
    glass: {
        phase: 'solid',
        conducts: 0,
        tidal: 20,
        hint: "Shatters when something heavy or fast hits it. Acid can't eat it; lava melts it.",
        label: 'Glass', emoji: '🔷', color: '#bae6fd', density: 1.2, friction: 0.2, restitution: 0.15,
        conduct: 0.1, specificHeat: 0.84, absorbs: 0.8, brittle: 37, acid: 0,
        softens: 0.7, // it softens and glows from about 700 °C...
        meltsAt: 0.85, // ...flows from about 850 °C and runs freely at 1,000: in lava, or a strong fire
        // Beside MATERIALS
        acidProof: true, sharpShards: true,
        lavaTakes: 1,
        painter: 'panes',
        seeThrough: { shape: 0.16, stroke: 0.35, edgeWidth: 1.6, edgeColor: 'rgba(224,242,254,0.9)' },
        blastStops: 0.2, blastHolds: 0.04,
        breakStyle: { pattern: 'radial', seg: 10, amp: 2.2, teeth: 0, smooth: false },
        breakDebris: [['#e0f2fe', 10, 'spark'], ['#ffffff', 8, 'bit'], ['#7dd3fc', 6, 'bit']],
        breakNotes: ['E6', 'B5'],
        crackFlash: '#e0f2fe',
        wellStretch: 0.4
    },
    rubber: {
        phase: 'solid',
        conducts: 0, // the insulator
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
        acid: 0.005, smoke: '#18181b',
        // Beside MATERIALS
        cellFire: true, dripsTar: true,
        lavaTakes: 4,
        painter: 'matte',
        struck: 'bounces',
        fireCrackles: 0.3, // (it roars and spits less than wood)
        acidEats: { eats: 100, fumes: 1.2, slag: 0.6 },
        smokes: { gas: 'soot', rate: 2 }, // (black smoke)
        // (it doesn't char: a cell burnt out melts away in a moment, into the tar it dripped as it burnt, and its flames
        // lick on fast: a rubber fire runs over it)
        cellRules: MELTS,
        blastStops: 0.9, blastCloses: true, blastHolds: Infinity,
        breakStyle: { pattern: 'tear', tears: 1, seg: 5, amp: 1.8, teeth: 0, smooth: true },
        breakDebris: [['#db2777', 8, 'bit'], ['rgba(24,24,27,0.4)', 3, 'puff']],
        breakNotes: ['G3', 'C4'],
        crackFlash: '#f9a8d4',
        wellStretch: 2,
        // (it darkens as it softens, then burns black and blistered, molten orange between its bubbles)
        burnLook: { block: 8, grain: 1, crack: 1.4, fine: 0.8, fineShow: 0.3, face: [22, 13, 16], scorch: [70, 14, 34], scorchMost: 0.7, faceGlow: 0.1, hot: 0.62, crackShow: 0.6 },
        flameLook: { flame: 1.15, ember: 0.45, soot: 1, sparks: 0.35 }
    },
    stone: {
        phase: 'solid',
        conducts: 0,
        tidal: 11,
        hint: 'Heavy and tough: acid and lava barely touch it, and it never burns. Slow to heat, and a big stone stays hot a long time; hot, water cracks it apart.',
        label: 'Stone', emoji: '🪨', color: '#78716c', density: 2.4, friction: 0.8, restitution: 0.05,
        conduct: 0.15, specificHeat: 0.8, absorbs: 0.85, acid: 0,
        shock: 0.35, // hotter than about 350 °C, water cracks it: miners split rock with fire and water
        // Beside MATERIALS
        acidProof: true,
        lavaTakes: 1,
        painter: 'flecks',
        blastStops: 0.7, blastCloses: true, blastHolds: 0.3,
        breakStyle: { pattern: 'cells', cell: 19, seg: 5, amp: 3.5, teeth: 0, smooth: true },
        breakDebris: [['rgba(168,162,158,0.5)', 9, 'puff'], ['#78716c', 10, 'bit'], ['#d6d3d1', 5, 'bit']],
        breakNotes: ['G2', 'D3'],
        crackFlash: '#f5f5f4',
        wellStretch: 0.5
    },
    tnt: {
        phase: 'solid',
        conducts: 0,
        tidal: 9,
        hint: 'Heat lights the fuse, a hard knock sets it off. Water puts the fuse out. The blast is a wave: what it overpowers breaks its own way, what hides behind something solid is spared, and boxed in, it blows out of the open side.',
        label: 'TNT', emoji: '🧨', color: '#dc2626', density: 0.7, friction: 0.6, restitution: 0.1,
        conduct: 0.04, specificHeat: 1, absorbs: 0.85, ignite: 0.3, fuse: 72, explodeImpact: 75, acid: 0.1, soaks: true,
        // Beside MATERIALS
        neverSleeps: true, setOffByBlast: true,
        lavaTakes: 4,
        painter: 'band',
        holeMeal: 'burps',
        foodWord: 'TNT',
        acidEats: { eats: 100, fumes: 1.4, slag: 0.5 },
        blastStops: 0.4, blastHolds: Infinity,
        breakStyle: { pattern: 'grain', seg: 3, amp: 1.2, teeth: 0.45, smooth: false },
        breakDebris: [['#d97706', 8, 'spark'], ['#dc2626', 6, 'bit']],
        breakNotes: ['D3', 'A3'],
        crackFlash: '#fde68a'
    },
    balloon: {
        phase: 'solid',
        conducts: 0,
        tidal: 0,
        hint: 'Floats up and lifts what it is tied to. Pops easily: heat, sharp things, a blast or a little acid.',
        label: 'Balloon', emoji: '🎈', color: '#f472b6', density: 0.12, friction: 0.3, restitution: 0.6,
        frictionAir: 0.03, conduct: 0.03, specificHeat: 1, absorbs: 0.7, lift: 0.7, pops: 0.2, acid: 0.1,
        // Beside MATERIALS
        variedColors: true,
        lavaTakes: 1,
        painter: 'gloss',
        struck: 'pops',
        knotted: true,
        acidEats: { eats: 100, fumes: 0.6, slag: 0.1 },
        noCells: true, // (TNT holds cells: its fuse lights by its hottest, stage 5a; ice melts by cells, 5c; glass softens
        // and melts by them, 5e)
        blastStops: 0, blastHolds: Infinity,
        breakStyle: { pattern: 'tear', tears: 1, seg: 5, amp: 1.8, teeth: 0, smooth: true },
        breakDebris: [['#ffffff', 6, 'bit']],
        breakNotes: ['A5', 'E6'],
        wellStretch: 1.6
    },
    // A body with no material (a plain shape, a crate, a wall): what acid, breaking and the holes' challenges say
    // about it
    plain: {
        phase: 'plain',
        conducts: 0, // a body with no material insulates
        foodWord: 'plain things',
        acidEats: { eats: 450, fumes: 1, slag: 0.7 },
        breakStyle: { pattern: 'cells', cell: 20, seg: 5, amp: 2.4, teeth: 0.1, smooth: false },
        breakDebris: [['#ffffff', 6, 'spark'], [null, 10, 'bit']],
        breakNotes: ['C4', 'G4']
    }
};

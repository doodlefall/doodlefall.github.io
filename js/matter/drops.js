// The drops: the liquids, sand and the grains the brush pours or the game makes (fluids.js), as drops or grains.
// Each kind is defined once here; what each property means is in schema.js. The first part of each (to "Beside
// FLUID_TYPES") is what FLUID_TYPES[name] holds (physics/fluids.js), in its order; the rest is what the other tables
// said about it. Their order is the registry's: the brush, the dispensers and the editor's lists come in it.

export const DROPS = {
    water: {
        phase: 'drop',
        conducts: 0.05, // a little, as tap water does: enough to carry a current, not to be a wire
        label: 'Water', emoji: '💧', color: '#38bdf8', count: 3, radius: 0.3, restitution: 0.15, friction: 0.002, frictionStatic: 0, density: 0.7, frictionAir: 0.008,
        // Beside FLUID_TYPES
        hint: 'Puts fires out and soaks wood. Floats wood and ice.',
        holeBoils: 1.4,
        dispensed: true,
        brush: { label: 'Water Flow' },
        pourSound: { hz: 1100, q: 1.4, burble: 0.35, plink: [650, 1500], plinks: 1, gain: 1 },
        liquidLook: {
            rim: [186, 230, 253, 0.8], body: [56, 189, 248, 0.5], core: [12, 105, 210, 0.74],
            blob: 2.6, diffuse: 0.45, spec: 0.95, shine: 28
        },
        glLayer: 3,
        holeMeal: 'cools'
    },
    sand: {
        phase: 'drop',
        conducts: 0,
        ownTick: 'sandMelts',
        label: 'Sand', emoji: '⏳', color: '#fbbf24', count: 4, radius: 0.26, restitution: 0.05, friction: 0.75, frictionStatic: 0.9, density: 1.6, frictionAir: 0.008,
        // Beside FLUID_TYPES
        hint: 'Heavy grains that pile up. Smothers fire.',
        dispensed: true, pouredAsGrains: true,
        brush: { label: 'Heavy Sand' },
        pourSound: { grains: 2600, loud: 1 },
        liquidLook: {
            rim: [180, 125, 40, 0.98], body: [234, 179, 8, 1], core: [214, 158, 46, 1],
            blob: 2.0, diffuse: 0.55, spec: 0.08, shine: 8,
            grains: ['rgba(120, 80, 20, 0.55)', 'rgba(254, 243, 199, 0.6)', 'rgba(161, 98, 7, 0.5)']
        },
        glLayer: 0,
        holeMeal: 'smothers',
        skipsWhirl: true
    },
    acid: {
        phase: 'drop',
        conducts: 0.3, // an electrolyte: well
        label: 'Acid', emoji: '🧪', color: '#a3e635', count: 3, radius: 0.3, restitution: 0.1, friction: 0.002, frictionStatic: 0, density: 0.8, frictionAir: 0.008, alwaysAwake: true, corrosion: 1,
        // Beside FLUID_TYPES
        acidic: true,
        splashSparks: ['#d9f99d', '#a3e635'],
        hint: 'Runny. Eats metal fastest, fizzing hydrogen; paper, ice and balloons quickly; wood slowly, charring it black; coal and rubber hardly at all; glass and stone not at all. Sets gunpowder off after a second of fizzing. Each drop is used up by what it eats; water thins it and ash neutralises it.',
        holeBoils: 0.4,
        dispensed: true,
        brush: { label: 'Acid', title: 'Runny, and dissolves whatever it touches' },
        pourSound: { hz: 1500, q: 1.6, burble: 0.4, plink: [900, 1900], plinks: 0.8, gain: 1, fizz: 0.45 },
        liquidLook: {
            rim: [217, 249, 157, 0.95], body: [163, 230, 53, 0.82], core: [77, 124, 15, 0.94],
            blob: 2.6, diffuse: 0.4, spec: 0.7, shine: 22, glow: true, bubbles: true,
            // Acid that has taken up metal salts (or been thinned): murky olive, going to a green-brown, a little duller
            murky: { rim: [190, 178, 104, 0.95], body: [118, 106, 40, 0.88], core: [58, 46, 14, 0.96] }
        },
        glLayer: 2,
        underGlow: true,
        tankLook: { bubbleColor: 'rgba(247,254,231,0.75)' }
    },
    lava: {
        phase: 'drop',
        conducts: 0.1, // molten rock: some
        ownTick: 'lavaCools',
        label: 'Lava', emoji: '🌋', color: '#f97316', count: 3, radius: 0.34, restitution: 0, friction: 0.35, frictionStatic: 0.5, density: 1.8, frictionAir: 0.04, alwaysAwake: true, corrosion: 1.7,
        // Beside FLUID_TYPES
        heatsMaterials: true, spentBySplash: true, lightsHydrogen: true,
        splashSparks: ['#fdba74', '#fde047'],
        hint: 'Thick and heavy. Melts what it touches and sets wood alight. A splash cools to stone in the open, a pool stays molten; water or acid turns it to stone at once.',
        dispensed: true,
        brush: { label: 'Lava', title: 'Thick, heavy, and melts things fast' },
        pourSound: { hz: 210, q: 1.1, burble: 0.3, plink: [110, 240], plinks: 0.3, gain: 7, plinkGain: 2.5 },
        liquidLook: {
            rim: [110, 22, 18, 0.97], body: [220, 66, 10, 0.98], core: [251, 146, 60, 1],
            blob: 2.5, diffuse: 0.3, spec: 0.35, shine: 14, glow: true, embers: true
        },
        glLayer: 1,
        holeMeal: 'heats',
        hotInWhirl: true,
        underGlow: true,
        tankLook: { glows: true, ripple: 'rgba(254,215,170,0.8)', crust: true }
    },
    // What fires leave (physics/burning.js), and the brush paints: fine, light and grey. It drifts down slowly (thick
    // air for its weight: about 100 px a second at most), settles in drifts (it grips), and a fire's own rides its
    // plume and fades slowly. A thick layer smothers a fire a little.
    ash: {
        phase: 'drop',
        conducts: 0,
        ownTick: 'ashAges',
        label: 'Ash', emoji: '🌫️', color: '#a8a29e', count: 4, radius: 0.2, restitution: 0.02, friction: 0.6, frictionStatic: 0.8, density: 0.5, frictionAir: 0.15,
        // Beside FLUID_TYPES
        hint: 'Light and grey: drifts down slowly and settles in drifts. A thick layer smothers a fire a little.',
        dispensed: true, pouredAsGrains: true,
        brush: { label: 'Ash', title: 'Light and grey: drifts down slowly and settles in drifts' },
        pourSound: { grains: 4200, loud: 1.6 }, // (still the softest: its hiss is high and thin)
        // Soft, dull and grey, a little lighter at the edge, with dark and pale flecks (bits of char)
        liquidLook: {
            rim: [214, 211, 209, 0.85], body: [168, 162, 158, 0.95], core: [120, 113, 108, 1],
            blob: 2.2, diffuse: 0.5, spec: 0.03, shine: 6, fades: true,
            grains: ['rgba(41, 37, 36, 0.5)', 'rgba(245, 245, 244, 0.55)', 'rgba(87, 83, 78, 0.45)']
        },
        glLayer: 4
    },
    // What sand and glass melt into in lava (physics/glassworks.js): thick (it drags and doesn't bounce), and
    // lighter than lava, so it floats on a pool of it. It sets into glass beads as it cools. Not on the brush.
    moltenGlass: {
        phase: 'drop',
        conducts: 0.05, // a little: hot glass's ions move (cold glass doesn't)
        ownTick: 'glassSets',
        label: 'Molten glass', emoji: '🔶', color: '#fdba74', count: 3, radius: 0.3, restitution: 0, friction: 0.15, frictionStatic: 0.2, density: 1.5, frictionAir: 0.06, alwaysAwake: true,
        // Beside FLUID_TYPES
        foodWord: 'molten glass',
        // Molten glass (physics/glassworks.js), drawn by how hot it is: hot, a glowing orange you can half see through,
        // glossy, with a bright yellow edge (lava's is dark)...
        liquidLook: {
            rim: [255, 214, 130, 0.85], body: [251, 130, 35, 0.7], core: [255, 176, 60, 0.9],
            blob: 2.5, diffuse: 0.3, spec: 0.7, shine: 30, glow: true
        },
        // ...and cooling, clearer, a pale glassy edge round a deeper amber, glowing less, on its way to the clear glass
        // it sets into (a bead glows dull red until it cools: render/materials.js)
        coolLook: {
            rim: [224, 242, 254, 0.75], body: [253, 186, 116, 0.24], core: [254, 215, 170, 0.3],
            blob: 2.5, diffuse: 0.35, spec: 0.95, shine: 34, glow: true
        },
        coolGlLayer: 6,
        glLayer: 5
    },
    // What acid leaves of what it eats (physics/acid.js): grey-green grains that settle like sand and stay
    slag: {
        phase: 'drop',
        conducts: 0,
        label: 'Slag', emoji: '🟫', color: '#7d8b6a', count: 4, radius: 0.23, restitution: 0.05, friction: 0.7, frictionStatic: 0.85, density: 1.4, frictionAir: 0.008,
        // Beside FLUID_TYPES
        // What acid leaves: dull grey-green, gritty, with dark and pale flecks
        liquidLook: {
            rim: [150, 163, 128, 0.95], body: [112, 126, 94, 1], core: [82, 94, 70, 1],
            blob: 2.0, diffuse: 0.55, spec: 0.06, shine: 8,
            grains: ['rgba(40, 48, 32, 0.55)', 'rgba(214, 224, 190, 0.5)', 'rgba(96, 112, 64, 0.5)']
        },
        glLayer: 7
    },
    // Fuels (physics/fuels.js): they heat, cook, light, burn down and go out, drop by drop. Oil is lighter than water
    // and slippery; tar, what burning rubber melts into, is thick and sticky (and kept awake: it holds on to what it
    // touches); gunpowder pours like sand.
    oil: {
        phase: 'drop',
        conducts: 0,
        label: 'Oil', emoji: '🛢️', color: '#ca8a04', count: 3, radius: 0.3, restitution: 0.05, friction: 0.001, frictionStatic: 0, density: 0.55, frictionAir: 0.01, fuel: true,
        // Beside FLUID_TYPES
        hint: 'Slippery, and floats on water. Lights from a flame and burns on top of water for half a minute. Water on burning oil makes it spit and spread; sand smothers it.',
        unlitCools: 0.6,
        smokes: { gas: 'soot', rate: 1.2 }, // (sooty)
        dispensed: true,
        brush: { label: 'Oil', title: 'Slippery, floats on water, and burns' },
        burns: {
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
        // Fuels (physics/fuels.js), drawn as small flames: oil and tar sooty, gunpowder fierce, with many sparks
        flameLook: { flame: 1.1, ember: 0.3, soot: 0.55, sparks: 0.3 },
        pourSound: { hz: 520, q: 2.2, burble: 0.25, plink: [330, 700], plinks: 0.4, gain: 1.25 },
        // Fuels (physics/fuels.js). Oil: golden, see-through and glossy
        liquidLook: {
            rim: [253, 224, 71, 0.7], body: [234, 179, 8, 0.5], core: [161, 98, 7, 0.72],
            blob: 2.6, diffuse: 0.4, spec: 1, shine: 34
        },
        glLayer: 8,
        tankLook: { bubbles: 2, bubbleSpeed: 0.25 }
    },
    tar: {
        phase: 'drop',
        conducts: 0,
        label: 'Tar', emoji: '🌑', color: '#18181b', count: 2, radius: 0.26, restitution: 0, friction: 0.9, frictionStatic: 1, density: 1.1, frictionAir: 0.02, fuel: true, alwaysAwake: true,
        // Beside FLUID_TYPES
        sticky: true,
        unlitCools: 0.25, // (it stays runny a while)
        smokes: { gas: 'soot', rate: 2 },
        burns: {
            ignite: 0.35, // as the rubber it came from
            cook: 0.2,
            burnTime: 7, // a drip burns a few seconds where it lands
            burnHeat: 1.1,
            spread: 5,
            takes: 1,
            flames: 1,
            smothers: 2
        },
        flameLook: { flame: 0.8, ember: 0.5, soot: 1, sparks: 0.2 },
        // Tar: black, thick and wet-looking
        liquidLook: {
            rim: [63, 63, 70, 0.97], body: [28, 25, 23, 1], core: [10, 10, 12, 1],
            blob: 2.3, diffuse: 0.5, spec: 0.85, shine: 30
        },
        glLayer: 9
    },
    powder: {
        phase: 'drop',
        conducts: 0,
        label: 'Gunpowder', emoji: '💥', color: '#3f3f46', count: 4, radius: 0.26, restitution: 0.05, friction: 0.7, frictionStatic: 0.85, density: 1.2, frictionAir: 0.008, fuel: true,
        // Beside FLUID_TYPES
        hint: 'Pours like sand. Lit, a trail burns along like a fuse and a heap erupts in a fountain of burning grains and a fireball; packed in a closed box it bangs. Acid fizzes on it and sets it off. Wet, it won\'t light.',
        foodWord: 'gunpowder',
        unlitCools: 0.6,
        smokes: { gas: 'smoke', rate: 1.5 }, // (a puff of white-grey smoke)
        dispensed: true, pouredAsGrains: true,
        brush: { label: 'Gunpowder', title: 'Pours like sand: a fuse you can pour' },
        burns: {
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
        flameLook: { flame: 0.75, ember: 0.2, soot: 0, sparks: 3 },
        pourSound: { grains: 3200, loud: 0.75 },
        // Gunpowder: dark grey grains, matte, with flecks; wet grains darker (wetGrain)
        liquidLook: {
            rim: [82, 82, 91, 0.97], body: [52, 52, 58, 1], core: [32, 32, 36, 1],
            blob: 2.0, diffuse: 0.55, spec: 0.06, shine: 8,
            grains: ['rgba(161, 161, 170, 0.5)', 'rgba(9, 9, 11, 0.6)', 'rgba(113, 113, 122, 0.45)'], wetGrain: 'rgba(30, 58, 138, 0.75)'
        },
        glLayer: 10
    },
    // Cinders: glowing grit of charcoal that burnt wood crumbles into when it is knocked, and the crumbs too small
    // to be embers (physics/burning.js). Light (charcoal is), gritty, and it heaps; it glows a while and turns to
    // ash. A fuel, so it burns by fuels.js's model, hundreds at a time. Not on the brush.
    cinder: {
        phase: 'drop',
        conducts: 0,
        label: 'Cinders', emoji: '🔥', color: '#ea580c', count: 3, radius: 0.2, restitution: 0.05, friction: 0.65, frictionStatic: 0.85, density: 0.45, frictionAir: 0.02, fuel: true,
        // Beside FLUID_TYPES
        unlitCools: 0.8,
        // Cinders (glowing grit of charcoal: burning.js) are made burning. They glow hot with hardly a flame, a few
        // seconds each in the open and longer in a heap (what lies under other grit smoulders), then turn to ash; water
        // or a covering of sand or ash puts one out for good: it is ash then (cinderToAsh), too small to light again.
        burns: {
            ignite: 0.3,
            cook: 0.1,
            burnTime: 22, // a cinder of 2.5 px glows about 8 s in the open, a heap's twice that
            burnHeat: 1.1, // as hot as charcoal
            spread: 2, // a bed of it keeps its own glow going
            takes: 1,
            flames: 0.35, // little flame for its size
            smothers: 1,
            sparks: true
        },
        // Cinders glow as charcoal does, with hardly a flame
        flameLook: { flame: 0.15, ember: 1.5, soot: 0, sparks: 0.5, glows: true },
        // Cinders (physics/burning.js): glowing grit of charcoal, orange to yellow inside a dark crust, with black flecks
        // of char and bright ones where it glows hottest
        liquidLook: {
            rim: [87, 22, 10, 0.95], body: [214, 72, 14, 1], core: [253, 160, 50, 1],
            blob: 2.0, diffuse: 0.5, spec: 0.1, shine: 8, glow: true,
            grains: ['rgba(28, 25, 23, 0.7)', 'rgba(254, 240, 138, 0.75)', 'rgba(41, 37, 36, 0.55)']
        },
        glLayer: 11
    }
};

// Every property a kind of matter may have, declared once (docs/material-framework.md, stage 1): the phases it
// belongs to, its type, the phases that must give it, and the phases whose main record holds it (a solid's record is
// what MATERIALS[name] was, a drop's what FLUID_TYPES[name] was). registry.js checks every kind against this at
// start-up: a property not declared here, or given for a phase it isn't declared for, a missing required one or a
// value of the wrong type stops the game with the kind and the property named.
//
// Phases: solid (a body of a material), plain (a body with no material), drop (a drop or grain of a liquid or sand:
// fluids.js) and gas (the gas field: physics/gas.js). Heats are temperatures: 0 is the room, 1 about 1,000 °C.
// Impact energy is 1/2 x mass x speed², with the speed along the contact (materialImpact): the golden ball (mass
// 1.5) at 7 px a step carries 37, a 40x40 metal block (mass 10) the same at 2.7 px a step.

const S = 'solid';
const D = 'drop';
const SD = 'solid drop';

// p(type, phases, means, extra): extra.required and extra.record are phase lists too
function p(type, phases, means, extra = {}) {
    return { type, phases, means, required: extra.required || '', record: extra.record || '', ...(extra.oneOf ? { oneOf: extra.oneOf } : {}) };
}

export const PROPERTIES = {
    phase: p('string', 'solid plain drop gas', 'what it is: solid, plain, drop or gas', { required: 'solid plain drop gas' }),

    // ---- What it is -------------------------------------------------------------------------------------------
    label: p('string', SD, 'its name in the game', { required: SD, record: SD }),
    emoji: p('string', SD, 'its picture on buttons and in lists', { required: SD, record: SD }),
    color: p('string', SD, 'its colour', { required: SD, record: SD }),
    hint: p('string', SD, "what the game says about it: under a material's chip, or the brush's button for a drop (only the ones the brush pours have one)", { required: S, record: S }),
    foodWord: p('string', 'solid plain drop', 'how a black hole challenge names it in its goal, where that is not its name in small letters (challenges/feeding.js)'),

    // ---- How it moves -----------------------------------------------------------------------------------------
    density: p('number', SD, 'how heavy it is for its size', { required: SD, record: SD }),
    friction: p('number', SD, 'grip', { required: SD, record: SD }),
    frictionStatic: p('number', SD, 'grip at rest (a solid without one: friction, at least 0.5)', { required: D, record: SD }),
    restitution: p('number', SD, 'bounce', { required: SD, record: SD }),
    frictionAir: p('number', SD, 'drag in the air', { required: D, record: SD }),
    count: p('number', D, 'drops the brush makes at once, at a flow of 1', { required: D, record: D }),
    radius: p('number', D, "a drop's radius as a share of the Brush / Shape Size slider (14 px makes 4.2 px water drops)", { required: D, record: D }),
    alwaysAwake: p('boolean', D, 'never falls asleep: a corrosive drop in a puddle keeps its bite, tar holds on to what it touches', { record: D }),
    tidal: p('number', S, 'how far out a black hole tears it apart: closer than tidal x sqrt(size x strength) px (toys/wells.js)', { required: S, record: S }),
    wellStretch: p('number', S, 'how far a black hole draws it out in the picture, against 1 for the rest (render/bodies.js)'),

    // ---- How it holds heat ------------------------------------------------------------------------------------
    conduct: p('number', S, 'how fast heat passes through it', { required: S, record: S }),
    specificHeat: p('number', S, 'heat it holds by mass (J/g·K, real)', { required: S, record: S }),
    spreads: p('number', S, 'how fast heat spreads inside it, from cell to cell (grid.js), where that differs from conduct', { record: S }),
    airCools: p('number', S, 'how much of the usual heat it gives off to the air (bare metal less: it glows dimly for its heat)', { record: S }),
    absorbs: p('number', S, "how much of a fire's radiant heat it takes up: about its emissivity, dark things highest", { required: S, record: S }),
    warmAfterWater: p('number', S, 'how warm it stays when water puts its fire out (coal)', { record: S }),

    // ---- Electricity (docs/electricity.md) ---------------------------------------------------------------------
    conducts: p('number', 'solid plain drop', "how well it carries electricity, against metal's 1 (0: it insulates). A wet thing carries it by its water too (docs/electricity.md)", { required: 'solid plain drop' }),
    blowsAt: p('number', S, 'heat at which a thin piece of it (6 px or less) carrying a current melts through, as a fuse does (physics/electricity.js)'),

    // ---- Fire (physics/materials.js, burning.js) ---------------------------------------------------------------
    ignite: p('number', S, 'its lighting point', { record: S }),
    cook: p('number', S, 'heat x seconds above its lighting point a 40x40 block has to gather to light (more for a thicker body, by its thickness)', { record: S }),
    burnTime: p('number', S, 'seconds of open fire per px of thickness: fire eats inward from the surface, so a thin plank burns out fast, a thick log slowly', { record: S }),
    burnHeat: p('number', S, 'how hot its open fire is', { record: S }),
    selfThick: p('number', S, 'px: a piece of it up to this thick keeps burning on its own; a thicker one needs a fire around it (or touching it) to keep going, or it dies down', { record: S }),
    catches: p('number', S, 'how much faster than other things its surface warms from a fire touching or near it', { record: S }),
    seals: p('boolean', S, 'burning, it melts over what it lies on, which gets no air to light until it has burnt away', { record: S }),
    thin: p('number', S, "how much faster than its size says it warms from a fire's glow and rising heat (a sheet of paper)", { record: S }),
    tinder: p('number', S, 'how readily a spark that lands on it chars the spot it lies on into flame (sparkLands); none: a spark only warms it a little', { record: S }),
    shrinksTo: p('number', S, 'the share of its area left when its fire has burnt all of it: it shrinks as it burns', { record: S }),
    leaves: p('string', S, "what is left of it then: 'charcoal' (a few glowing embers), 'tar' (burning tar: fuels.js) or 'lump' (a black lump); else only ash", { record: S, oneOf: 'kind lump' }),
    ash: p('number', S, 'ash it leaves by the area that burns (1: a grain per 400 px²)', { record: S }),
    crumbles: p('boolean', S, 'it breaks up as it burns', { record: S }),
    spits: p('boolean', S, 'it pops and throws sparks as it burns (solids.js)', { record: S }),
    smoke: p('string', S, 'the colour of its smoke where that is drawn (rubber)', { record: S }),
    smokes: p('object', 'solid drop', "the gas it gives off as it burns, { gas, rate }: how much, against a 40x40 block of wood burning in the open's 5 a second (physics/gas.js)"),
    cellRules: p('object', S, 'how its cells burn, by the state a cell is in: one of the rule sets in cell-rules.js (a material without: CHARS)'),
    skinBurns: p('boolean', S, 'a thick piece heats, lights, burns and cools by its skin, as a thing that chars does (heat.js)'),
    noCells: p('boolean', S, 'it holds no cell grid however big it is (grid.js)'),

    // ---- Water, melting, softening, acid -----------------------------------------------------------------------
    soaks: p('boolean', S, "water wets it, and wet it won't light", { record: S }),
    melts: p('number', S, 'heat above which ice melts', { record: S }),
    softens: p('number', S, "above this it is soft (it doesn't bounce)", { record: S }),
    meltsAt: p('number', S, 'above this it melts into molten glass (glassworks.js)', { record: S }),
    acid: p('number', S, 'how fast acid eats it, against a thing with no material (0: not at all)', { required: S, record: S }),
    acidEats: p('object', 'solid plain', 'what a drop of acid does eating it (physics/acid.js): eats (px² a drop eats before it is used up), fumes and slag it leaves by area eaten, hydrogen (it gives hydrogen instead of fumes), blackens, etches (eaten spot by spot: etch.js)'),
    corrosion: p('number', D, 'how hard a drop of it bites what it eats or melts (acid, lava)', { record: D }),

    // ---- Solids' own ways (solids.js) and breaking ---------------------------------------------------------------
    weakens: p('boolean', S, 'it weakens as it heats, as steel does', { record: S }),
    wetStrength: p('number', S, 'the share of its strength it keeps soaked', { record: S }),
    yields: p('number', S, 'how much a beam of it holds (4 x this x thickness² / length): a weak one gives way under its load', { record: S }),
    quench: p('number', S, 'how much faster than its heat store says water cools it (metal carries the heat out to it)', { record: S }),
    shock: p('number', S, 'heat above which water hitting it cracks it (thermal shock)', { record: S }),
    sheet: p('number', S, 'px: the shape tool draws a rectangle of it as thin as this (other things no thinner than 14 px)', { record: S }),
    brittle: p('number', S, 'impact energy that shatters a piece 12 px thick (thicker pieces take more)', { record: S }),
    explodeImpact: p('number', S, 'impact energy that sets off a 36 px block of TNT (a bigger block takes more)', { record: S }),
    fuse: p('number', S, "TNT's fuse, in physics steps", { record: S }),
    lift: p('number', S, 'balloons rise', { record: S }),
    pops: p('number', S, 'heat that pops a balloon', { record: S }),
    blastStops: p('number', S, "how much of a blast's wave it stops (physics/blast.js: a thing without one stops 0.5, fixed 0.7)"),
    blastCloses: p('boolean', S, "heavy enough (at least 4 times the charge's mass), it closes a charge in and sends the wave out of the open side (blast.js)"),
    blastHolds: p('number', S, "how much of a blast's pressure it holds before it breaks (blast.js: a thing without one 0.5; Infinity: a blast never breaks it)"),
    breakStyle: p('object', 'solid plain', 'how it breaks and how its broken edges look (physics/fracture.js): pattern, and seg (the length of a rough step), amp (how deep the roughness goes), teeth (long teeth now and then), smooth (rounded instead of sharp)'),
    breakDebris: p('array', 'solid plain', 'what flies off when it breaks: [colour, count, kind], kind a spark, bit, puff or ember (fracture.js)'),
    breakNotes: p('array', 'solid plain', 'the two notes it breaks with (fracture.js; the hammer plays them too)'),

    // ---- Drops (fluids.js, fuels.js) ---------------------------------------------------------------------------
    fuel: p('boolean', D, 'a drop of fuel: it heats, cooks, lights, burns down and goes out drop by drop (fuels.js)', { record: D }),
    burns: p('object', D, "how a drop of fuel burns (fuels.js): ignite, cook, burnTime (seconds a drop of the brush's size at 14 burns in the open; by its area, or by its size for a grain), grain, burnHeat, spread, takes, airless, flames, smothers, sparks"),
    unlitCools: p('number', D, 'share of its heat an unlit drop of fuel loses to the air a second (fuels.js: 0.5 for one without)'),
    holeBoils: p('number', D, 'how readily a drop of it is used up on its way round a black hole (toys/holes/whirl.js): water boils, acid fizzes'),
    dispensed: p('boolean', D, 'a dispenser can pour it (toys/dispensers.js), in the registry\'s order'),
    brush: p('object', D, "the liquid brush offers it, in the registry's order (ui/bindings.js): label, its button's text after its emoji; title, the button's tip, if it has one"),
    pouredAsGrains: p('boolean', D, 'a dispenser pours it as grains: a trickle, not a jet (toys/dispensers.js)'),

    // ---- What the physics tests a kind for (stage 1: these were name checks; each set on the kinds that passed it) ----
    acidProof: p('boolean', S, "acid can't eat it at all (corrode: it is skipped before its acid is read; glass and stone, whose acid is 0 too)"),
    neverSleeps: p('boolean', S, 'it is never put to sleep: a lit fuse must keep counting (TNT), a lump of coal keeps burning'),
    variedColors: p('boolean', S, 'each one takes a colour of its own from a few (balloons)'),
    groundHolds: p('boolean', S, "a piece of it that is part of the ground doesn't shatter (an ice lake is for driving on)"),
    stackOfSheets: p('boolean', S, 'a block of it is a stack of sheets: it burns by its cells when it holds them or is a thick shape (materials.js paperBlock)'),
    cellFire: p('boolean', S, 'its fire runs by its cells (with the kinds that burn by their skin and a stack of sheets: materials.js burnsByCells)'),
    allChar: p('boolean', S, 'it is char all through (charcoal): a hard knock crumbles it, it makes no embers of its own, it crumbles into cinders'),
    quenchCracks: p('boolean', S, 'doused glowing hot all at once, it cracks: the outside shrinks round the hot inside (coal; charcoal does when its char is brittle)'),
    sharpShards: p('boolean', S, 'its shards pop a balloon they touch'),
    ridesPlume: p('boolean', S, "a scrap of it burning rides a fire's plume up (paper: burning.js liftScrap)"),
    tearsCharred: p('boolean', S, 'charred and knocked, it tears instead of crumbling (paper: burning.js tearPaper)'),
    charChecks: p('boolean', S, 'charred, it breaks along its char checks (wood: fracture.js BREAK_STYLES.char)'),
    crumbsOfItself: p('boolean', S, 'it crumbles into crumbs of itself, not of charcoal (coal: burning.js)'),
    setOffByBlast: p('boolean', S, 'a blast close by sets it off (TNT: blast.js)'),
    dripsTar: p('boolean', S, 'burning, it drips burning tar (rubber: fuels.js)'),
    lavaTakes: p('number', S, "how fast it goes to lava's heat, against a 40x40 block of coal (materials.js touchLava): what lights by its surface 4 times as fast (an insulator's surface heats fast), metal 8 (it carries the heat in), stone, glass and ice as coal"),
    acidic: p('boolean', D, 'acid: it eats what it touches and is used up, water thins it, ash neutralises it'),
    heatsMaterials: p('boolean', D, 'a body of a material it touches it heats instead of eating (lava: fluids.js corrode)'),
    spentBySplash: p('boolean', D, 'each splash on what it eats uses some of it up (lava)'),
    splashSparks: p('array', D, 'the colours of the sparks a splash of it throws on what it eats or melts (fluids.js corrode)'),
    sticky: p('boolean', D, 'it sticks to what it touches (tar: fuels.js)'),
    lightsHydrogen: p('boolean', D, 'it lights hydrogen next to it, as a fire does (lava: gas.js)'),

    // ---- Looks and sound -------------------------------------------------------------------------------------
    painter: p('string', S, "the surface it is painted with (render/materials.js PAINTERS: grain, sheen, speckled, checks, frost, panes, ruled, matte, flecks, band, gloss); none: plain. A stroke of it shows the same pattern as lines along it (drawStroke: grain, sheen, speckled, checks, ruled, flecks, matte and band have lines of their own)"),
    crackFlash: p('string', S, 'the colour of the bright line along its fresh cracks (render/materials.js: white for one without)'),
    burnLook: p('object', S, 'how it looks charring and burning in its cells (render/burn-look.js); a kind with one is drawn by it'),
    flameLook: p('object', SD, 'how it burns in the picture (render/fire.js): flame (how tall), ember (how much it glows inside), soot (darker, redder flames), sparks, glows'),
    liquidLook: p('object', D, 'how its surface looks (render/liquid-looks.js)'),
    coolLook: p('object', D, "the look of it cooling, under its name + 'Cool' (molten glass)"),
    ownTick: p('string', D, "its own tick, code that is this kind's alone, run each materials tick in place of the threshold loop's rest: lavaCools, ashAges, glassSets or sandMelts (physics/materials.js OWN_TICKS)"),
    glLayer: p('number', D, 'its colour channel on the graphics card (render/liquid-looks.js GL_LAYERS)'),
    coolGlLayer: p('number', D, "its cooling look's channel"),
    pourSound: p('object', D, 'how it sounds pouring from a dispenser (audio/pour-sound.js)'),
    firePops: p('number', S, 'it pops in the fire\'s sound: 1, 2 higher and sharper (audio/fire-sound.js)'),

    // ---- What the drawing tests a kind for (stage 1: these were name checks) -----------------------------------
    incandescent: p('boolean', S, "it glows by its own heat as metal does: darker first, then dull red to yellow-white, with a halo from cherry red up, and cell by cell in metal's colours (render/materials.js)"),
    seeThrough: p('object', S, "you see through it (render/materials.js): shape and stroke, how opaque its fill and its stroke are; edgeWidth and edgeColor, its bright outline; a fixed stroke of it gets no dashed rim, and one with no painter's lines a bright dash"),
    knotted: p('boolean', S, 'drawn with a knot, and a round one without the spoke that shows a ball rolling (balloons)'),
    crackPattern: p('string', S, "the cracks its char shows on a shape (render/char.js): checks (wood), fissures (coal: they open and glow dull red as it heats, widen as it burns and flare when it pops), edge (paper's burnt edge); none: branching", { oneOf: ['checks', 'fissures', 'edge'] }),
    emberCracks: p('boolean', S, "its char's cracks glow brightly from the start of its fire, as an ember's (coal, charcoal); others' more as their char deepens (render/char.js)"),
    underGlow: p('boolean', D, 'its drops have a soft glow of its colour under them (acid, lava: render/bodies.js)'),
    tankLook: p('object', D, "how it looks in a dispenser's tank (render/dispensers.js): glows (it lights what is round the tank), ripple (its surface line's colour), crust (a dark crust with embers instead of bubbles), bubbles and bubbleSpeed (how many, how fast: else 3, or 6 pouring), bubbleColor"),

    // ---- What the tools, toys, sound and editor test a kind for (stage 1: these were name checks) --------------
    struck: p('string', S, "what the hammer's blow does to it instead of breaking it (tools/hammer.js): pops (and a drill or a laser pops it too: balloons), rings (sparks and a high note: metal), bounces (a low note and a springy knock: rubber)", { oneOf: ['pops', 'rings', 'bounces'] }),
    magnetic: p('boolean', S, 'a magnet pulls or pushes it, below its Curie heat (toys/magnets.js: metal)'),
    fireCrackles: p('number', S, "burning, it crackles this much as wood does in the fire's sound (audio/fire-sound.js; 1 for one without: rubber roars and spits less)"),
    holeMeal: p('string', SD, "what it does to a living black hole that swallows it (toys/holes/life.js): burps (it comes back up as a blast: TNT), heats (a drop of it: lava), cools (a drop of it, with steam: water), smothers (a drop of it, with dust: sand), chills (ice), stokes (it feeds the hole's fire while it is hot: coal)", { oneOf: ['burps', 'heats', 'cools', 'smothers', 'chills', 'stokes'] }),
    skipsWhirl: p('boolean', D, "a black hole's whirl leaves its drops alone: they slide in as a heap (sand: toys/holes/whirl.js)"),
    hotInWhirl: p('boolean', D, "close to a black hole's core its drops don't cool and glow (lava: toys/holes/whirl.js)"),
    madeAsCrate: p('boolean', S, "a loose block of it drawn in the level editor is a crate (editor/level.js: wood)"),

    // ---- Gases (physics/gas.js; drawn by render/gas.js) -------------------------------------------------------
    rise: p('number', 'gas', "cells a second it rises (a share of each cell's gas moves up each tick)", { required: 'gas' }),
    full: p('number', 'gas', 'none rises into a cell this full of it: gas under a ceiling makes a layer that grows downward, and a cup fills from the top', { required: 'gas' }),
    spread: p('number', 'gas', 'share that evens out with each neighbour a tick', { required: 'gas' }),
    halfLife: p('number', 'gas', 'seconds, in the open: how fast it thins out', { required: 'gas' }),
    cap: p('number', 'gas', 'the most of it in the world at once', { required: 'gas' }),
    look: p('object', 'gas', 'its colour (rgb), the most it covers, and the amount in a cell that covers half of that', { required: 'gas' })
};

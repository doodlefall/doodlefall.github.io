# Plan: lifelike fire and materials

Fire and the materials around it (`js/physics/materials.js`, drawn by `js/render/materials.js`) work as
switches: a body is cold, hot, burning or gone. This plan makes fire grow, spread and die the way a real one
does, and gives each material what it really does in heat: rubber softens and melts, coal cracks and
crumbles, wood chars and snaps, stone holds heat and cracks in water. The game still decides how long things
take; the order, the look and the cause and effect come from the real thing.

## What the scenario shows

`tuz.json` (982 pieces: 392 rubber on top, 296 wood in the middle, 291 coal at the bottom, three drops of lava
above), stepped from the console on Box2D:

| Run | What happened |
|---|---|
| As saved: the lava falls on the rubber | 15 rubber pieces burn in the first 10 s, the lava cools to stone, and the fire dies. No wood or coal ever catches. |
| One piece lit inside the settled pile (rubber, wood or coal: all the same) | 8 s later about 540 pieces burn at once, coal included. Wood and rubber are gone by 13–18 s, the coal by 28 s. Nothing is left, not even ash. |

The fire is all or nothing, and why:

- **Touching spreads it at once.** A burning piece holds heat 1 and passes each piece touching it enough to
  light it in under a second. In a packed pile each piece touches about 4 others, so the whole pile catches
  together.
- **A gap stops it.** Heat across a gap (`radiate`) levels off at about 0.3 next to one fire, below what lights
  wood (0.35), rubber or coal (0.6). The flames only warm what lies in a 24 px box straight above a burning
  thing. Lit from the top, as the lava does it, a fire has nothing above it, and the bouncy rubber lies loose,
  so it dies.
- **Nothing needs air.** The middle of a pile burns as hard as its surface.
- **Lighting is a threshold, not a time.** Coal's hint says "hard to light", but a pile of it lights in seconds
  from burning wood, while lava barely can: `touchLava` gives coal so little that one drop brings it only up to
  its lighting point and no further.
- **Burning things vanish whole.** A body chars darker and then disappears in sparks: no shrinking, no embers,
  no ash. The pile sank to a third of its height in 10 s.
- **The look saturates.** 534 flames drawn on top of each other make one flat yellow-white sheet; the 500
  particles allowed were all used, so smoke and embers stopped. Drawing took 5 ms a frame at the peak, and
  physics 0.9 ms a step.

## Materials: what they really do

| Material | Real behaviour in heat | Now in the game | Suggested |
|---|---|---|---|
| Wood | Lights at about 300 °C, thin sticks first and logs only from a fire under them. Burns in two phases: flames from its gases, then glowing embers. A char layer grows inward, the wood weakens and splits across the grain. Leaves a little ash. Wet wood steams and smokes white before it lights. | Lights at heat 0.35, burns, darkens, vanishes. Wet wood won't light. | Kindling lights fast, logs slowly. Flames, then embers. Shrinks as it burns, weakens and snaps under load, breaks into embers, then ash. White smoke while wet. |
| Coal | Hard to light (400–600 °C for a long time), then burns as glowing embers with short flames, very hot and for a long time. Cracks and spits as it heats, and crumbles into smaller glowing pieces as it burns. Leaves ash and clinker. Needs air from below. | Lights at 0.6 from a fire, hardly ever from lava. Burns 4× as long as wood, darkens, vanishes. | Needs a long, strong heat (lava does it, slowly). Glows more than it flames. Cracks into 2–4 pieces as it heats and again as it burns down; the last bits turn to ash. Burns weakly with no air under it. |
| Rubber | Softens and loses its bounce well before it burns (from about 150 °C), melts, and drips burning tar that spreads the fire downward. Heavy black smoke. Very hard to put out: water runs off and it lights again. | Lights at 0.6, stays just as bouncy while burning, black smoke, vanishes. | Goes soft (bounce 0.92 → 0.2, grip up) as it heats, sags, drips burning tar drops that light what they land on and cool to black blobs. Water only puts it out for a while. |
| Metal | Never burns. Glows dull red at about 550 °C, orange at 900, yellow-white at 1,200. Steel has lost half its strength by 600 °C, so beams sag and joints give. Carries heat far. Water on it hisses into steam. | Carries heat, glows, never burns. | Glow by temperature in those colours. Red-hot metal weakens: the joints on it break under less. A burst of steam when water hits it. |
| Stone | Takes a long time to heat and holds the heat; cracks when hot stone meets cold water (miners split rock that way). | Barely heats. | Warms slowly and stays hot, warming what is near it for a long time. Hot stone hit by water cracks (the `cells` breaking style). |
| Glass | Softens and glows around 700 °C, melts near 1,000 °C. Cracks when heated or cooled unevenly. | Hot glass cracks when water hits it. | Near lava: glows, softens and melts into drops that harden into glass beads. |
| Ice | Melts at 0 °C; water on something hot boils away. | Melts into water, steam on hot things; lava on it sets into stone and melts it in seconds. Weighs 0.9 of water. | As now; drips more as it melts. |
| Sand | Smothers fire. Melts only above 1,700 °C, hotter than lava. | Smothers fire. | As now. (Lava turning sand to glass would be game licence, not real: only if you want it.) |
| TNT | Lit in the open it burns; a shock or a fuse sets it off. | A fuse from heat, a knock sets it off. | As now. The blast itself is a travelling wave that breaks things by their strength: `docs/tnt-blast.md`. |
| Balloon | Heat expands the air inside and it bursts; latex burns. | Pops when hot. | As now. |

## The fire model

The changes that make the biggest difference, in `materials.js`:

1. **Heat as a temperature.** Keep the one number per body, but read heat 1 as about 1,000 °C, so every
   threshold in the table above has a place: rubber softens at 0.15, wood lights at 0.3, metal glows from
   0.55, glass softens at 0.7.
2. **Lighting takes time.** Above its lighting point a body cooks: it gathers heat × time, and lights once it
   has gathered its material's share, more for a bigger body. Kindling lights in a second, a log in ten, coal
   in thirty from a strong fire. That alone turns kindling → logs → coal into the order things catch.
3. **Fire needs air.** A burning body's strength (0 to 1) is how much of it is open: how few things touch it,
   and whether there is room above it (against gravity). Open fires burn hard and fast; buried ones smoulder,
   burn slowly and give less heat. A pile then burns from the outside in, over minutes rather than seconds.
   Sand already smothers by the same idea.
4. **Heat goes where it really goes.**
   - Up, mostly: a plume above each fire, as wide as the fire and three or four times as tall as its flames,
     bent by gravity's direction, so inverted gravity sends it down. In zero gravity there is no plume and fires
     burn weak and round.
   - Across gaps: radiant heat grows with the fire's size and strength, so a big blaze lights things a body
     length away and a match doesn't. Dark things (coal, rubber) take it up faster.
   - Through contact: in proportion to how much of two bodies touch, not once per contact, and with a cap, so a
     packed pile no longer catches all at once. As fast as the hotter side brings the heat up (its conduct): a
     poor conductor touching a better one that is hotter gets nearly as hot where they touch, as it can't carry
     the heat away inside (red-hot metal lights wood, 2026-12-14). Fixed pieces, which the physics engine makes no
     contacts for, pass it where they meet (`overlap.js` meetingPoint), not as a whole.
   - Out to the air: big and heavy things (stone) cool slowly, small ones fast.
5. **Size matters.** Bigger things hold more, give more and take longer, as real ones do:
   - A fire gives heat by how much is burning: a heap of logs gives many times what a twig does, and its
     radiant heat and plume reach further (with the square root of the burning area, so a bonfire lights a
     crate a body length away and a match only what it touches). Fires side by side add up, so a pile burns
     hotter than one log alone, which is why a single log goes out and a stack keeps going.
   - What a body takes to warm up, and what it gives back as it cools, grows with its mass and its material's
     heat capacity: a big stone takes long to heat and stays hot long after, warming what is near; a pebble
     cools at once. (Today a body's heat store stops growing at 6 times a 40×40 block.)
   - How long a body burns grows with its thickness, as fire eats inward from the surface: a long thin plank
     burns out fast, a thick log slowly. A big log takes more to light than a stick (point 2).
   - Flames are drawn taller for a bigger fire.
6. **Randomness that repeats.** Everything random in fire goes through a seeded random function, so the fire
   lab (below) can fingerprint fire scenes as holelab does motion.

## Burning changes the body

- **It shrinks.** A burning body loses size and mass as it burns (`Body.scale` around its centre, a few times
  a second), so a pile settles and sinks as it burns instead of vanishing.
- **It weakens.** Char lowers the force that breaks a body; wood splits along its grain (fracture's `grain`
  style) where it is loaded. A burning bridge, tower or shelf comes down where it burnt through, and a rope or
  joint tied to a burnt part lets go.
- **A fire front.** A long plank or a drawn stroke burns from where it was lit: the burning end breaks off as it
  goes, instead of the whole plank lighting at once.
- **Embers, then ash.** At the end of its flames wood breaks into a few glowing embers, which give heat, fade
  and turn into a little grey ash (grains like sand, which settle and fade). Coal crumbles in steps as it
  burns. Rubber leaves a black blob.

- **In cells.** A piece big enough to hold cells (`js/physics/grid.js`, over about 1,150 px²) does all of this cell by
  cell instead (`docs/material-grid.md`, stages 2 and 3): only its cells open to the air burn, it burns in from its
  outline, burnt-out cells smoulder and fall away as embers and ash, the body is remade from the cells left (and
  falls apart where they part), and it breaks, snaps under a load and lets go of ropes where its cells are charred.
- **Everything else in cells too** (`docs/material-grid.md`, stage 5): water wets and puts a fire out where it lands;
  ice melts by its hot cells; acid eats the cells it touches; glass softens by its surface heat and melts from its
  hot surface; rubber softens by its surface, burns in its cells and drips tar from under its burning cells; TNT goes
  off from its hottest cell; metal glows where it is hot; and a black hole's heat goes into the side facing it. A
  piece too small for cells (under about 1,150 px²), a balloon, jelly and the hero keep the whole-body model
  described above.

## Rules as data

Reactions are moving from code branches into tables (`docs/material-grid.md`, stage 4).

**Contact rules** (`CONTACT_RULES` in `js/physics/materials.js`): what happens where two things touch, by what each
is. A kind is a drop's kind, `solid` (a body of a material) or `thing` (a body without one). A row is a function, or
data: a change to fields of one of the two (`{ to, add, set, max, also }`).

| touching | rule |
|---|---|
| lava, lava | the drops keep each other hot and join into one body of lava |
| lava, water | the water boils away and the lava hardens |
| lava, acid | the acid flashes off as steam with a puff of fumes, and the lava hardens |
| lava or molten glass, solid | heats it where it touches (touchLava) |
| water, solid | cools, wets, quenches and boils (touchWater) |
| sand, solid | smother +1; on a thing hotter than lava the grain melts |
| ash, solid | smother +0.5 |
| solid, solid or thing | what lies on what (cover); between two solids heat flows and fire spreads (touchFire) |

Drops of fuel (oil, tar, gunpowder, cinders) have their own rules in `fuels.js`. Two drops with no row go to
glassFluids (molten glass, and sand in lava).

**Cell rules** (`js/physics/cell-rules.js`): how the cells of a material behave, by the state a cell is in. For
things that char (wood, coal, charcoal): an unlit cell catches from a burning or smouldering neighbour once past its
lighting point, or alone 0.5 past it; a burning cell lasts burnTime x its size x 2 and heats the cells round it
(40 px/s up, 12 along, 4 down); a spent cell smoulders 2 s at 0.8 of the fire's heat and holds 0.05 of fresh wood
(each cell burns and smoulders at its own pace, 0.55 to 1.45 times these, so a surface wears away unevenly; a piece
remade from its cells is drawn with a rough edge round them, render/cell-outline.js); a
heat step weakens a cell 1 + 4 times. A drop of water soaks the cells within 12 px of where it lands and cools them;
a cell wetter than 0.15 doesn't catch, burn or smoulder, and dries 0.045 a second in the air, faster when hot, and as
if eaten at 3 px a second by a fire beside it. Stage 5 adds the states other materials need: melting, eaten.

## Smoke, steam, embers and sound

- Smoke rises against gravity and spreads: black from rubber, grey from wood, white from wet wood, little from
  coal. It gathers under ceilings.
- Sparks ride the plume; one that lands on dry wood can start a new fire now and then, so fire can jump a gap
  the way real fires spot.
- Steam where water meets heat (there already).
- Sound: a crackle that grows with the fire, a roar for a big one, pops from wood and coal cracking, the hiss
  of water (there already).

## Drawing big fires

- Draw a fire as one shape: flame sources collected into a small buffer and drawn smoothly (as the WebGL
  liquids are), with tongues only where burning bodies face open air and a glow inside, rather than one
  flame per body. 500 burning pieces then look like one blaze, not a sheet.
- Colour by temperature and strength: smouldering is dark red, strong flames orange to yellow, white only at
  the hottest core.
- Char as a texture: cracks with embers glowing in them, instead of a flat dark wash.
- Smoke and embers get their own budget, not the 500 shared particles.

## Decided (2026-12-12)

1. **A big fire lasts two to three minutes,** its flames over in the first minute, the embers glowing on.
2. **Burnt things leave remains:** embers, charcoal, ash, tar and slag stay in the scene as things that move.
3. **The more real the better:** rubber melts into burning tar; sand melts into glass; acid turns what it eats
   into gas and leaves remains.
4. **Fire needs air:** piles burn from the outside in, buried fires smoulder, fires in zero gravity are weak.
5. **Beyond the real, yes:** new kinds of matter where they make the game more fun, as long as they behave the
   way their real selves would. The aim is a balance of fun and real: real cause and effect, game-length times.

## New kinds of matter

Each is chosen because it does something the others can't, and because a player can guess what it will do
from the real thing. "Licence" marks where the game bends the real thing to be fun.

| Matter | Kind | What it does | Why |
|---|---|---|---|
| Paper | solid (drawn) | Lights from a spark, burns in seconds with tall flames, curls and blackens, and leaves flakes of ash that drift up in the plume. Soaks water and goes limp. | Kindling: the easy way to start a fire, and a fuse you can draw. |
| Charcoal | solid (remains of wood, also drawn) | What wood leaves when its flames are done: black, light, lights far more easily than coal and glows hot with almost no flame. | Remains that matter: a burnt-out fire can be relit. |
| Oil | liquid (brush) | Floats on water, slippery, lights from a flame and burns on top of the water. Water poured on burning oil makes it spit and spread; sand smothers it. | The famous wrong way to put out a fire, and fire on water. |
| Gunpowder | grains (brush) | Pours like sand. Lit, a trail of it burns along in a hiss of sparks; a heap erupts, throwing burning grains, and goes up in a flash that shoves what is beside it; packed into a closed space it bangs and pushes. Wet, it won't light. Acid fizzes on it, eats it and sets it off after a second or so (thinned acid only eats it). | A fuse you can pour, and a little explosive between fire and TNT. |
| Tar | liquid (remains of rubber) | Black and thick, drips and sticks to what it lands on (slows it), burns with sooty flames, and sets into a black lump when it cools. | Rubber's remains, and how a rubber fire spreads downward. |
| Ash | grains (remains) | Grey, light, drifts in the plume, settles in drifts and fades away slowly. A thick layer smothers a fire a little, like sand. | What every fire leaves behind. |
| Molten glass | liquid (remains of sand or glass in lava) | Glows orange, flows slowly, and sets into glass beads and lumps as it cools. Water on it cracks it. Licence: sand really melts at about 1,700 °C, hotter than lava. | Sand to glass. |
| Slag | grains (remains) | What acid leaves when it eats something: a grey-green residue. A little of it stays where the body was. | Acid's remains. |
| Gas | rises (from reactions) | Rises against gravity, gathers under ceilings and in upturned cups, spreads and thins out. Four kinds: **steam** (from boiling water; it turns back into water drops on cold things, so rain can drip off a ceiling), **smoke** (from fire: black, grey or white), **fumes** (from acid, harmless, green-yellow), **hydrogen** (from acid on metal: invisible but for a shimmer, and it burns with a pop and a flash when fire reaches it). | Acid turning matter into gas; and steam that falls again as water. |

Lava, then: a drop has a heat store and pays for what it warms, so a splash takes a metal block to about 200 °C and a
pool makes it glow; puddles set in 15–30 s, pools of 30 drops or more stay molten; acid quenches lava and molten
glass as water does, with fumes.

Acid, then: what it eats fizzes, gives off fumes (or hydrogen, from metal), is eaten away where the acid is (in its
cells, docs/material-grid.md stage 5d; a thing too small for cells shrinks), and leaves slag. How fast, by
material: paper fastest, then ice (into water), then balloons (they pop), wood and TNT (black at a tenth eaten), then
metal (etched where it lies, fizzing hydrogen, and using the acid up fastest); coal, charcoal and rubber barely; glass
and stone not at all. A drop
goes once it has eaten its share; water thins it by halves; ash neutralises it. A level's crate is hollow (`fragile`):
less to eat.
Wood blackens before it goes, as it does in strong acid. Stone and glass still resist it.
Metal is the exception to shrinking (physics/etch.js): acid eats it spot by spot, where it lies. Each bite is a pit
on the surface; the wet side wears in by what its pits ate (the dry sides stay), and where it is worn as deep as the
metal is thick it is cut through and the acid runs out. Etched metal grips more (friction 0.3 up to 0.6) and is
weaker, by its deepest pit against its thickness, so a loaded beam folds there. Most of the metal goes into the acid
as salts: the acid clouds over olive, what one drop has eaten spreads through the pool (so its middle is used up
too), and the hydrogen kicks what slag there is off the metal, so it never seals it. Metal's rate (acid 0.06) is
set so that a pool takes half a minute to eat into a slab: slow enough to watch.

## Stages

- [x] **Stage 0: a fire lab** (done 2026-12-12; the "before" numbers are in `dev/lab/fire-before.json`, and the
  fire drawing of stage 6 came with it: `js/render/fire.js`, `char.js`). `js/dev/firelab.js`, like holelab: scenes built from code, stepped by hand,
  measured, and fingerprinted against a baseline. Scenes: this pile lit by lava and lit inside; a campfire
  (logs crossed over coal, lit with kindling); a wooden tower; a wooden bridge with a car crossing; a rubber tyre
  over a fire; a metal pan on a fire with ice on it; a bed of coal lit by lava; a bucket of water and a pile of
  sand on a fire; glass in lava; a fire in zero gravity and upside down; a fire next to a black hole; acid on
  each material; size: a twig, a plank, a log and a beam lit alone, a small and a big fire with a crate at the
  same gap, a small and a big hot stone. Measures: when each material first catches, how many burn over time, the most at once, how
  long it lasts, what is left, ms a step and ms a frame. The materials' random numbers seeded first, so fire
  scenes repeat to the bit.
- [x] **Stage 1: the fire model** (done 2026-12-12, in `materials.js` and `heat.js`. Then: a piece buried in a pile
  cooks by the air it gets, so a pile burns from its surface in, at most about 30% at once; a log thicker than 22 px
  keeps burning only with fire around it, so a lone log goes out and a stack keeps going; rubber catches 14 times
  as fast from fire beside it and burns at 1,300 °C, through a heap in about 20 s; metal takes up flame heat five
  times as fast, so ice on a pan over a fire melts and the water boils off. Left for stage 2's tuning: wood in a
  pile catches at about 10 s, not 20–40; a pile burns through in 4–5 minutes, not 2–3; coal catches across the bed
  instead of as a front; water poured on a heap doesn't reach a fire smouldering at its bottom): temperature, lighting takes time, air, size (heat given by how much burns,
  heat stored by mass, burn time by thickness), plume, radiant heat by fire size, contact by how much touches. Aim for the pile: lit on top by lava, the rubber burns down through itself in
  10–20 s, the wood catches after 20–40 s, the coal glows from about a minute and burns on for two or three;
  never more than a third of the pile burning at once.
- [x] **Stage 2: burning changes the body, and leaves remains** (done 2026-12-12, in `burning.js`): burning bodies
  shrink (`Body.scale`, towards each material's `shrinksTo`); a joint on a part burnt half through lets go;
  charred wood snaps at a slant under load; a loose thing at least 60 px long and 4 times as long as thick
  burns as a front, its burning end cut off; wood leaves up to 4 charcoal embers, coal crumbles at 88, 60 and
  30% of its burn, rubber leaves a black lump, all leave ash (a grain kind; it rises in the plume, settles,
  fades in about 50 s and smothers half as well as sand); caps of 40 remains bodies and 90 ash grains. Charcoal
  is a material to draw with too. A pile lit by lava: flames over at about a minute, all out at 3.3–3.7 minutes.
  Then tuned: burning rubber seals what lies under it (molten rubber keeps the air off), so wood in a pile catches
  at 16–20 s; charcoal burns out sooner, so a pile is out at 2.5–3 minutes; fire's ash rides the plume, drifts out
  and flutters down; fixed planks and strokes burn as a front too, their pieces staying fixed (terrain never burns);
  ash is on the liquid brush, and painted ash stays. Left: a burning pile's first minute costs about 20–40% more
  per step than stage 1b, nearly all of it Box2D paying for the extra bodies (embers, ash, cut pieces), so getting
  it down means fewer remains bodies or a faster port; a pile keeps flames for about 85 s, not 60; painted ash
  smothers only weakly.
  Was: shrinking, weakening and breaking, a fire front along long things; embers and charcoal from wood,
  crumbs from coal, ash from all of them.
- [x] **Stage 3: each material's own** (metal, stone and coal done 2026-12-12, `solids.js`: metal glows by temperature
  from dull red at about 500 °C to near white at 1,300, and weakens on steel's curve, half as strong at 600 °C and a
  tenth at 800, so a hot beam folds under its load and joints on it go soft; water cools it three times as fast;
  hot stone (over 350 °C) cracks in water into 2 to 5 pieces; burning coal shows glowing cracks and pops sparks
  about once per 8 s a piece, which warm dry fuel they land on. Glass done the same day, `glassworks.js`: sand melts after about 4 s in lava,
  licence, as it really needs 1,700 °C; loose glass softens at 0.7 and melts inward at 1.2 px a second from 0.85;
  molten glass is a drop kind that sets below 0.6 into beads and lumps of up to 6 drops, and water cracks it into
  shards; fixed glass keeps its shape; at most 200 drops and 80 beads): rubber softening, melting and dripping tar; coal cracking and
  crumbling; metal glow colours, weakening and steam; stone holding heat and cracking in water; glass and sand
  melting into molten glass that sets into beads.
- [x] **Stage 4: new matter** (oil, gunpowder and tar done 2026-12-12, `fuels.js`: drops that cook, light, burn down
  and join the fires; oil burns across a slick at about 40 px a second, a drop about 30 s, spits when water lands on
  it, and sand smothers it; gunpowder burns along a trail at about 30 px a second, a lit heap rushes up in a flash, and
  12 or more grains going up together in a closed space bang through bomb.js; rubber softens from about 150 °C and,
  burning, drips burning tar that sets into lumps (at most 120 drops and 16 lumps). Paper done the same day, `solids.js`: lights at about 230 °C from a spark, a 4 px
  sheet burns in about 2 s, a stroke of it is a fuse at about 48 px a second, soaked it keeps 8% of its strength
  and won't light. Gas and acid done the same day, `gas.js`, `acid.js`: a 12 px gas field stepped every
  other step only where there is gas; steam (rises 6 cells a second, half-life 6 s, condenses on things under 0.05
  into water drops), smoke (grey, black from rubber, white from wet wood; lasts 5 s in the open and 30 s under a
  ceiling), fumes, hydrogen (rises fast, lasts, and the whole cloud pops through bomb.js's blast when it touches
  fire or anything at 0.5); acid shrinks what it eats to a fifth, then it goes, and leaves slag (at most 160
  grains); fire.js no longer draws smoke of its own): paper, oil, gunpowder; gas (steam that turns back into water, smoke, fumes,
  hydrogen); acid that fizzes into gas and leaves slag.
- [x] **Stage 5: smoke, embers and sound** (sparks done 2026-12-12, `sparks.js`: a fire of more than 1,500 px²
  throws embers from the top of its flames at (√size − √1,500)/4 a second, at most 64 in the air with coal's pops;
  they rise in the plume, drift, glow 2 to 5 s and die, and stop at what they hit, ceilings included; a landing heats
  the spot by the material's tinder (paper and wood 3, charcoal 2), so paper, gunpowder and oil light from one
  spark, kindling and charcoal from a hot one or several, and logs, coal and rubber barely warm; the biggest piles'
  sparks land up to about 460 px away; 3–4% more time a step on the biggest scenes. Left: sparks don't pop
  balloons or light tar drops, Rewind and saves drop them, and the plume isn't blocked by what is over it. Sound
  done the same day, `js/audio/fire-sound.js`: the crackle grows with
  the square root of what burns, pops from wood and coal at most 3 a second, a roar from 4,000 to 30,000 px²
  burning, a sizzle that follows the steam; about 0.02 ms a frame; the note on lighting plays only when a fire
  starts from nothing): sparks in the plume that can start new fires, smoke as gas, crackle
  and roar.
- [x] **Stage 6: drawing big fires,** and the speed (done 2026-12-12: the grid for what is near a fire had been
  there since stage 1, and fires were drawn as one blaze from stage 0. Oil, tar and gunpowder are drawn by WebGL
  instead of on the canvas, which was half of a burning pile's frame: pile-lava 10.1 → 4.2 ms a frame (worst
  37 → 17), tuz 17.4 → 5.1 (worst 63 → 14). The crumb and acid passes over the contacts are skipped when there is
  nothing for them. A step is unchanged: 2.7 ms in pile-lava, Box2D 1.3 of it, the contact heat pass 0.8. Left:
  ash grains as bodies cost 11% of a step in a burning pile's second minute, the remains cap 40 → 10 would save
  2% and sleeping saves nothing; the bodies' own drawing is now most of a frame): a grid for finding what is near
  a fire, measured on the lab's biggest scenes.
- [x] **The gaps the stages left** (done 2026-12-12): a burning body that shrinks burns, heats and cools as thin as
  it now is (charred pieces under 24 px don't snap); pieces cut from a burning thing keep its density, grip, bounce,
  air drag and collision group; gunpowder burns along at about 30 px a second at any brush size (a grain burns by
  its radius, and only gunpowder's gas lights gunpowder), fire climbs a heap at once and a heap a trail runs into
  goes up (a heap 1.1 s after it is lit); cooled tar sets after 6 s even while moving, and a drop cool for 20 s that
  no lump took goes; every drop kind has a name and emoji; the shape tool draws paper down to 4 px; the last flame
  of a fire dies down after a cleared canvas or another level instead of burning on. Left: spent tar lying hot in a
  burning pile still stays until the cap of 120; strokes can't be thinner than 6 px.
- [x] **Stage 6b: char crumbles** (done 2026-12-13, `burning.js` charBlow and crumbleChar, cinders in `fuels.js`):
  charred wood (a third burnt through and more) and charcoal break when hit, by a blow of 60 energy for a 12 px
  piece charred a third through, falling with the square of what is left unburnt to charcoal's 6; it judges the
  blow by how fast the piece was moving going into the hit, so one lying on a pile takes all of what lands on it.
  A break gives up to 5 chunks (cubes, as charcoal breaks), each crumbling a fifth of itself away, and the crumbs
  become cinders: a new drop of fuel (made burning, about 7 s in the open, more in a heap, then a grain of ash;
  water or sand makes one ash at once), drawn as glowing grit (the fourth layer of the third picture on the
  graphics card). Burning pieces throw a burst of sparks; chunks are kindled at full strength (they flare). Blasts
  crumble char too. Embers too small to make, with none nearby to take their fuel, are cinders now instead of ash.
  Embers crumble as they burn (done 2026-12-13, `burning.js` crumbleEmber): at 65% and 35% of its burn an ember of
  120 px² or more falls apart gently into 2 chunks (more, if big) and cinders, which flare and glow on with half of
  what the ember had left (else a crumbling bed burnt out too soon: the fires end within 5 s of before); and charcoal's blow is
  2.5, so a glowing ember breaks when it lands from about 170 px or more (air drag holds a falling ember to about
  7 px a step).
  Corners burn first (done 2026-12-13, `burning.js` chipCorner): when a burning wood block in the open (fire
  strength 0.35 or more, one part, 250 px² or more, not a stroke) is due to shrink, 70% of what it loses comes off
  its top corner (a straight cut, found by halving), which falls as up to 2 cinders; the rest goes all round. The
  block is made anew, with rough char edges on the cut.
  Thick pieces burn back from the surface (2026-12-13, `burning.js` sizeFor, stepFor): a piece more than 48 px thick
  when it lit (burnTotal over burnTime) loses width in step with its burn, linearly, down to the core a 48 px log ends
  as (shrinksTo's share of 48 px), and is made smaller every 3 px of it rather than every 10% of its width. An 830x445
  block lit by lava used to look the same for its first 4 minutes (it was due 7% smaller, under the 10% step); now its
  top rounds off and it is half as high at 5 minutes. Pieces up to 48 px burn as before.
  Thick pieces light by their skin (2026-12-13, `heat.js` heatStoreOf, THICK_FROM; `materials.js` cookShare): wood,
  coal or charcoal more than 48 px thick holds heat as a skin 24 px deep (its outline times 24, when that is less than
  its area) and cooks to light as a 48 px piece does. The same block lit by lava caught after about 50 s; now after
  5.5 s (its surface is hot in half a second, then it cooks about 5 s, as a thick log in a strong fire). Its thickness
  is measured for this without being kept (thicknessOf(b, false)): keeping it earlier than before shifted when
  thicknesses are first kept, and with them 19 fire lab scenes. Rubber is left out (it melts, not chars), so is
  every circle.
  Body resolution: being replaced by the material grid (`docs/material-grid.md`). Since its stage 1 (2026-12-13,
  `grid.js`) a body heats where it is touched and lights there, so the skin now only sets how much heat a thick
  piece holds while it burns; a piece that heats unevenly cooks by the 24 px spot that is hottest, not by its
  thickness. The big block now catches after about 2.6 s. Since its stages 2 to 4, wood, coal and charcoal big
  enough to hold cells burn, char, fall apart and break cell by cell (see "Burning changes the body" and "Rules as
  data"); small pieces keep the whole-body model described here.
  The Embers & Ash preset (`scene/material-presets.js`) shows the burning features together. Water cracking coal is
  not in it: a tray of water tipped onto a coal bed boiled dry through its stone first, and water poured on a bed lit
  by lava mostly boils off the hot stone the lava leaves on top.
  Breaks follow the char cracks (done 2026-12-13, `fracture.js` checks, style `char`): charred wood breaks into
  blocks, cut along the grain into up to 3 bands and across each band at staggered checks, a little askew, as
  `render/char.js` draws its alligator char; a pattern that makes more chunks than asked crumbles the smallest.
  Quench cracking (done 2026-12-13, `materials.js` touchWater and shatter): a coal or ember of 160 px² or more
  doused while 0.6 hot or more cracks as it goes out, the outside shrinking round the hot inside: coal into 2-4
  pieces (fractureBody), an ember into chunks and ash (crumbleChar), kicked apart gently, soaked as it was. Not
  charred wood: in the douse scene its small wet pieces dried and lit again, so the fire was harder to put out.
  A block of paper 24 px thick or more burns in its cells instead (2026-12-14, docs/material-grid.md): it doesn't tear.
  Paper tears into burning scraps (done 2026-12-13, `burning.js` tearPaper, liftScrap): a sheet of 250 px² or more
  (not a stroke: that is a fuse) tears into about 3 scraps at half its burn, thrown up a little, with air drag 0.05;
  for 4 s each rides the plume (the ash's rideAir) with up to 3 times its weight, so over a campfire they rise about
  40 px as they burn away.
  Ghost logs (done 2026-12-13, `burning.js` makeEmbers, `render/char.js`): a wood log that burns out moving under
  0.25 px a step and turning under 0.01, not just broken, leaving 250 px² or more of embers, leaves one ember the
  shape of the log (as much as its embers would be: 60% of what is left of it) instead of several, marked `ghost`:
  drawn under a coat of pale ash, its cracks glowing through. It breaks at a blow of 0.15 (charcoal's is 2.5), gives
  way under more than 0.3 of its own weight lying on it (snapUnderLoad), and falls apart by itself at 65% of its burn
  as embers do (crumbleEmber); falling apart, it leaves 4 more grains of ash and pale dust, and at most 3 cinders. It
  burns as long as an ember of 300 px² (no longer for being one thick piece). Fires last a little longer: the stack
  scene is out at 199 s (was 181), the campfire at 130 (was 123).
  Cinders keep half of what their ember had left (CINDER_KEEPS) only when it crumbles burning down; knocked or
  crushed apart, they are ordinary cinders (a crushed ghost's lasted 50 s and kept the stack burning).
- [ ] **Stage 7: levels and hints.** 13 levels have lava and 36 have wood; fire changes how they play (Kindling,
  Slow Burn, Furnace, Fire Escape, Bucket Brigade, Hot Plate, Powder Keg, Quench, Short Fuse, Cool It, Thin
  Ice, Volcano Run, Cut the Rope). Each must still be solvable: `levelcheck.js` before and after, then re-tune
  in the level editor. New hints for each material and the new matter in the pickers; new levels that need the
  new behaviour (burn through the rope, melt the rubber plug, crack the boulder with fire and water, a
  gunpowder trail, an oil slick on fire).

Each stage changes how things move, so the holelab and level baselines are taken again after it, once its
fire lab numbers are right. The drawing (stage 6) changes nothing that moves, so it can be built alongside the
others.

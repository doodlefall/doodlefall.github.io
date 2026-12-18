# Material framework: one model for all matter

Status: plan, 2026-12-18. Nothing is built. It follows `docs/material-grid.md` (cells inside bodies, stages 0 to 6
part 1 done) and `docs/fire-and-materials.md`.

## What was asked, and the answers

Should the game get a cohesive material framework, is it worth doing, and can its work go to the graphics card or
get much faster some other way?

Decided 2026-12-18:

- **Goals, all four:** new matter and mixed-material bodies; speed on weak devices; bigger scenes; tidier code.
- **Devices:** phones too.
- **Behaviour:** the same first, changes later. Every restructuring stage leaves the fire lab, the hole lab, the
  levels and the level solutions matching (`[]`). What changes how things burn or react comes as a separate, named
  step that can be refused.
- **Drawing:** bodies are drawn with WebGL.
- **The phone to measure on:** an Honor Magic V2 (a folding phone: a wide outer screen and a nearly square inner one
  of about 5 million pixels, both 120 Hz). The aim on it is a steady 60 frames a second in the four Benchmarks, on
  both screens (to confirm: 60, not 120; the physics steps 60 times a second either way).
- **The canvas fallback** draws the plain look Low graphics has now. New looks are written once, for WebGL.
- **Order:** drawing first, straight after the state stage; reactions and script speed after it. One exception,
  decided later the same day after the phone's numbers: the fix to the write-back from Box2D comes before the
  drawing (stage 0b).
- **Box2D's WebAssembly file** may be rebuilt once, to read all the contacts in one call.

## Is it worth doing

Yes, for the structure. The speed comes from two things the framework makes possible, not from the framework itself.

**What the code looks like today** (counted 2026-12-18):

- **About 35 tables keyed by a material or a kind,** in more than 20 files. `MATERIALS` (11 solids) and `FLUID_TYPES`
  (11 drop kinds) are the closest to registries. Beside them: `FUELS`, `COOLS`, `EATS`, `SMOKES`, the gas arrays (by
  position in a list), `STOPS`, `CLOSES`, `HOLDS`, `BREAK_STYLES`, `DEBRIS`, `CELL_RULES`, fire's `KINDS`, two
  `LOOKS`, `PAINTERS`, `FLASH_COLORS`, `STRETCH_BY_MATERIAL`, `GL_LAYERS`, `SURFACES`, `TYRES`, `DISPENSER_KINDS`,
  `WOODY` and more.
- **About 225 places test a kind by name,** in 44 files (`fuels.js` 37, `materials.js` 34, `burning.js` 26).
  Some restate what a table already says: `glass` and `stone` are made `acidProof` by name though their `acid` is 0;
  only metal is magnetic, by name, with no property for it.
- **The same idea has several definitions.** What chars: `CHARS` in heat.js, `CHAR_LOOK` in render/materials.js and
  the keys of `CELL_RULES` are three different sets. What a grain is: `GRAINY`, `LOOKS[k].grains` and
  `FUELS.powder.grain` are three more.
- **Two or three models of one thing:**
  - small pieces burn, melt and soak as a whole, big ones by cells, with three different size cut-offs;
  - acid has three models (shrinking, eaten cells, metal's pits);
  - bodies and drops of fuel each have a fire model, with constants copied between them;
  - a drop's heat is `cool` for lava, `heat` for molten glass and fuel, and `cool` in seconds for tar.
- **Field lists kept by hand in about six places:** seven Rewind snapshot functions, `RUNTIME_MATERIAL_KEYS`, the
  save whitelist, Retry's reset. They disagree, which shows as faults:
  - Rewind doesn't restore `faceChar`, rubber's softening, blast wear, `shocked` and some of a fuel drop's state;
  - saves keep `melt`, `pits` and `blastWear` for some kinds of body and drop them for others;
  - `spent` is a number for acid and true or false for fuel, and `softFrom` is written by both etched metal and soft
    rubber;
  - `reactionsRunning()` (the level AI waits on it) ignores burning drops, cooling lava, melting glass and acid.
- **Adding a solid material touches about 15 files,** a drop kind about as many, and the WebGL liquids are full at
  12 layers.

The grid work of 2026-12-13 planned "reactions as data" (stage 4). It came out as two tables of numbers
(`CONTACT_RULES`, `CELL_RULES`) beside everything above, so the framework half of that plan is still open.

**What it costs.** It touches most of `js/physics/` and `js/render/` (about 15,000 lines), including the most
hand-tuned code in the game. The labs make that safe but slow: every stage has to come out identical first.

**What would not be worth doing:**

- **A rewrite from scratch.** The tuning is the game.
- **A rule engine that reads when/does conditions per cell each tick.** It is slow, and stage 4c already showed that
  the behaviours stay code. The plan below keeps behaviours as a small set of functions and moves only their numbers
  and their choice into data.
- **A world made of cells** (falling sand). It is the design that suits a graphics card best, and a different game.

## Where the time goes (measured 2026-12-18)

This PC, hidden browser pane (slower than a visible one), `js/dev/firespeed.js` and `js/dev/bench.js`.

| Scene | A step | A frame's drawing |
|---|---|---|
| `pile-lava`, 40 s (up to 962 bodies, burning) | 3.6 ms | 6.2 ms |
| `bigwood`, 30 s (one 832x448 block in 1,456 cells) | 0.62 ms | 0.90 ms |
| `campfire`, 30 s | 0.19 ms | 0.66 ms |
| `deepPool` (1,000 drops) | 1.33 ms | liquids 4.5 ms on the canvas, 1.1 ms with WebGL |

- **The pile's step:** about half is Box2D and its bridge (its own step 1.23 ms, writing positions back 0.42, passing
  changes in 0.13, contacts 0.10). The other half is material logic over bodies and touching pairs: `touchFire`,
  `conduct`, `cover`, `radiate`, the fuel drops' step. **The cell grids are about 1% of it.**
- **The pile's frame:** canvas calls (save, clip, fill, stroke, arc) are over a third, `render/materials.js` a
  quarter, the flames (`fire.js`, worked out cell by cell in script) a fifth, char a tenth.
- **The big block:** a third of its step is one function, `weakestCut`, run every tick for a loaded beam. A quarter
  of its frame is `crackTile` making crack pictures in script.
- **Liquids:** the same pictures cost 4 to 14 times less with WebGL than on the canvas (`pool` 2.2 to 0.65 ms,
  `threeKinds` 6.7 to 0.84, `scatter` 8.8 to 0.64).

Drawing costs more than simulating in the heaviest scene. The phone is measured below ("The phone baseline").

## The graphics card: what goes there and what doesn't

**Everything that is only looked at goes to the graphics card.** Bodies, their heat glow, char, wetness and acid
wear, the flames, the crack pictures, gas. This is where the measured time is, and the liquids show the size of the
gain.

**Everything that decides what happens stays in script, the same on every device.** Reasons:

- **There is too little of it.** The cells are 1% of a heavy step. If the whole 1600x900 world were cells of 8 px
  it would be 22,500 cells; one pass over them in script takes well under a tenth of a millisecond. Sending them to
  the card and reading the result back costs more than that.
- **The result has to come back.** Cells decide shapes, joints, lighting and what falls off, so the script needs
  them every tick. WebGL has no compute shaders and reads back slowly or a frame late; WebGPU reads back a frame
  late and is not on every phone.
- **Cards don't agree to the last bit.** Rewind is exact, level solutions are replayed step by step, and a shared
  scene should play the same everywhere. Different cards round differently, so a simulation on the card would play
  differently on different devices.
- **The slow half isn't the kind of work a card does well.** It is branching logic over pairs of bodies, not the
  same sum over a big grid.

**The design still fits a card**, which is what makes the drawing cheap: material state lives in flat number arrays
(below), and those are uploaded as textures as they are. Should the game ever grow to hundreds of thousands of cells,
the same arrays are what a compute pass would take.

**What else makes the simulation faster:**

1. **Numbers by index, not by name.** Hot loops read a material's properties from typed arrays by a kind's number,
   and a body's state from arrays by its slot, instead of `MATERIALS[meta.material]` and `customMeta` keys.
2. **Work follows activity.** Lists of the bodies, pairs and cells where something is happening; a cold scene costs
   nearly nothing. Today each tick visits every body and every contact.
3. **One read of the contacts a tick** instead of several calls into Box2D per contact (a small addition to the
   Box2D build, agreed 2026-12-18).
4. **Fixes the profile already shows:** `weakestCut` kept between ticks, snapshots that copy only what changed.
5. **Later, if phones need it** (stage 7): the core moved into WebAssembly beside Box2D, or the whole simulation
   into a worker so it runs beside the drawing. Both are big, and neither is decided here.

Targets: a heavy frame's drawing under 2 ms on this PC (6.2 now); cold scenes unchanged. The third, "the
material half of a heavy step at most half of today's", was for stage 0's prototype to confirm or drop: **it is
dropped as a target for the flat arrays and kept only for a pile of touching solids, with the one-read contact
pass** ("Stage 0 results": the pair rule is 6 to 7 times faster on flat arrays, but it is a tenth of the
heaviest step).

## The design

A new folder, `js/matter/`. "Matter" covers solids, drops, grains, gases and remains (the word
fire-and-materials.md already uses).

### 1. The registry: every kind defined once

One definition per kind: 11 solids, 11 drop kinds, 5 gases, the remains (ember, lump, bead, pebble) and `plain` (a
body with no material). Each has:

- **what it is:** name, phase (solid, liquid, grain, gas), label, emoji, hint, colour;
- **how it moves:** density, friction, bounce, drag, drop size;
- **how it holds heat:** conduct, spreads, specific heat, absorbs, air cooling;
- **what it does (traits),** each a named behaviour with its numbers:
  - burns (lighting point, cook, burn time and heat, how its cells burn, smoke, sound);
  - melts, softens, soaks;
  - is eaten by acid;
  - breaks (style, debris, note);
  - stops a blast;
  - floats, is magnetic, is torn by a black hole;
- **what it becomes and gives off (products):** wood to charcoal, ash and smoke; ice to water; water to steam and back;
  sand to molten glass to a bead; rubber to tar to a lump; lava to stone; acid on metal to hydrogen and slag;
- **how it looks:** its surface painter, flame and ember colours, burn look, liquid look, flash, sound.

At start the registry is compiled into what the fast paths need: a number for each kind, a typed array per
property, sets as bit flags (chars, grain, magnetic, acid-proof), the table of pair rules, and a small texture of
looks for the shaders. It is also checked: every product exists, every fuel has its burn numbers, every liquid has a
look. A kind that is incomplete fails at start, not in the middle of a Rewind.

Adding a material becomes one definition, plus a behaviour function only if it does something no other kind does.

### 2. State: every field declared once

Each piece of material state is declared once: its name, type, whether it is per body or per cell, whether Rewind
and saves keep it, what Retry sets it to, and how a body's value comes from its cells (mean, most, any).

From the declarations come the storage, the Rewind snapshot and restore, what saves keep, Retry's reset, the lab
fingerprints, the F3 overlay and the texture layout. The six hand-kept lists go, and with them the faults listed
above.

Storage is flat arrays:

- **per body:** one typed array a field, by the body's slot;
- **per cell:** all grids' cells in pages of a few big arrays (a body with cells holds a rectangle of them), a plane a
  field: heat, fuel, wet, state, eaten, and material (for mixed bodies);
- **drops** are bodies with a smaller set of fields.

`customMeta` keeps working through the port (as "body values stay, derived" did for the grid), so modules move over
one at a time.

### 3. Reactions: three tables and a few functions

- **Pair rules:** what happens where two kinds touch. `CONTACT_RULES` grown to cover what lives in `fuels.js`,
  `fluids.js`, `acid.js` and `glassworks.js`, looked up by the two kinds' numbers.
- **Behaviours:** the functions that run a trait on a body or its cells: heat, cook and light, burn, smoulder, melt,
  soften, soak and dry, be eaten, fuse. Their numbers come from the registry. Bodies' fire and drops' fire become one
  behaviour.
- **Products:** one place makes what a reaction leaves, under one set of budgets (today's caps, gathered: 40 remains,
  90 ash, 120 tar, 120 cinders, 160 slag, and those for molten glass and beads).
- **Across a gap:** radiant heat, the plume, gas, blasts and black-hole heat register as sources on one grid of what
  is near.
- **Hooks** for what is not a rule: TNT going off, a balloon popping, lava pooling and crusting, glass blowing.

### 4. Looks: one description, drawn by WebGL

- **One WebGL picture for the scene:** liquids (already there), bodies, flames and gas share one context (phones
  allow few, and textures can't be shared between them).
- **Bodies:** each body's outline as triangles, kept until its shape changes, all drawn in a few calls. Its surface
  comes from a picture painted once by today's painters and kept in an atlas, so the look stays as it is without
  rewriting the painters as shaders. Heat glow, char, wetness and acid wear are added in the shader from the cell
  texture.
- **Flames and crack pictures** are worked out in shaders instead of in script.
- **The canvas stays as the fallback,** with the plain look that Low graphics has now. New looks are written once,
  for WebGL (agreed 2026-12-18): this is how the second renderer stays cheap to keep.
- **Quality settings change only what is seen** (flame detail, sparks, sharpness). The simulation is the same on
  every device, or levels and shared scenes would play differently on a phone.

## Stages

Each stage ends with the labs (`holelab`, `checkLevels`, `firelab`, `checkSolutions`: all `[]`), its numbers in this
file, and a commit. Stages 1 to 5 change nothing that happens, except fixes named as such.

0. **Measure and guard.**
   - A phone baseline: the game's own Benchmarks presets on a real phone, and the labs under a slowed-down
     processor.
   - A Rewind round-trip check for every lab scene (step, snapshot, step on, restore, step on: the same
     fingerprint). It will show the gaps listed above. **Built 2026-12-18: `js/dev/rewindlab.js`.**
   - A picture comparison for the WebGL drawing (the canvas copied and compared, within a tolerance). **Built
     2026-12-18: `js/dev/piclab.js`.**
   - A prototype of the contact pass on typed arrays, to confirm or drop the speed target before building on it.
     **Built and timed 2026-12-18: `js/dev/pairproto.js`.** What each found is in "Stage 0 results".

   **0b. The write-back from Box2D** (decided 2026-12-18: before the drawing; it needs nothing from stages 1
   and 2, so it comes first). After every step the game reads each moving body's state with one call into Box2D
   and then moves every corner of every part in script (`moveTo` in `box2d/step.js`). On the phone that is a third
   of Liquids' step. Two fixes, each measured on the phone before and after, with the speed caps logged:
   - **One read of all bodies' states instead of a call a body: built 2026-12-18.** No rebuilt
     file was needed: the shipped one has a `BodyStateBuffer` (bodies registered once, then position, angle
     and speeds of all of them in one call, as the float32 numbers Box2D itself keeps). Each body's slot in it
     is its place in `b2.bodies` (`body.js`), and `step.js` reads the block. Most of the old cost was not the
     read but handing the body's id across at every call (88 of 106 ns on the PC).
     - The same numbers: every value of every body equal to the old read's, also after bodies were taken out,
       put back, rebuilt, fixed and freed in a mixed order, and past 2,048 bodies where the buffer grows. The
       four labs: `[]`.
     - On the PC (150 steps, three rounds): the read itself went from 0.14–0.16 ms to 0.013–0.015 in Liquids,
       0.09–0.11 to 0.01 in Ropes, 0.07 to 0.006 in Fire; the whole write-back from 0.31–0.36 ms to 0.21–0.24,
       0.18–0.19 to 0.12, and 0.15 to 0.095. That is a third of the write-back and about 4% of Liquids' step.
     - On the phone (old code from the live site, then the new from this PC over `adb reverse`, minutes apart,
       same speed caps, thermal status 0; 120 steps with no frames drawn, ms a step):

       | | Write-back, old | New | The read: a call a body | One read | Corners alone | A step, old | New |
       |---|---|---|---|---|---|---|---|
       | Liquids | 5.99 | 4.46 | 1.6 to 2.0 | 0.20 | 2.9 to 3.2 | 22.4 | 22.0 |
       | Ropes | 3.64 | 2.48 | 1.2 | 0.14 | 2.0 | 9.3 | 8.2 |
       | Fire | 2.25 | 1.70 | 0.65 | 0.07 | 1.1 | 11.4 | 10.8 |

       The game's Benchmarks at High with the new code: 58, 36, 34 and 21 fps, against 83, 33, 31 and 21 with
       the old under the same caps. (Shapes is not slower: the screen ran at 60 Hz this time and at about 90
       before, and the same 7 ms of physics a step.) So the read is a quarter to a third of the phone's
       write-back, and taking it away gives 3 fps in Liquids and Ropes and nothing in Fire.
   - **Corners moved only when needed: not built, moved to stage 2.** What is left of the write-back is the script moving every
     corner, axis and bounding box (41% of the old write-back on the PC). Not moving them until something reads
     them can't give the same last bits: today each step turns the corners a little from where the last step
     left them, and one turn over several steps rounds differently (around 1e-13 px). So it is only for bodies
     whose corners nothing in the simulation reads (drops, to be checked). On the phone the corners are now
     70 to 80% of what is left of the write-back: 3 ms of Liquids' 22 ms step, 2 of Ropes' 8, 1 of Fire's 11.
     But only part of that can be had: a body whose corners or bounds are read every step or frame (to draw
     it, to cull it, by a tool) gains nothing, and who reads them for drops and rope links isn't audited. Decided
     2026-12-18: it waits for stage 2, where the corners move into flat arrays anyway.

   Both must leave the simulation the same to the last bit (`holelab`, `firelab`, `checkLevels`,
   `checkSolutions`: `[]`).
1. **The registry.** `js/matter/` with every kind. The old tables are made from it first, so nothing can change;
   then their readers move to it and the tables go. Name checks become properties, a module at a time: physics,
   then drawing, then tools, toys, sound and UI.
2. **State.** Field declarations; Rewind, saves and Retry made from them (the Rewind and save fixes are named
   changes here); the keys that collide renamed, with old saves still loading; then storage moved to the flat
   arrays behind the same names, and cells into pages. The corners come with it (from stage 0b): moved only
   when something reads them, where the simulation doesn't. **Declarations and the lists made from them: built
   2026-12-18, changing nothing. The Rewind and save fixes and the renames made the same day, the lazy corners
   not (nothing qualifies), and the flat arrays wait: "Stage 2 results".**
3. **WebGL drawing** (first, as decided: the biggest measured gain). One context with the liquids moved in; bodies
   with their kept pictures; heat, char, wet and wear from the cell texture; flames, cracks and gas in shaders; the
   canvas fallback. Measured on the phone at the end.
4. **Reactions.** All pair rules in one table; behaviours taken out of `materials.js`, `burning.js`, `fuels.js`,
   `acid.js` and `glassworks.js`; one maker of products; one grid of sources; `reactionsRunning()` made from the
   active lists (a named fix for the level AI). **Designed 2026-12-18 ("Stage 4: reactions (design)"): three parts (one table
   of pair rules, products and budgets in one place, a kind's own tick as hooks); behaviours as separate functions,
   one fire and one grid of sources not built, for the reasons given there. Built 2026-12-18 ("Stage 4 results"):
   the three parts, nothing changed; `reactionsRunning()` and five more named changes listed, not made.**
5. **Speed in script.** Active lists, reads by index, the one-read contact pass (with the rebuilt Box2D file),
   `weakestCut` kept, lighter snapshots (the write-back from Box2D moved to stage 0b). Measured
   against the targets, and on the phone, warm. What stage 0's prototype says to expect on this PC, in the
   heaviest lab scene (`pile-lava`, a 2.0 ms step): reads by index take 0.1 to 0.2 ms off the pair pass, and
   reading the contacts is another 0.23 ms that one read could cut. Together that is at most 15 to 20% of that
   step, and nothing in a scene without a pile of touching solids (`bigwood`). So the order inside this stage
   is: the one-read contact pass and `weakestCut` first, each measured on the phone, and reads by index
   wherever stage 2 has already put the state into arrays. It is not a reason to move state into arrays by
   itself.
   **Measured and designed 2026-12-18 ("Stage 5: speed in script (design)"). Half one built: the contacts read
   from Box2D's structs in place, no rebuilt file needed ("Stage 5 results"). On the phone the contact read is
   three times faster too. Half two, on stage 4's layout: the material snapshot keeps only the rows that hold
   something (Rewind's history 55 to 24 MB in `pile-lava`); active lists, reads by index and `weakestCut` kept were
   measured and not built (a cold scene's cost is the contact walk; 0.1 ms in `pile-lava` at most; `weakestCut` is
   0.014 ms a step at most now).**
6. **Changes to what happens,** each offered on its own:
   - small pieces on the cell model (one model; the whole-body paths go);
   - one acid model (metal's pits become eaten cells);
   - one heat for drops;
   - mixed-material bodies (decided 2026-12-13: painting cells, welding, mass from the cells);
   - terrain that burns, melts and is eaten (decided 2026-12-13, not built);
   - ash and cinders as light particles instead of bodies, for bigger scenes;
   - new kinds of matter;
   - electricity (asked about 2026-12-18, not decided): it needs a "conducts" property for every kind, state
     that Rewind and saves carry, and pair rules, so it fits after stages 1 and 2 and best after 4, as the first
     new thing built on the framework. It doesn't need the drawing or the speed stages. **Chosen by the user
     2026-12-18 ("start with electricity"); designed in `docs/electricity.md`** (three models measured, a
     recommended first version, questions for the user). `conducts` is on every kind and the electricity lab's
     prototype is built; nothing that happens changed.
7. **Only if phones still fall short:** the core in WebAssembly, or the simulation in a worker.

## Risks

- **The estimates are estimates.** Only the drawing has a measured precedent (the liquids). Stage 0's prototype
  has now measured the flat arrays (2026-12-18, "Stage 0 results"): the rule for two solids touching runs 6 to 7
  times faster on them (172 to 258 ns a pair down to 26 to 45), but that rule is only about a tenth of the
  heaviest step, so the whole saving is 0.14 to 0.21 ms of `pile-lava`'s 2.0 ms step on this PC and nothing in
  `bigwood`. **The speed target for the material half is dropped as a reason for the flat arrays.** They are
  still worth building for what stages 2 and 3 need them for (state declared once, Rewind and saves made from
  the declarations, cells uploaded as textures); stage 5 shrinks to the one-read contact pass and the fixes,
  with reads by index as a by-product. Not measured: the same prototype on the phone, where reading objects
  may cost more against the rest.
- **Bigger scenes are bounded by Box2D too,** half of a heavy step. The framework doesn't touch that; fewer bodies
  (stage 6's particles) and stage 7 do.
- **Hooks can swallow the tables.** If a kind needs a hook for most of what it does, the registry is only a level of
  indirection. Each stage counts the name checks left as its measure.
- **WebGL on phones varies.** One context, a lost-context path and the canvas fallback are part of stage 3, not
  extras.
- **The phone is a fast one.** An Honor Magic V2 is a flagship; a mid-range phone will be slower than what is
  measured on it. Its inner screen has far more pixels to fill than the outer one, so the two can come out
  differently.

## The phone baseline (stage 0, measured 2026-12-18)

Honor Magic V2 (VER-N49, Android 16, Chrome 158), driven from the PC over USB, the live site at commit 4623d54.
Inner screen (unfolded), 718x652 CSS pixels, 120 Hz. The outer screen is not measured yet.

**The four Benchmarks** (the game's own, 10 s each). `cpu` is the script's time a frame, `phys` the physics' part
of it, `speed` under 100% means slow motion.

| Inner screen | Shapes | Liquids | Ropes | Fire |
|---|---|---|---|---|
| High (canvas 1436x1304): fps | 80 | 48 | 37 | 34 |
| High: cpu / phys ms a frame, speed | 8.0 / 4.7, 100% | 19.7 / 16.3, 80% | 19.9 / 11.4, 99% | 28.0 / 15.8, 87% |
| Low (canvas 718x652): fps | 88 | 53 | 51 | 61 |
| Low: cpu / phys ms a frame, speed | 6.6 / 4.0, 100% | 17.4 / 16.1, 88% | 13.0 / 8.5, 100% | 14.2 / 10.4, 100% |
| Low, phone warm (thermal status 2): fps | 49 | 41 | 43 | 53 |

- **At High only Shapes reaches 60.** At Low, Fire does too, and Liquids and Ropes come close.
- **Liquids is held back by physics, not drawing:** about 16 ms of physics a frame at either quality, with 3 ms or
  less of drawing. WebGL bodies will not help it.
- **Fire and Ropes need both.** At High, Fire spends about 10 ms a step and 12 ms a frame drawing; Ropes about 7 and
  8.5.
- **Heat matters.** After a few minutes of benchmarks the phone reported thermal status 2 (its skin at 40 °C) and
  the same physics took up to twice as long: Shapes' went from 4.0 to 11.9 ms a frame. The first High run's thermal
  status wasn't read; the Low run was at status 1. A phone target has to hold when the phone is warm.

**The phone caps its own speed, and that moves every number.** Later the same day the same High run gave 83, 33, 31
and 21 fps (the three heavy scenes twice, 1 fps apart), with thermal status 0 and the phone cool (skin 35 °C).
The cause was readable over adb: the phone held its cores at about two thirds of their top speed
(`scaling_max_freq` against
`cpuinfo_max_freq`: 2.23 of 3.19 GHz, 1.79 of 2.80, 1.34 of 2.02), idle or busy, with no cooling device active.
The caps weren't read during the morning's runs, so it isn't known whether they were lower then or absent.
Nothing was changed on the phone between the two sessions (the user, the same day), so the caps move by
themselves. From
now on every phone run records the caps next to the thermal status, and two runs are only compared when both
match. A target has to hold under these caps: they are how the phone runs on an ordinary day.

**Where the physics goes on the phone** (Liquids, Ropes and Fire at High, under the caps above, `stepTimes` in
`box2d/step.js`, ms a step):

| | Bodies | A physics step | Box2D's own step | Writing back | Passing in, joints, contacts | The game's own passes |
|---|---|---|---|---|---|---|
| Liquids | 1,564 | about 21 | 12.3 | 6.6 | 1.4 | under 1 |
| Ropes | 1,145 | about 8.6 | 2.9 | 3.9 | 1.1 | under 1 |
| Fire | 644 | about 12.3 | 3.9 | 2.6 | 0.7 | about 5 |

- **Liquids and Ropes are Box2D and the bridge, almost entirely.** The material framework's script changes (flat
  arrays, active lists) cannot speed them up; only Fire has a real share of material logic, about two fifths.
- **Writing back is the cheapest big win.** Copying each body's position, angle and speeds out of Box2D costs 3 to 4
  microseconds a body on the phone: a third of Liquids' step, and more than Box2D's own step in Ropes. It has two
  parts. On the PC (the same three scenes, 300 steps each, no frames) the call into Box2D for each body is 46% of
  it in Liquids, 76% in Ropes and 48% in Fire; the rest is the script moving every corner of every part (about ten
  a body, every body awake). On the phone the corners weigh more: about half of the write-back in all three scenes,
  the calls 27 to 33% (stage 0b has the table). Stage 0b replaced the calls with one read.
- **Box2D's own step is the rest of Liquids:** 12 ms for about 1,500 drops. The game ships the `compat` build of
  box2d3-wasm, with no SIMD. A SIMD build is the candidate to measure in stage 0, with one condition: it has to
  give the same results to the last bit as the build without, or every device has to run the same one, or level
  solutions and shared scenes stop matching between devices.

**The same scene on both machines** (`pile-lava`, its first 20 s, `firespeed.js`, ms):

| | A step | Box2D's own step | Writing back | Passing in | The rest (material logic) | A frame's drawing |
|---|---|---|---|---|---|---|
| PC (three runs) | 2.0 to 2.1 | 1.0 | 0.25 | 0.07 | about 0.7 | 3.7 |
| Phone (two runs, thermal status 1) | 11.1 to 11.9 | 3.3 | 2.5 | 0.5 | about 5 | 18.0 to 19.7 |
| Phone against PC | 5.5x | 3.3x | 10x | 7x | 7x | 5x |

- **The phone is about 5 times slower than this PC,** in the step and in the drawing alike.
- **Script suffers more than WebAssembly:** Box2D's own step is 3.3 times slower, the game's script 7 to 10 times.
  That is evidence for stage 7 (the core in WebAssembly), and it puts the bridge on the list: writing positions back
  into the game's bodies is 2.5 ms a step on the phone, a fifth of the step.
- **Drawing costs more than simulating here too:** a frame at 60 a second has 16.7 ms, and this scene takes about
  11.5 for the step and 19 for the drawing.
- (The PC figures in "Where the time goes" above are from a 40 s run with the profiler on, while other work ran on
  the machine. These are the quieter ones.)

**The simulation is the same on both.** All 76 saved level solutions replay on the phone (`checkSolutions()`:
`[]`, in 61 s), and the fire lab's fingerprints of `campfire`, `stack` and `pile-lava` (20 s, no frames drawn)
are the same on the phone and the PC to the last bit.

**Looked into in stage 0 (found 2026-12-18):** with a frame drawn after every step, `pile-lava` peaked at 906
bodies on the PC and 944 on the phone; with no frames it was 944 on both. It is not the drawing: the PC's 906 was
measured in a page where `js/main.js` had not run ("Stage 0 results", the last part).

**Still to measure:** the outer screen (folded): the phone has to be folded by hand while the game is open, and
that didn't happen on the day. And the morning's runs again with the speed caps read, to know what they were
measured under.

## Stage 0 results (2026-12-18)

The four pieces left after the phone baseline and stage 0b. Each has its design first (written before the code),
then what it found. The code is under `js/dev/` and the game loads none of it. The game's own files changed in
two ways, neither of which changes play (the four labs are `[]`): three functions the game never calls, for the
picture lab to start drawing state over (`startFlamesOver` in `render/fire.js`, `startCellsOver` in
`render/cells.js`, `startBurnLookOver` in `render/burn-look.js`), and one line in `physics/burning.js` that
makes the test benches repeat (under "The picture comparison", point 3).

### The Rewind round-trip check (`js/dev/rewindlab.js`)

**Design.** For every scene of the fire lab and the hole lab: step to a checkpoint, then

1. note everything the bodies and joints hold (every number, flag and text in `customMeta`, the body's own
   size, mass, grip and bounce, a hash of its cells, each joint's length and stiffness, the gas totals, the holes);
2. restore the newest Rewind snapshot, the way Resume does, and note everything again;
3. step on M steps and take the fingerprint;
4. restore the same snapshot again, note everything a third time, step the same M steps, fingerprint again.

What "the same" means here:

- **A snapshot keeps positions, angles and speeds as float32,** so a restore moves every body by up to half a
  float32 step (about 0.00003 px at x = 800). That is how Rewind is built, not a fault, so the check doesn't
  compare the world before a restore with the world after it on those six numbers. It checks only that they
  come back as the snapshot's own float32 numbers.
- **"Not restored"** is a field that differs between the second and the third note: both are the world just
  after restoring the same snapshot, so every field should be equal to the last bit. A field that differs was
  changed in the M steps and not put back. This is the list the check is for.
- **"Changed by the restore"** is a field that differs between the first and the second note: restoring the
  moment the game is at should change nothing but the float32 rounding. What does change is something a snapshot
  doesn't hold and a restore resets.
- **The continuation** (the two fingerprints) is reported but can't be asked to match in every scene: Box2D
  keeps state the snapshot doesn't hold (the impulses it starts each contact from, the order of its contacts and
  bodies), so two runs from the same restored snapshot can part in the last bits and, in a pile, visibly. The
  check reports whether the fingerprints match and how far the bodies ended apart, and marks a scene where they
  part although every field came back: there the cause is outside what the check can see (Box2D's own state, or
  state kept in a module, such as sparks in flight).

The random numbers (the physics' own stream and `Math.random`) are started again from the same seed at each
restore, the clock stands still (as in the hole lab), and the fire lab's own timed events and held torches are
put back to where they were, so the two runs are given the same inputs. A checkpoint is always after a scene's
last event, so no event makes a body twice.

**What it found** (2026-12-18, `await rw.check()`, kept in `dev/lab/rewind-stage0.json`): 237 scenes (the fire
lab's 83, 110 levels, 44 of the hole lab's presets, benchmarks, hole scenes and played levels) in 54 s, no
errors. Checkpoints at 4, 12 and 30 s after a fire scene's last event and at 2 and 5 s in the others; 120 steps
on.

- **The continuation is the same in 57 of 237** (2 of the 83 fire scenes, 44 of the 110 levels). Where it
  parts, the bodies end 0.66 px apart at the median, more than 1 px in 85 scenes, 392 px at most.
- **21 scenes are clean:** nothing but the step counter and last-bit rounding fails to come back. 216 have a
  field that isn't restored. One, `preset:cradle`, parts although every field came back: state outside what the
  check sees (Box2D's own).
- **Not restored** (scenes it shows in | most bodies in one scene | an example, after the first restore > after
  the second):

  | Field | Scenes | Bodies | Example |
  |---|---|---|---|
  | `state.stepCounter` (never rewound; rules staggered by it then run at other ticks) | 237 | | 420 > 540 |
  | a body's corners (see below) | 215 | 1,170 | up to 0.000016 px in `hole:crates` |
  | `wasConsumed` | 80 | 108 | water, not set > true |
  | the grid's `spare` array | 57 | 11 | |
  | `faceChar` | 54 | 262 | `tuz` wood 0.026 > 0.076 |
  | `depth` (how deep under cover) | 53 | 243 | `pile-lava` coal 8 > 7 |
  | `litTick`, `litX`, `litY` (when and where it caught) | 39, 34, 34 | 130 | coal 1107 > 1167 |
  | `hottest` | 38 | 150 | |
  | ash: `ashRide`, `lift`, `lean` | 38, 32, 31 | 58 to 81 | `ashRide` 1.04 > 0 |
  | `fireThick`, `fireThickOf` | 27 | 192 | coal, not set > 16.2 |
  | a shrunk body's `area` and `mass` | 23 | 93 | `tuz` rubber 445.9 > 446.0 |
  | `smother` | 15 | 16 | wood 0 > 0.5 |
  | rubber softening: `friction`, `frictionStatic`, `restitution`, `soft`, `softFrom` | 13, 13, 8, 8, 6 | 95 | grip 1 > 1.07, bounce 0.92 > 0.81 |
  | tar: `tarDue`, `tarFrom`, the cells' `tarLeft` | 6, 3, 3 | 163 | |
  | `nextFractureAt` | 10 | 51 | 21 > 171 |
  | etched metal: `etchRough`, its corners | 5, 2 | 3 | 0.2 > 0.25; 62 corners > 64 |
  | `popAt` (coal), `near`, `meltTouch`, `moltenNear`, `chill`, `melt`, `slagDue` | 4, 4, 1, 1, 1, 1, 1 | up to 34 | |
  | acid drops' `strength` | 3 | 28 | not set > 1 |
  | `blastWear`, `streakUntil` | 1 | 1 | `paper-fuse`, not set > 0.6 |
  | `shocked` | 1 | 1 | `preset:shredder` 0.27 > 0.21 |
  | note blocks: `chimeLit`, `_lastRing`, `flash` | 1 | 3 | `level:77` |

  The gaps named before the check are all there (face char, rubber softening, blast wear, `shocked`). The fuel
  drops' own state (hot, burning, doused, spent) does come back in these scenes: only acid's `strength` is
  listed.
- **Changed by restoring the moment the game is at:** `hottest` set back to the body's mean heat (70 scenes, up
  to 370 bodies); the gas totals (smoke in 62 scenes, steam 18, soot 10, hydrogen 9, fumes 8: gas is kept every
  few snapshots, so an older field comes back); the cells' mean heat and `heat` (44); `pooled` on lava (23, up
  to 300 drops, true > false); acid's `strength` (14); the cells' fuel (11); ash's `fade` (4); in `tuz` two
  burning tar lumps put out; a slowed body's `timeScale` back to 1 (`play:98`).
- **A gap that wasn't on the list: the corners.** After two restores of one snapshot a body's place and angle
  are equal to the last bit, but its corners are not (82 of 85 bodies in `hole:crates`, up to 0.000016 px).
  `moveTo` (`physics/box2d/step.js`, lines 116 to 138) turns the corners each step by the turn since the last
  one, worked out from Box2D's float32 cosine and sine, so the corners carry the rounding of every turn since
  the body was made, and Rewind, which sets place and angle, can't put that back. Far too small to see, but
  anything worked out from the corners can part in its last bits after a rewind. Stage 2 moves the corners
  anyway; working them out from the place and angle each time, not from the last step's corners, would close
  this.
- **For stage 2,** which makes Rewind from the field declarations: this table is the list of what the
  declarations must cover, and `check()` is the test that they do (every row gone but the step counter). Whether
  the continuation can then match everywhere depends on Box2D's own state, which the cradle shows a snapshot
  doesn't hold.

### The picture comparison (`js/dev/piclab.js`)

**Design.** `picture(scene, seconds)` builds a fire lab scene, steps it to a fixed step and draws frames the way
play does, but with what a frame depends on pinned: `Math.random` seeded, the clock that frames read
(`performance.now`) advancing a sixtieth of a second a frame from 0, and 60 frames drawn before the one that is
kept, because flames and particles carry state from frame to frame. The game's canvas is then copied to a second
canvas with `drawImage` and only that copy is read (`getImageData` on the game's own canvas would move it off
the graphics card for good). `compare(a, b, { tolerance })` counts the pixels where any channel differs by more
than the tolerance and returns their share, the largest difference, the mean difference and the box they lie in;
`saveDiff` writes a picture of where they are to `dev/lab/`. For two renderers, `picture` takes a `setup`
function that runs before the scene is built (to choose the renderer) and the two pictures are compared.
`selfTest()` is the proof: a scene against itself (no difference) and against the same scene with one more body
in it (a difference, in that body's box). `repeats()` draws every scene twice in a row and once more after
another scene, and lists the ones that don't come out the same.

**What it found.**

- **The proof holds.** `selfTest()` on `campfire` (8 s), `pile-lava` (12 s), `bigwood` (10 s) and `tyre-tar`
  (12 s), canvas 1536 x 1152: the scene against itself 0 differing pixels, largest difference 0; against the
  scene with a green 40 px block added, 1,656 differing pixels (0.094% of the picture), largest difference 207
  to 209 of 255, all inside a 43.8 px box at the block; with a tolerance of 255, none.
- **It did not hold at first, for three reasons, each a finding:**
  1. **Flames.** `render/fire.js` keeps its heat grid, sparks, flicker count, last clock reading and its own
     random numbers from frame to frame and from scene to scene. A burning scene drawn twice differed in 1,522
     pixels (largest 246). `startFlamesOver()` was added to `render/fire.js` for the lab; the game doesn't
     call it.
  2. **Scratch pictures that only grow.** `render/cells.js` (`pic`, line 8) and `render/burn-look.js`
     (`scratch`, line 186) each stretch a corner of a shared scratch picture over a body with smoothing on.
     What a bigger body left in the picture shows along the bottom and right edges of a smaller body's glow and
     char: `campfire` drawn after `bigwood` differed in 828 pixels of its log (largest 49). This is a small
     fault in what the game draws, not only in the lab; the liquids had the same one (commit 803ee61).
     `startCellsOver()` and `startBurnLookOver()` were added for the lab. Not fixed in the game.
  3. **The simulation itself, in the test benches only.** Every 7th run in a row of `campfire` came out
     different (at 10 s `31:6177510822bb461b` instead of the baseline's `31:e9762ea739eecf66`; the same in the
     code at HEAD). `physics/burning.js` allows 6 shrinks a tick and remembers the tick of the last one
     (`shrinkTick`, `shrinksNow`, lines 84 to 85 and 125 to 129). The benches start `state.stepCounter` at 0 for
     every scene, so the same tick number comes round again, the count carries on from the last run, and the
     7th run's kindling is refused its shrink at step 365. The game never starts the step counter over, so play
     is not touched. **Fixed with one line** (`shrinkTick = -1` in `forgetLetGo()`, which a cleared world already
     calls): 16 runs in a row then gave the baseline's fingerprint, and the four labs are `[]`. This may be
     part of the "burst of mismatches" that `CLAUDE.md` puts down to a module that timed out.
- **Twice in a row is the same picture; after another scene often not.** `repeats()` over the 83 fire lab scenes
  at 8 s (37 s): drawn twice in a row, all 83 are the same to the last bit (in a page just opened 82: `acid`
  differs the first time it is ever drawn). Drawn again after a different scene, 42 of 83 differ in a page just
  opened and 35 once every scene has been drawn; the world is the same every time (the fire lab's fingerprint),
  so it is drawing code keeping something. Seen: `stack` after `plank-front` 27 pixels (largest 9), `tower`
  after `bridge` 74 (9), `oil-slick` after `oil-water` 671 (1), `gas-pop` after `etch-tub` 362 (226: gas flashes
  are timed by the clock, which the lab starts at 0 for each picture). `render/fire.js`'s own scratch pictures
  (lines 601 and 664) grow the same way as the two above. Not chased further.
- **So the rule for a comparison is:** take the two pictures one straight after the other, the same scene, with
  nothing drawn between (for two renderers: `picture(s, t, { setup: a })`, then `picture(s, t, { setup: b })`,
  and to be safe one throwaway `picture(s, t)` first). The WebGL stage should clear or size its scratch pictures
  exactly, which removes the cause.
- **The canvas's size is not held.** The game makes the canvas less sharp when frames are slow
  (`render/resolution.js`); pictures were 1536 x 1152 or 1024 x 768 on different loads of the page. `compare()`
  refuses two pictures of different sizes.

### The contact pass on typed arrays (`js/dev/pairproto.js`)

**Design.** A throwaway. The hot rule of the pair pass is two solid things touching (`touchSolids`: `cover` twice,
`touchFire`, `conduct`). The prototype holds two versions of exactly that rule:

- **the reference:** a copy of today's code, reading bodies and `customMeta` as the game does;
- **the flat one:** the same sums on typed arrays by a body's slot (heat, hottest cell, burning, fire strength,
  position, side, area, mass, heat store, material number and flags) and material properties in typed arrays by
  the material's number, with the pairs as two slot numbers in an `Int32Array`.

Every materials tick of a running fire lab scene, the pairs are captured from `eachContact` and both versions run
on them, in turns, writing to their own scratch arrays. Their results are compared (cover, roof, load, depth,
feed, source and the heat flows must be equal to the last bit, or the timing means nothing), and each is timed.
Filling the flat arrays from the bodies is timed apart: in the framework the state lives in the arrays, so that
cost goes; until then it is the price of a halfway design. `firespeed.profile` gives what today's whole pair
pass (`touchPair` and what it calls) costs in a step, to set the saving against. Not copied: the rules for lava,
water, sand and fuel drops, and reading where two bodies touch for a body with cells (the prototype counts how
many pairs need each).

**What it found** (2026-12-18, this PC, hidden pane; `await pp.measure(scene, 20)` and `await pp.today(scene,
20)`, each run two or three times).

- **The two versions agree to the last bit** on every pair of every tick (0 mismatches), and the scene ends
  with the baseline's fingerprint (`pile-lava` `944:9e17a7beca6a8380`), so the prototype doesn't disturb the
  run.
- **`pile-lava` (944 bodies at most):** 2,012 touching pairs a tick, 1,976 of them two solids, 318 heat flows.

  | | A tick | A pair | A step (a tick is every other step) |
  |---|---|---|---|
  | Today's rule, on the bodies | 0.34 to 0.51 ms | 172 to 258 ns | 0.17 to 0.25 ms |
  | The same on flat arrays | 0.05 to 0.09 ms | 26 to 45 ns | 0.03 to 0.04 ms |
  | Filling the arrays from the bodies (the halfway design's cost) | 0.11 to 0.18 ms | | 0.05 to 0.09 ms |

  So the rule runs 5.7 to 7.1 times faster, and a step is 0.14 to 0.21 ms shorter (0.09 to 0.12 if the arrays
  have to be filled from the bodies every tick).
- **Against the whole step** (`today()`, the browser's profiler): `pile-lava`'s step is 2.03 ms. Box2D itself
  is 1.05 of it. `stepMaterials` is 0.59 with everything it calls: reading the contacts out of Box2D 0.23
  (`readManifold` 0.10, `fetchContact` 0.07, the walk 0.06), `touchPair` and what it calls 0.24 (of that the
  fuel drops' rule 0.07), radiant heat 0.04, the rest burning and the fuels' own step. The saving is 7 to 10%
  of the step and a quarter to a third of the material part.
- **`bigwood` (293 bodies, one big burning block):** 584 pairs a tick, but 513 are lava on lava and 68 lava on
  a solid; only 2 are two solids. The rule costs 0.001 ms a tick there: nothing to save. Its step is 0.39 ms,
  `stepMaterials` 0.08 of it.
- **Conclusion: the target is dropped for the flat arrays.** "The material half of a heavy step at most half
  of today's" would mean 0.59 ms down to 0.30 in `pile-lava`. Reads by index give 0.14 to 0.21 of that; the
  one-read contact pass would have to give the rest from the 0.23 ms of contact reading, so only the two
  together can reach it, only in a scene that is a pile of touching solids, and it is then 0.3 ms of a 2 ms
  step, half of which is Box2D. The flat arrays stand on what stages 2 and 3 need them for, not on speed. The
  "Risks" and stage 5 texts say the same.
- **Not measured:** the prototype on the phone (objects may cost more there against the rest), and the rules
  it doesn't copy (lava, water, sand, fuel drops: 36 of `pile-lava`'s 2,012 pairs, nearly all of `bigwood`'s).

### The 906 against 944 oddity

**Found: it is not the drawing.** The 906 was measured in a page where the game had not started.

- In a started page `fingerprints(['pile-lava', 'campfire'], 20)` gives `909:fd01a271732fffe5
  944:9e17a7beca6a8380` and `31:e9762ea739eecf66 35:1aa84e81a305756c` (the baseline's), the peak is 944, and all
  of it is the same with a frame after every step, with none, with the menu's demo running or stopped.
- In a page where `js/main.js` never ran (its request timed out on a server just started: the "Loading…"
  cover stays and `state.mode` is `null`) the same scenes give `906:0396f7fed507b51c 864:eabd430245ae2209` and
  `31:e9762ea739eecf66 34:0b123e1c56140383`, peak 906, again with frames or without. The lab's modules load by
  themselves, so it runs there, but none of `main.js`'s start-up calls have been made.
- Which call: a page with `index.html`'s markup and no `main.js` gives the 906 fingerprints to the bit; after
  `initCollisions()` only `campfire`'s 20 s mark moves; `initGas()` changes nothing; after `initFuels()`
  (`js/main.js`, line 75) everything is the baseline's. `initFuels()` hands the fuels' hooks to
  `physics/materials.js` (`setFuelHooks`, line 1189); without them `fuel` is `null` and the branches at lines
  1740, 2061 and 2118 are skipped: rubber gives no tar, nothing sheds cinders, no drop burns. Fewer bodies
  are made, hence 906.
- **The guard:** `gameStarted()` in `js/dev/holelab.js`, called when the hole lab, the fire lab, the Rewind
  check and the picture lab build a scene: it throws if `state.mode` is `null`. (The level AI had the same guard
  already, `booted()` in `js/dev/levelai/harness.js`.) Nothing in the game changed.
- **A side finding:** a copy of the code under `dev/lab/<name>/` (`firespeed.compare`) is only ever imported,
  so it always runs without the start-up calls: those comparisons time a game without fuels, gas and impact
  rules, both copies alike. The guard lets a copy through (it could not pass). Worth a line where
  `CLAUDE.md` describes comparing with older code.

## Stage 1: the registry (design)

Written 2026-12-18, before the code. The counts below are taken from the code at `f7eda4b` (with stage 0b's
uncommitted files beside it, which touch no kind), not from the inventory above.

### One kind's definition

A kind is one plain object in `js/matter/`, keyed by its name, holding values only (no functions, nothing
imported from `physics/`, `render/` or anywhere else in the game, so `js/matter/` sits below every other module and
can't be part of an import cycle):

```js
wood: {
    phase: 'solid',
    // What MATERIALS[name] has today, in the same order and with the same comments
    tidal: 9, hint: '…', label: 'Wood', emoji: '🪵', color: '#b45309', density: 0.4, friction: 0.6, restitution: 0.2,
    conduct: 0.04, specificHeat: 1.7, absorbs: 0.85, ignite: 0.3, cook: 2.4, …, acid: 0.1, soaks: true,
    // What the other tables say about it, each a property named for what it means
    acidEats: { eats: 100, fumes: 1, slag: 0.5, blackens: true },   // physics/acid.js EATS
    smokes: { gas: 'smoke', rate: 1 },                              // physics/gas.js SMOKES
    blastStops: 0.4, blastHolds: 0.21,                              // physics/blast.js STOPS, HOLDS
    breakStyle: { pattern: 'grain', … }, breakDebris: [ … ], breakNotes: ['D3', 'A3'],   // fracture.js
    cellRules: CHARS,                                               // cell-rules.js, a shared rule set
    skinBurns: true,                                                // heat.js CHARS
    flameLook: { flame: 1, … }, burnLook: { block: 11, … }, crackFlash: '#fde68a', firePops: 1, …
}
```

- **One namespace of properties for all phases,** declared once in `js/matter/schema.js`: its name, the phases it
  belongs to, its type, whether it is required, and one line on what it means (the comment block at the top of
  `MATERIALS` today moves there). Where two tables use one word for two things, one of them gets a new name in the
  registry and keeps its old key in the derived table: rubber's `smoke` is a colour, so the smoke a kind gives off
  is `smokes`; a balloon's `pops` is a heat, so coal's pop in the fire's sound is `firePops`; a drop's fuel numbers
  (`FUELS`, whose `ignite`, `cook` and `burnTime` mean other things than a solid's) are one nested `burns`.
- **Phases:** `solid` (a body of a material: the 11 of `MATERIALS`), `plain` (a body with no material; today a
  key in `EATS`, `BREAK_STYLES`, `DEBRIS`, `BREAK_NOTES`, `FOOD_WORDS` and the editor's foods), `drop` (the 11 of
  `FLUID_TYPES`) and `gas` (the 5 of `GAS_KINDS`). The remains (ember, lump, bead, pebble) are bodies of a solid
  kind with a flag today, and stay so: no new kinds in this stage.
- **One registry, in one order:** solids in `MATERIALS`' order, `plain`, drops in `FLUID_TYPES`' order, gases in
  `GAS_KINDS`' order. Every list made from it keeps that order, which is the order the game iterates kinds in
  today (the material chips, the editor's lists, the brush, the dispensers, the gas field's layout). Kind names are
  all distinct across phases, so one name says one kind.
- **Files:** `schema.js` (the properties), `solids.js`, `drops.js`, `gases.js` (the kinds), `cell-rules.js` (the
  four shared cell rule sets, moved from `physics/cell-rules.js`), `registry.js` (compiling, checking, and what
  the game reads), `tables.js` (the old tables, made from the registry), and `initMatter()` in `registry.js`,
  called first in `js/main.js`. Importing any of them does nothing but define values.

### Compiled

At first use (or `initMatter()`, whichever comes first) the registry is compiled once:

- **ids:** each kind a number in registry order (`idOf(name)`, `NAMES[id]`, `PHASE[id]`);
- **numbers:** each number-valued property a `Float64Array` by id (NaN where a kind doesn't have it): `numbersOf(prop)`.
  Float64, so every value is bit-equal to the definition's;
- **flags:** each yes/no property a bit, all of a kind's bits in a `Uint32Array` (as many words as needed):
  `has(name, FLAG.magnetic)` is the test that name checks become. An unknown name or `undefined` (a body with no
  material) has no flags, as `undefined === 'metal'` is false today;
- **records:** `kindOf(name)`, the definition itself, frozen; `NO_KIND`, a frozen empty one, for unknown names.

Stage 1's readers use flags and records. The typed arrays are there for stages 2 and 5 (reads by index); stage 1
only proves them equal to the records.

### Pair rules and cell rules

- **Cell rules** attach as a property: `cellRules` points at one of the four shared rule sets (`CHARS`, `MELTS`,
  `FLAKES`, `GLOWS`), which move into `js/matter/cell-rules.js` unchanged. `cellRulesOf(material)` keeps its
  fallback (`CHARS` for a kind with no rules).
- **Pair rules** stay where they are in stage 1: `CONTACT_RULES` in `physics/materials.js` (an array of
  `[kind, kind, rule]`, where a rule is a function of the game's or data for a change of fields) and the drop
  rules written as code in `fuels.js`, `fluids.js` and `glassworks.js`. Stage 4 moves the reactions. What stage 1
  adds is the slot: `js/matter/registry.js` has `checkPairRules(rules, where)`, which `CONTACT_RULES` is put through
  at start-up (a new `initMaterials()`, called from `main.js`), so a rule naming a kind that doesn't exist fails
  there. The names a rule may use are a drop kind, `solid` (any body of a material) and `thing` (one without).
  Name checks that only choose a pair rule (`kind === 'sand' && fluidKind === 'oil'`) are left for stage 4 and
  counted as such.

### Checked at start-up

`initMatter()` throws, naming the kind and the property, when:

- a kind has a property the schema doesn't declare, or one declared for another phase;
- a kind lacks a property its phase requires (a solid: its label, emoji, colour, density, friction, bounce,
  conduct, specific heat, absorbs, acid, tidal and hint; a drop: its label, emoji, colour, count, radius, friction,
  static friction, bounce, density and air drag; a gas: how it rises, fills, spreads, fades, its cap and its look);
- a value has the wrong type;
- a reference names nothing: `leaves` (a kind, or `lump`), `smokes.gas` (a gas), a pair rule's kinds
  (`checkPairRules`);
- a kind is incomplete for what it does: a solid that burns (`burnTime`) without cell rules or a flame look, a
  fuel drop without its `burns` numbers or a flame look, a drop without a liquid look.

### The tables, made from the registry (part 2)

Every one gets the same keys, values and (where it is read in order) key order as today. Where a table's own order
differs from the registry's and nothing iterates it, the derived table comes in the registry's order and the check
compares it without key order (`ORDER_FREE` in `js/dev/mattercheck.js`; `reordered()` lists them); where it holds keys that
aren't kinds (`BREAK_STYLES.char`, `SMOKES.other`, the cooling molten glass look), those stay beside it in their
module and are added to the derived table at the same place. Function tables (`PAINTERS`, the stroke looks'
`switch`) can't be data: they are keyed by a look name the registry gives each kind, not by the kind.

| Table | File | Entries | Becomes |
|---|---|---|---|
| `MATERIALS` (and `MATERIAL_NAMES`) | `physics/materials.js:82` | 11 | the solids' records |
| `CELL_RULES` | `physics/cell-rules.js:52` | 5 | `cellRules` |
| `FLUID_TYPES` | `physics/fluids.js:17` | 11 | the drops' records |
| `FLUID_HINTS` | `physics/fluids.js:44` | 7 | a drop's `hint` |
| `GAS_KINDS`, `KIND`, `STEAM`/`SMOKE`/`SOOT`/`HYDROGEN`, `RISE`, `FULL`, `SPREAD`, `HALF_LIFE`, `CAP` | `physics/gas.js:25–44` | 5 each | the gases, by id |
| `SMOKES` | `physics/gas.js:72` | 7 and `other` | `smokes` |
| `EATS` | `physics/acid.js:30` | 9 and `plain` | `acidEats` |
| `STOPS`, `CLOSES`, `HOLDS` | `physics/blast.js:181, 188, 375` | 11, 3, 11 | `blastStops`, `blastCloses`, `blastHolds` |
| `BREAK_STYLES`, `DEBRIS`, `BREAK_NOTES` | `physics/fracture.js:274, 460, 474` | 11 and `plain` (and `char`) | `breakStyle`, `breakDebris`, `breakNotes` |
| `FUELS`, `COOLS` | `physics/fuels.js:57, 115` | 4, 4 | `burns`, `unlitCools` |
| `CHARS` | `physics/heat.js:89` | 3 | `skinBurns` |
| `WHOLE` | `physics/grid.js:31` | 1 | `noCells` |
| `BOILS` | `toys/holes/whirl.js:44` | 2 | `holeBoils` |
| `CHAR_LOOK`, `FLASH_COLORS`, `PAINTERS` | `render/materials.js:100, 180, 545` | 5, 10, 8 and `leaf` | `burnLook` present, `crackFlash`, `painter` |
| `STRETCH_BY_MATERIAL` | `render/bodies.js:146` | 6 | `wellStretch` |
| `LOOKS` (burn look) | `render/burn-look.js:37` | 5 | `burnLook` |
| `KINDS` (flames) | `render/fire.js:22` | 9 | `flameLook` |
| `LOOK` (gas) | `render/gas.js:11` | 5 | a gas's `look` |
| `LOOKS`, `GL_LAYERS` (liquids) | `render/liquid-looks.js:15, 189` | 12 looks, 12 layers | `liquidLook`, `coolLook`, `glLayer` |
| `KINDS` (pouring) | `audio/pour-sound.js:38` | 7 | `pourSound` |
| `WOODY` | `audio/fire-sound.js:57` | 3 | `firePops` |
| `DISPENSER_KINDS`, `GRAINY` | `toys/dispensers.js:20, 21` | 7, 3 | `dispensed`, `pouredAsGrains` |
| `FOOD_WORDS`, `FOOD_CASE` | `challenges/feeding.js:29, 32` | 4, 1 | `foodWord`; the names not all in small letters |
| `FEED_FOODS` | `editor/level.js:74` | 23 | the solids, plain and the drops, in order |

Not kind tables, so they stay: the terrain's `SURFACES` (`terrain/surfaces.js`) and the car's `TYRES`
(`tools/car.js`) are keyed by their own options and name a kind as a value (`material: 'ice'`); the terrain's prop
types (`p.type === 'tnt'`) are props; `GL_ORDER` is layer numbers. The checks at start-up cover the kinds they name.

### The name checks (part 3)

A name check is what `dev/namechecks.py` counts (its header says exactly): a comparison with a kind's name, a
hand-written list or set of kinds' names, or a kind's entry taken from a kind table by name. Naming a kind to make
one (`makeFluidDrop(x, y, 'ash')`, `emitGas('smoke')`) is a product, which stage 4 moves, and isn't counted.
**Before: 231 in 40 files** (compare 172, list 7, lookup 52), by module group:

| Group | Files (checks) | Total |
|---|---|---|
| Physics | `physics/fuels.js` 40, `materials.js` 34, `burning.js` 28, `fluids.js` 11, `glassworks.js` 11, `blast.js` 3, `fracture.js` 3, `gas.js` 2, `acid.js` 1, `etch-fizz.js` 1, `grid.js` 1, `heat.js` 1 | 136 |
| Drawing | `render/materials.js` 27, `char.js` 8, `dispensers.js` 7, `fire.js` 5, `liquids.js` 3, `bodies.js` 2, `burn-look.js` 1, `liquid-looks.js` 1, `liquids-gl.js` 1, `terrain.js` 1 | 56 |
| Tools | `tools/hammer.js` 4, `car.js` 1, `drill.js` 1, `laser.js` 1 | 7 |
| Toys | `toys/holes/life.js` 6, `holes/whirl.js` 5, `dispensers.js` 2, `holes/orbits.js` 2, `magnets.js` 1 | 16 |
| Sound | `audio/fire-sound.js` 1 | 1 |
| UI and the rest | `terrain/build.js` 5, `terrain/surfaces.js` 4, `ui/dispenser-panel.js` 1, `ui/select-panel.js` 1, `editor/level.js` 1, `challenges/kit.js` 1, `scene/serialize.js` 1, `scene/material-presets.js` 1 | 15 |

Each check becomes a flag or a property named for what it means at that place (the magnet's "only metal" is
`magnetic`), set on the kinds that pass it today, so the same kinds pass. Where two places test what sounds like one
thing with different sets, each keeps its own property, and the pair is listed in "Stage 1 results" as a possible
later named change. Three kinds of check stay, counted and said why: those that only choose a pair rule (stage 4),
those that pick a kind's own behaviour written as code for that kind alone (a hook: lava's pooling, gunpowder's
eruption; stage 4's behaviours), and those that name a product.

### Proof

- `js/dev/mattercheck.js` `check()`: every derived table against a copy of the hand-written one, deeply (keys,
  key order, values; numbers with `Object.is`, so bit-equal), and the compiled typed arrays and flags against the
  records. The copy (`js/dev/matter-old-tables.js`) is the tables' source text cut from `f7eda4b` by a script, so
  it is the old tables to the character and the check can be rerun after they are gone. `[]` is right.
- After part 2 and after each group of part 3: `holelab` `check()` and `checkLevels()`, `firelab` `check()`,
  `checkSolutions()`: `[]`. Drawing changes: `piclab` pictures before and after, one straight after the other,
  each set taken in a freshly loaded page (a page that has run other labs first draws differently).
- Code the labs don't reach (tools, toys, sound, UI): used by hand in the Browser pane on each kind it treats
  specially.

## Stage 1 results (2026-12-18)

`js/matter/` holds every kind once: 11 solids and `plain` (`solids.js`), 11 drops (`drops.js`), 5 gases (`gases.js`),
the cell rule sets (`cell-rules.js`), every property declared in `schema.js`, and `registry.js` (ids, phases, flags,
numbers, the start-up checks); `initMatter()` and `initMaterials()` (the pair rules' kinds) run first in `main.js`.
Every table in the list above is made from it in `tables.js`, and no kind table is hand-written outside `js/matter/`.
The last one found was in the page itself: the liquid brush's seven buttons in `index.html`, now made from each
drop's `brush` (its button text and tip) by `ui/bindings.js`, node for node the same buttons.

**Name checks: 231 in 40 files before, 118 in 21 after** (compare 172 → 72, list 7 → 0, lookup 52 → 46):

| Group | Before | After | What is left |
|---|---|---|---|
| Physics | 136 | 92 | `fuels.js` 36, `burning.js` 21, `materials.js` 17, `glassworks.js` 11, `fracture.js` 3, `fluids.js` 2, `acid.js` 1, `blast.js` 1 |
| Drawing | 56 | 11 | `render/fire.js` 5, `liquids.js` 3, `burn-look.js` 1, `dispensers.js` 1, `liquids-gl.js` 1 |
| Tools | 7 | 2 | `tools/car.js` 1, `hammer.js` 1 |
| Toys | 16 | 0 | |
| Sound | 1 | 0 | |
| UI and the rest | 15 | 13 | `terrain/build.js` 5, `terrain/surfaces.js` 4, `challenges/kit.js` 1, `scene/material-presets.js` 1, `ui/dispenser-panel.js` 1, `ui/select-panel.js` 1 |

What is left, and why it stays:

- **Rules for two kinds meeting (26):** a drop landing on fuel (`fuels.js`: lava warms it, acid on gunpowder, water
  douses it, sand and ash smother it, sand on oil, ash on cinders; 11), sand in lava and molten glass meeting lava,
  water, acid or sand (`glassworks.js`, 10), acid meeting ash or water (`fluids.js`, 2), lava on ice and whether the
  hot drop is lava or molten glass (`materials.js`, 3). These choose a pair rule; stage 4's pair tables move them.
- **A kind's own behaviour, written for it alone (34):** oil, gunpowder, tar and cinders burning, sealing, chaining
  and going out (`fuels.js`, 20); lava pooling, hardening, glowing and being spent, ash fading (`materials.js`, 14). A
  flag here would only rename the kind (`isLava`); they move when a kind's own rules become data.
- **Products, a kind named as what something turns into (27):** what fire leaves (`mat.leaves === 'charcoal'`,
  `'tar'`, `remains`), charcoal's colour, ignite point, break style and debris for embers, `FUELS.tar` and
  `FUELS.cinder` for the tar and cinders fire makes, a glass shard's break style, charred wood holding like charcoal
  in a blast (`burning.js` 20, `fuels.js` 5, `glassworks.js` 1, `blast.js` 1). Stage 4 moves products.
- **Defaults (9):** `BREAK_STYLES[name] || BREAK_STYLES.plain` and the like (`fracture.js` 3, `acid.js` 1,
  `burning.js` 1, `tools/hammer.js` 1), a dispenser of an unknown kind drawn and shown as water
  (`render/dispensers.js`, `ui/dispenser-panel.js`), a burn look falling back to charcoal's (`render/burn-look.js`).
- **Drawing (9 more):** `render/fire.js` takes wood's flames for a kind without its own (1) and rebuilds a kept
  fire's look from its soot and flame numbers as rubber's, coal's or wood's (4); acid's murk is one field of the
  shader for one kind (`liquids.js` 3, `liquids-gl.js` 1).
- **Things that make a kind (11):** the terrain builds wood, rubber and coal (`terrain/build.js` 5), sand ground
  takes sand's grip and colour (`terrain/surfaces.js` 4), the car and the challenge kit make balloons (2). Also
  products.
- **Data and one label (2):** a scene preset's rubber balls (`material-presets.js`) and the inspector naming a plain
  body "Plain" (`select-panel.js`; `plain` has no label in the registry).

### New properties, named for what they mean

Physics: `acidProof`, `neverSleeps`, `variedColors`, `groundHolds`, `stackOfSheets`, `cellFire`, `allChar`,
`quenchCracks`, `sharpShards`, `ridesPlume`, `tearsCharred`, `charChecks`, `crumbsOfItself`, `setOffByBlast`,
`dripsTar`, `lavaTakes`, `acidic`, `heatsMaterials`, `spentBySplash`, `splashSparks`, `sticky`, `lightsHydrogen`.
Drawing: `incandescent`, `seeThrough`, `knotted`, `crackPattern`, `emberCracks`, `underGlow`, `tankLook`; a stroke's
lines now follow the kind's `painter`. Tools, toys, sound and editor: `struck`, `magnetic`, `fireCrackles`,
`holeMeal`, `skipsWhirl`, `hotInWhirl`, `madeAsCrate`; the brush: `brush`. Each is set on exactly the kinds that
passed the name check it replaced; `schema.js` says what each means.

### Proof

- `mattercheck.check()`: `[]` (in the page and under Node), after every part.
- After physics, and again with every group in: `holelab` `check()` `[]`, `checkLevels()` `[]`,
  `checkSolutions()` `[]`, `firelab` `check()` `[]`. The first physics run was not: `touchLava` read `lavaTakes`
  from the `MATERIALS` record, which holds only the old fields, and four fire scenes (bonfire, fire and ice, level
  107, the furnace solution) moved; reading it from the kind fixed it.
- Drawing: 38 `piclab` pictures (every solid as a block, a ball, a fixed and a loose stroke; hot metal; burning and
  heating coal, wood, charcoal and paper; dispensers of water, lava, oil, acid and sand; acid, lava and oil drops; 30
  fire lab scenes; six of them again with the canvas liquids), each taken twice straight after each other, hashed,
  with the old drawing code and with the new, each set in a freshly loaded page: all 38 the same to the bit. (The
  `acid` scene's two takes differ from each other, the same way under both: something in its drawing carries from one
  take to the next; it was so before.) A first comparison against pictures taken in a page that had run the other
  labs differed everywhere, by a car ghost the level solutions left on the canvas: the pictures depend on what the
  page has done before.
- By hand in the Browser pane (sandbox, level editor): the hammer on metal (sparks and knock), rubber (the bigger
  bounce) and wood (it broke into 12 pieces), clicked; the hammer, drill and laser on balloons (each pops it; the drill
  still bores wood), through the functions the pointer calls, since a balloon rises out from under the pointer
  between a step and a click in the pane; the magnet on metal and stone (metal pulled, stone not); a living hole fed
  TNT, lava, water, sand, acid, ice, coal (hot and cold), wood and hot stone, through its meal hook (each did what it
  did); the whirl with water, acid, lava and sand drops (lava kept from cooling, water and acid boiled off, sand
  swirled less); the orbit path of a balloon against a plain ball (the balloon's differs); a saved and loaded balloon
  and metal block (the balloon keeps its colour); the editor's block tool with wood (a crate) and metal (a block),
  dragged; the liquid brush's buttons, clicked (Lava picked, lit and its hint shown); the fire sound with burning
  rubber, wood and stone of one size (rubber crackles 11.8 times a second, the others 19.2). Not exercised: the
  terrain plan's pond colour (`render/terrain.js`: checked by value only, lava's and water's colours are the ones
  it drew), the car's and the challenge kit's balloons (unchanged lookups).

### Possible named changes found, not made

- `acidProof` (glass, stone) says again what `acid: 0` says.
- `burnLook` and `cellRules` are on the same five kinds (wood, paper, coal, charcoal, rubber); `CHAR_LOOK` is
  "has a burnLook".
- "What chars" is three sets: `skinBurns` (wood, coal, charcoal: heat.js), `burnLook`/`cellRules` (those and paper
  and rubber), `crackPattern`/`emberCracks` (wood, paper, coal; coal and charcoal). Kept apart.
- Grains are three sets: `pouredAsGrains` (sand, ash, powder), `liquidLook.grains`, `burns.grain`; and `skipsWhirl`
  is sand alone.
- `brush` and `dispensed` are on the same seven drops in the same order; the brush's button text differs from the
  kind's label for water and sand ("Water Flow", "Heavy Sand").
- Popping is three properties: `struck: 'pops'` (hammer, drill, laser), `pops` (the heat that pops a balloon) and
  `sharpShards` (glass shards pop it); `firePops` is a sound.
- `lift` alone says a balloon floats; two places (its lift, the orbit path) now read it.
- A stroke's lines follow its `painter`: a new painter without stroke lines draws a plain stroke. `painter` names
  are not checked at start-up against `PAINTERS` (the drawing code owns them); `crackPattern`, `struck` and
  `holeMeal` are (`oneOf`).
- Molten glass's cooling heat (`GLASS_COOLS`, 0.85) and lava's heats are numbers in the code, not on the kinds.
- `physics/acid.js` calls `setEtchingMaterials` when it is imported (a side effect on import; it was so before).

### Not done

- 92 name checks are left in the physics, and 26 more elsewhere, for the reasons above: pair rules and products are
  stage 4's, a kind's own behaviour moves when its rules become data.
- A new drop still needs a fourth field picture in `render/liquids-gl.js`: all twelve channels are taken.
- The test level the editor check made ("Untitled level") is in the Browser pane's local storage for
  `localhost:8137`.

## Stage 2: state (design)

Written 2026-12-18, from the code at `a4b55a2`. Every row below was checked against the code: the declarations in
`js/matter/state.js` are this inventory, and `js/dev/statecheck.js` checks that the lists made from them hold exactly
what the hand-kept lists held.

### Where state lives today

- **A body's `customMeta`:** about 90 keys of material state, written by `materials.js`, `burning.js`, `heat.js`,
  `fuels.js`, `acid.js`, `etch*.js`, `glassworks.js`, `blast.js`, `fracture.js`, `fluids.js`, `gas.js` and the toys.
  Keys appear when first written; most read as 0 or false when not there.
- **The body itself:** place, angle and speeds (Rewind keeps them as float32), and the grip, bounce, size and mass
  that softening, shrinking and etching change.
- **A body's cell grid** (`grid.js`): per cell `heat`, `fuel`, `state`, and `wet` and `eaten` once they are needed;
  per grid `owed`, `tarLeft` and the worked-out `gone`, `mean`, `hot`; `spare` is scratch.
- **A dispenser** (`customMeta.dispenser`): `remaining`, `carry`, and its settings.
- **Modules:** sets and lists that hold bodies or events between steps. Rewind keeps, or rebuilds from what it keeps:
  `materials.js` `burning`, `fuses`, `melting` (from the keys) and the joints fire let go (`burning.js` `letGo`);
  `acid.js` `eaten` and `spending`; `etch.js` `etched` and the pits (by hook); `grid.js` `active`; `blast.js` `waves`;
  `gas.js` the gas field (every few snapshots); the holes (`holes/core.js`). Not kept: `fuels.js` `bursts`,
  `etch-fizz.js` `pops`, `gas.js` `owed` and `flashes`, `blast.js` `cracked`, `streaks`, `scorches` (drawn; only
  Clear empties them), `burning.js` `remainsList`, `collisions.js` `splashed`, `fluids.js` `soaked`, the sparks in
  flight, and `state.stepCounter`. Caches that are rebuilt when missing (`heat.js` `thicknesses`, `etch-shape.js`
  `strokeLooked`, `materials.js` `footing`, `crustOnIce`) are not state.
- **Box2D:** contact impulses and the order of contacts and bodies. No snapshot holds them (stage 0: `preset:cradle`).

### The inventory

Per body unless it says otherwise. **Rewind:** the snapshot group that keeps it and how (below); **no** where Rewind
doesn't. **Save:** `runtime` (left out, and a body holding it is "changing": its grip and weight aren't written
exactly), `never` (left out), `kept` (written as it is: the default for any key not declared). **Retry:** what a level's
Retry (and Clear) sets it to, by group. Made from `FIELDS` by a script; 115 rows.

| Field | Where | Type | Of | Rewind | Save | Retry | Also |
|---|---|---|---|---|---|---|---|
| `heat` | meta | number | bodies with a material, drops of fuel, molten glass | material, fuel (number, lists), molten (hook) | runtime | material: 0, fuel: 0 | fire lab fingerprint |
| `burning` | meta | flag | bodies with a material, drops of fuel | material (hook), fuel (flag, lists) | runtime | material: false, fuel: false | fire lab fingerprint |
| `burnLeft` | meta | number | bodies with a material, drops of fuel | material, fuel | runtime | material: 0, fuel: 0 | fire lab fingerprint |
| `burnTotal` | meta | number | bodies with a material, drops of fuel | material, fuel | runtime | material: 0, fuel: 0 |  |
| `cook` | meta | number | bodies with a material, drops of fuel | material, fuel (number, lists) | runtime | material: 0, fuel: 0 |  |
| `fireStrength` | meta | number | bodies with a material, drops of fuel | material, fuel | runtime | material: 0, fuel: 0 |  |
| `fireSize` | meta | number | bodies with a material, drops of fuel | material, fuel (derived) | runtime | material: 0, fuel: 0 |  |
| `core` | meta | number | bodies with a material | material | runtime | material: 0 |  |
| `fuse` | meta | number | TNT | material | runtime | material: 0 |  |
| `iceMelt` | meta | number | ice | material | runtime | material: 0 |  |
| `wet` | meta | number | bodies with a material, drops of fuel | material, fuel (number, lists) | runtime | material: 0, fuel: 0 | fire lab fingerprint |
| `crumbled` | meta | number | bodies with a material | material | runtime | material: 0 |  |
| `ashDue` | meta | number | bodies with a material | material | runtime | material: 0 |  |
| `charDue` | meta | number | bodies with a material | material | runtime | material: 0 |  |
| `shrunk` | meta | number | bodies with a material, things acid ate | material (hook), eaten (hook) | runtime | material: hook |  |
| `smother` | meta | number | bodies with a material | **no** | runtime | material: 0 |  |
| `shocked` | meta | number | stone, glass | **no** | runtime | material: 0 |  |
| `hottest` | meta | number | any body | material (derived) | runtime | — |  |
| `faceChar` | meta | number | wood, coal, charcoal | **no** | runtime | — |  |
| `litTick` | meta | tick | bodies with a material | **no** | runtime | — |  |
| `litX` | meta | number | bodies with a material | **no** | runtime | — |  |
| `litY` | meta | number | bodies with a material | **no** | runtime | — |  |
| `near` | meta | number | bodies with a material | **no** | runtime | — |  |
| `popAt` | meta | tick | coal | **no** | runtime | — |  |
| `cutFrom` | meta | object | a fixed plank a fire cuts | **no** | runtime | — |  |
| `depth` | meta | number | bodies with a material | **no** | never | — |  |
| `slot` | meta | number | bodies with a material | **no** | never | — |  |
| `fireThick` | meta | number | bodies with a material | **no** | never | — |  |
| `fireThickOf` | meta | number | bodies with a material | **no** | never | — |  |
| `cool` | meta | number | lava drops; drops of fuel | lava, fuel (number, lists) | runtime | material: 0, fuel: 0 |  |
| `pooled` | meta | flag | lava drops | **no** | runtime | material: false | restore lava false (all) |
| `crust` | meta | flag | fixed crust on lava | **no** | kept | — |  |
| `ashLife` | meta | number | ash drops | ash (or none) | runtime | — |  |
| `fade` | meta | number | ash drops | **no** | runtime | — | restore ash 1 (each) |
| `ashRide` | meta | number | ash drops | **no** | runtime | — |  |
| `lift` | meta | number | ash drops | **no** | runtime | — |  |
| `lean` | meta | number | ash drops | **no** | runtime | — |  |
| `spent` | meta | flag | drops of fuel | fuel (flag, lists), acid | runtime | fuel: false, acid: 0 |  |
| `flare` | meta | number | drops of fuel | fuel | runtime | fuel: 0 |  |
| `set` | meta | flag | drops of fuel | fuel (flag, lists) | runtime | fuel: false |  |
| `acidEaten` | meta | number | drops of fuel | fuel (number, lists) | kept | fuel: 0 |  |
| `acidOn` | meta | number | drops of fuel | **no** | kept | fuel: 0 |  |
| `acidHot` | meta | number | drops of fuel | **no** | kept | fuel: 0 |  |
| `hot` | meta | number | drops of fuel | **no** | runtime | — |  |
| `flame` | meta | number | drops of fuel | **no** | runtime | — |  |
| `doused` | meta | number | drops of fuel | **no** | runtime | — |  |
| `soft` | meta | number | rubber, glass | **no** | runtime | fuelBody: 0 |  |
| `softFrom` | meta | list | rubber; etched metal | **no** | runtime | fuelBody: hook |  |
| `tarDue` | meta | number | rubber | **no** | runtime | fuelBody: 0 |  |
| `tarFrom` | meta | number | rubber | **no** | runtime | fuelBody: 0 |  |
| `etchRough` | meta | number | metal | **no** | runtime | — |  |
| `melt` | meta | number | things acid ate; things melted away | eaten | kept | eaten: 0 | brought back: 0 |
| `blackened` | meta | number | things acid ate | eaten | runtime | eaten: 0 |  |
| `slagDue` | meta | number | metal acid ate | eaten | runtime | eaten: 0 |  |
| `pits` | meta | list | metal acid ate | eaten (hook) | kept | — |  |
| `etchShape` | meta | object | things acid ate | eaten (hook) | kept | — |  |
| `strength` | meta | number | acid drops | acid | kept | acid: 1 |  |
| `glassMelt` | meta | number | sand, glass | melting | runtime | melting: 0 if set |  |
| `meltDue` | meta | number | sand, glass | melting | runtime | melting: 0 if set |  |
| `chill` | meta | number | molten glass drops | **no** | runtime | — |  |
| `moltenNear` | meta | number | sand, glass | **no** | runtime | — |  |
| `meltTouch` | meta | number | sand, glass | **no** | runtime | — |  |
| `consumed` | meta | flag | any body | **no** | never | — | brought back: false |
| `wasConsumed` | meta | flag | any body | **no** | never | — |  |
| `gen` | meta | number | broken pieces | **no** | never | — |  |
| `crackFlash` | meta | number | broken pieces | **no** | never | — |  |
| `nextFractureAt` | meta | tick | broken pieces | **no** | never | — |  |
| `nextBiteAt` | meta | tick | pieces a black hole bit | **no** | never | — |  |
| `nextTearAt` | meta | tick | strokes a black hole tore | **no** | kept | — |  |
| `blastWear` | meta | number | things blasts hit | **no** | kept | — |  |
| `chimeLit` | meta | flag | a level's chimes | **no** | never | chime: false |  |
| `derived` | meta | flag | what the simulation made | **no** | kept | — |  |
| `etchArea` | meta | number | metal acid ate | **no** | kept | — |  |
| `blastCracks` | meta | list | things blasts hit | **no** | kept | — |  |
| `streakUntil` | meta | clock | fast blast debris | **no** | kept | — |  |
| `thinned` | meta | flag | water and acid drops | **no** | kept | — |  |
| `sour` | meta | flag | water drops | **no** | kept | — |  |
| `dewDrop` | meta | flag | water drops | **no** | kept | — |  |
| `quenched` | meta | flag | coal, charcoal | **no** | kept | — |  |
| `brokeAt` | meta | tick | char chunks, pieces of cells | **no** | kept | — |  |
| `ghost` | meta | flag | charcoal embers | **no** | kept | — |  |
| `bead` | meta | flag | glass beads and lumps | **no** | kept | — |  |
| `cellShape` | meta | flag | pieces made from cells | **no** | kept | — |  |
| `cellSize` | meta | number | pieces made from cells | **no** | kept | — |  |
| `cellsArea` | meta | number | pieces made from cells | **no** | kept | — |  |
| `wholeArea` | meta | number | things acid eats by cells | **no** | kept | — |  |
| `_lastRing` | meta | clock | note blocks | **no** | kept | — |  |
| `flash` | meta | number | note blocks | **no** | kept | — |  |
| `note` | meta | text | note blocks | **no** | kept, load carried | — |  |
| `levelLocked` | meta | flag | a level's own things | **no** | kept, load carried | — |  |
| `isHero` | meta | flag | the golden ball | **no** | kept, load carried | — |  |
| `isGate` | meta | flag | crates | **no** | kept, load carried | — |  |
| `acidProof` | meta | flag | any body | **no** | kept, load carried | — |  |
| `hazard` | meta | flag | spikes | **no** | kept, load carried | — |  |
| `fragile` | meta | flag | glass things of a level | **no** | kept, load carried | — |  |
| `obsidian` | meta | flag | stone from lava | **no** | kept, load carried | — |  |
| `terrain` | meta | object | terrain | **no** | kept, load carried | — |  |
| `scenery` | meta | flag | terrain trees | **no** | kept, load carried | — |  |
| `leaf` | meta | flag | terrain leaves | **no** | kept, load carried | — |  |
| `tuned` | meta | object | any body | **no** | kept, load carried | — |  |
| `chime` | meta | flag | note blocks of a level | **no** | kept, load carried | — |  |
| `chimeOrder` | meta | number | note blocks of a level | **no** | kept, load carried | — |  |
| `remains` | meta | text | embers, lumps, beads | **no** | kept, load carried | — |  |
| `magnet` | meta | object | magnets | **no** | kept, load carried | — |  |
| `fan` | meta | object | fans | **no** | kept, load carried | — |  |
| `dispenser` | meta | object | dispensers | **no** | kept, load carried | — |  |
| `airFriction` | meta | number | any body | **no** | kept, load after material | — |  |
| `remaining` | dispenser | number | dispensers | dispenser (as is) | kept, written as "full" | — |  |
| `carry` | dispenser | number | dispensers | dispenser | kept, written as 0 | — |  |
| `x` | body | number | every body | motion | kept (as the body) | — |  |
| `y` | body | number | every body | motion | kept (as the body) | — |  |
| `angle` | body | number | every body | motion | kept (as the body) | — |  |
| `vx` | body | number | every body | motion | kept (as the body) | — |  |
| `vy` | body | number | every body | motion | kept (as the body) | — |  |
| `spin` | body | number | every body | motion | kept (as the body) | — |  |

The cells (`CELL_FIELDS`): `heat` (Float32Array, always kept; the F3 overlay), `fuel` (Float32Array, kept once the grid
has burnt, else filled with 1), `state` (Uint8Array, the same, else unlit), `wet` and `eaten` (Float32Array or none,
kept where there), `owed` (one a grid, always). Not kept: `tarLeft` (a gap: stage 0's tar row), `spare` (scratch, a
gap only in the last bits), and `gone`, `mean`, `hot`, worked out again on a restore. Saves keep no cells: a loaded
body starts cold and whole (its runtime keys are left out too, so the two agree).

**Units of time are mixed.** `litTick` counts the materials' ticks; `brokeAt`, `popAt`, `meltTouch` and the `next…At`
keys count steps (`state.stepCounter`, which Rewind never sets back); `streakUntil` and `_lastRing` are the wall clock.

**Keys that mean two things** (a key written by two models; each would get a name of its own):

| Key | Means | New names | Sites |
|---|---|---|---|
| `spent` | a fuel drop that has burnt out (true or false); an acid drop's eating used up (a number) | `burntOut`, `acidSpent` | about 19 in `fuels.js`, `acid.js` |
| `softFrom` | hot rubber's grip and bounce before it softened; etched metal's grip before acid roughened it | `rubberWas`, `etchGripWas` | about 12 in `fuels.js`, `etch-effects.js`, `serialize.js` |
| `soft` | glass softening in heat (true or false); rubber softening (a number) | `glassSoft`, `rubberSoft` | 6 in `fuels.js`, `glassworks.js` |
| `cool` | lava's share cooled; tar's seconds to set | `lavaCool`, `tarCool` | about 19 in `fuels.js`, `materials.js`, `holes/feeds.js`, `holes/whirl.js` |
| `glassMelt` | sand's counter towards glass; glass's share melted | `sandToGlass`, `glassMelt` | 9 in `glassworks.js` |
| `cutFrom` | the body a fire cut a fixed plank from; any fixed piece that comes and goes with Rewind (etched pieces too) | `cutOf`, `comesAndGoes` | 6 in `burning.js`, `etch-shape.js`, `materials.js`, `rewind.js` |
| `crumbled` | coal's steps crumbling; paper's share torn | `coalCrumbled`, `paperTorn` | 8 in `burning.js` |
| `shrunk` | the size fire, acid and melting glass each shrank it to | one meaning (a size), three writers: kept | about 22 |

What breaks today because of them: Retry (`fuels.js` reset) puts etched metal's grip back from `softFrom` because it
thinks it is rubber, which happens to be right; Retry sets glass's `soft` to 0 where it was false (no difference in
play, a different key in a save); a save writes etched metal's grip from `softFrom` (its grip before etching). No
level file holds any of these keys, and saves leave them all out (all are `runtime`), so **renaming needs no rule for
old saves or old `levels/` files.** A rename is many sites, not one declaration, so each is listed here and held.

### A field's declaration

```js
heat: f('meta', 'number', 'bodies with a material, drops of fuel, molten glass', 'how hot it is', {
    rewind: { material: 'number', fuel: 'number, lists', molten: 'hook' },
    retry: { material: 0, fuel: 0 },
    save: 'runtime',
    fingerprint: true
}),
```

`f(where, type, of, means, how)`: `where` is `meta`, `body` or `dispenser`; `how` holds what each user of the state
does with it: `rewind: { group: codec }`, `retry: { group: value | [value, 'if set'] | 'hook' }`, `restore: { group:
[value, 'all' | 'each'] }` (set by a restore without being kept), `save`, `saveAs`, `load: 'carried' | 'after
material'`, `revive` (what a body Rewind or Retry brings back gets), `fingerprint`, `empty` (what a missing key reads
as), `path` (a body field's place on the body). The codecs: `number` (kept as `m[k] || empty`), `flag` (1 or 0),
`number, lists` and `flag, lists` (and a member is kept only if one of these is set: a quiet fuel drop isn't in the
snapshot), `as is`, `or none` (NaN for a missing number), `float32` (the moving numbers), `hook` (the group's own
code keeps it: a module's set, a size to scale back to, a shape) and `derived` (worked out again from what is kept).

From the declarations, when `state.js` is imported:

- **Rewind:** `rewindGroup(g)` gives each group's keys, the row size and its copy functions (keep, put back, blank,
  "is it in the snapshot", clear and restart), compiled once with `new Function` so the loops stay unrolled as they
  were. `materials.js`, `fuels.js`, `acid.js`, `glassworks.js` and `dispensers.js` call them; `grid.js` copies
  `CELL_PLANES`; `rewind.js` copies `MOTION`. Each module keeps its hooks (the burning set, the shrink, pits, shapes).
- **Retry:** `retryOf(g)` gives each group's reset; `reviver()` what a body brought back gets.
- **Saves:** `RUNTIME_KEYS`, `NEVER_SAVED`, `SAVED_AS` (`serializeBody`); `CARRIED_ON_LOAD`,
  `AFTER_MATERIAL_ON_LOAD` (`addParts`).
- **The fire lab's fingerprint:** `FINGERPRINT`. **The F3 overlay:** `CELL_PLANES.overlay`.

Adding a piece of state is then one declaration (README: "Adding a piece of state"). A named change is a few
properties of a few declarations, kept in `CHANGES` and switched on by name (`switchChange`), so it can be measured
before anyone says yes to it. The Select tool's undo (`body-props.js` `snapshotProps`) stays a list by hand: it is
what that tool edits (material, grip, toy settings), not runtime state.

### The named changes

Measured while held (all but the Retry switch were then made: "Stage 2 results"). "Rewind" rows were measured with `rewindlab.check()` over its 237 scenes, the change alone switched on,
against stage 2's run without it (which equals stage 0's).

**Prepared as switches in `CHANGES`, measured, all off:**

| Change | What the player notices | Without it | Evidence (switched on alone) |
|---|---|---|---|
| `rewindFireRecord`: Rewind keeps `faceChar`, `litTick`, `litX`, `litY`, `smother` | after a Rewind a log's black face goes back to how it was, a fire spreads from where it first caught, a smothered fire stays smothered | the face stays as black as at the newest moment; fire's timing and spread start from the newest moment's values | rows gone: `faceChar` (54 scenes), `litTick` (39), `litX`, `litY` (34, and 5 in the last bits), `smother` (15). Nothing new, no other row moved |
| `rewindAshDrift`: Rewind keeps ash's `ashRide`, `lift`, `lean` | ash in a plume carries on as it was going | rewound ash falls straight before it is lifted again | rows gone: `ashRide` (38), `lift` (32), `lean` (31). `fade` restarted by the restore: 35 drops → 25. Other rows move by a few bodies (`hottest` 150 → 155): the ash now goes its own way after the restore, and the fires it lands on with it. Nothing new |
| `rewindTar`: Rewind keeps rubber's `tarDue`, `tarFrom` | burning rubber drips tar after a Rewind as it did | the tar owed comes back as at the newest moment; in `tuz` the restore puts out two burning tar lumps | rows gone: `tarDue` (6), `tarFrom` (3); the restore no longer puts out the tar lumps (their `burning`, `burnLeft`, `burnTotal`, `fireStrength`, `fireSize` rows gone). Other fire rows move by a few bodies, as above. Nothing new |
| `rewindShock`: Rewind keeps `shocked` | hot stone or glass doused after a Rewind cracks as it would have | the shock of the newest moment stays | row gone: `shocked` (1, `preset:shredder`). Nothing else moved |
| `rewindEtchRough`: Rewind keeps `etchRough` | etched metal grips as it did at the moment rewound to | its grip stays as rough as at the newest moment | row gone: `etchRough` (5); the etched corners row 2 bodies → 1. Nothing new |
| `rewindBlastWear`: Rewind keeps `blastWear` on bodies with a material | a wall rewound to before a blast is as strong as it was | it stays weakened by a blast that, after the Rewind, never happened | row gone: `blastWear` (1, `paper-fuse`). Nothing else moved |
| All six at once | | | every row above gone, nothing new, no errors. Scenes where only the step counter and corners are left: 99 → 100. The continuation is the same in 57 scenes, as before (median apart 0.66 → 0.61 px): what still parts it is below |
| `retryClearsMarks`: Retry sets `faceChar` and `blastWear` back to 0 where set | after Retry a level's wood isn't black any more, and a wall a blast cracked is as strong as it was | Retry leaves both: wood stays charred, and a blasted wall stays weaker for the next try | `statecheck.check()` with it on: 480 differences in 51 of 237 scenes, every one `faceChar` or `blastWear` after Retry (and the saves that hold `blastWear`). Nothing else moved |
| `tearNotSaved`: a save leaves out `nextTearAt` | nothing, unless a scene is saved within a few steps of a black hole tearing a stroke | a loaded torn stroke can't be torn again until a step number from the old session | `statecheck.check()` with it on: the lists differ by that key, and only `hole:whirlStrokes`' saves differ (shorter by that key), nothing else |

**Rewind, listed and not prepared** (each needs more than a declaration: a hook, a unit change or new baselines):

- **Rubber softening** (13 scenes, 95 bodies): the restore must also set the body's grip and bounce from `soft` and
  `softFrom`. Best done with the `soft`/`softFrom` renames.
- **A shrunk body's area and mass** (23 scenes): the restore scales the shape back by `shrunk`, and Box2D works the
  area out again a little differently (445.9 against 446.0); keeping the area and mass themselves closes it.
- **The step counter** (every scene) and what is timed by it, `nextFractureAt` (10), `popAt` (4), `brokeAt`,
  `meltTouch`: Rewind never sets `state.stepCounter` back. Either keep the counter in the snapshot (rules staggered by
  it then run at the same ticks after a Rewind, which changes every continuation), or store steps left instead of a
  step number. Not decided here.
- **The corners** (215 scenes, in the last bits): worked out from place and angle (below).
- **What a restore resets instead of keeping:** `pooled` on lava (23 scenes, up to 300 drops set to false), ash's
  `fade` (set to 1), `hottest` (set to the mean heat, 70 scenes), acid drops that never ate (`strength`, 3 scenes),
  the gas (kept every few snapshots, so an older gas field comes back: 62 scenes).
- **Probably worked out again before they are read** (not checked one by one): `depth`, `fireThick`, `fireThickOf`,
  `near`, the grid's `spare` (scratch); and `wasConsumed`, where the snapshot's own body list decides what comes back.
  Left out, and left for the stage that moves their readers.
- **Module state not kept:** powder bursts, acid's fizz, the smoke a fire owes, sparks in flight; the blast's
  cracks, streaks and scorches (drawn). Box2D's own contact state (`preset:cradle`).
- **Chimes** (`level:77`): `chimeLit`, `_lastRing`, `flash` aren't kept, so a chime rung after the moment rewound to
  stays rung.

**Saves, listed and not prepared:**

- **"Changing" by value.** A save leaves out a body's static grip, slop and weight (and its own air drag on load)
  while it holds any runtime key, even at 0. A Rewind restore writes the material group's keys on every body with a
  material, and a level's Retry writes heat and the rest on every body, so after either a save writes none of them for
  those bodies and a loaded body takes its material's own. The change: count a key only when it holds more than its empty value (`serializeBody`).
  Tested by saving after a restore and after Retry with `statecheck.saves()`.
- **The 19 keys saved only because nothing says otherwise** (`derived`, `etchArea`, `blastCracks`, `streakUntil`,
  `thinned`, `sour`, `dewDrop`, `quenched`, `brokeAt`, `ghost`, `bead`, `cellShape`, `cellSize`, `cellsArea`,
  `wholeArea`, `_lastRing`, `flash`, `nextTearAt`, `blastWear`) and `melt`, `pits`, `etchShape`, `acidEaten`, `acidOn`,
  `acidHot`, `strength`: a ball, plain box or hull piece keeps them all on load, a stroke, shape or drop none, so an
  eaten ball loads eaten and an eaten stroke loads whole. The change: each declared either `never` (moments: the
  clocks, `thinned`, `brokeAt`, `nextTearAt`, `derived`) or `carried` (what a thing is: `bead`, `ghost`,
  `cellShape`, `cellSize`, `cellsArea`, `etchArea`, `blastWear`, `blastCracks`, `quenched`, `melt`, `pits`), and the
  factories made to carry the same list. Old saves: on load, a body that keeps its customMeta whole drops the
  `runtime` and `never` keys, so an old save loads as a new one would.
- `tearNotSaved` above is the first of these.

**Retry, listed and not prepared:** the blast's cracked, streaks and scorches (only Clear empties them: a hook in
the blast's reset), `quenched`, `ghost`, `brokeAt`, `hottest`, and `blackened`, `slagDue` on bodies acid touched
without biting (not in its `eaten` set).

**Renames:** the table under "Keys that mean two things". Each is one edit at every site of one model, tested by
the four labs (which must stay `[]`: a rename changes no number) and `statecheck.lists()`. No old save or level file
holds any of them.

### The corners (from stage 0b)

Measured 2026-12-18 with `js/dev/cornerlab.js`, on the PC, the Benchmarks' stress presets and fire scenes, 120
steps after 60, and two frames drawn by calling the game's own `renderLoop`.

- **Who reads them.** In Liquids (`flood`, 1,550 drops) and Ropes (`ropes`, 1,144 links) nothing but `moveTo`
  reads a drop's or a link's corners, axes or bounds during the steps. In Fire (`inferno`, 480 drops) the drops'
  bounds, never their corners or axes, are read by `overlap.js` `gapWithin`, `gas.js` `lay`, `sparks.js` `land` and
  `materials.js` `radiate` (about 750 reads a step). Drawing reads no drop's corners; it reads rope links' corners in
  `render/materials.js` `localExtent` (each frame, for links drawn with a material's look). Tools read them
  when used (`queries.js` `pointInBody`).
- **What moving them costs.** A copy of `moveTo`'s corner, axis and bounds work: 0.08 ms a step for Liquids' drops,
  0.05 for Ropes' links, 0.02 for Fire's drops, on the PC. On the phone (stage 0b) the corners are 2.9 to 3.2 ms of
  Liquids' 22 ms step and 2 of Ropes' 8.
- **The last digits.** Corners worked out from place and angle differ from today's (turned a little each step) by
  up to 0.0014 px after 10 s in Liquids (94% of drops), 0.0008 px in Ropes (17% of links).
- **What a lazy scheme would be.** Drops: no corners or axes moved at all, and bounds from the place and the radius,
  or the corners worked out at the four readers' call. Links: corners worked out when drawn. It changes the last
  digits of what the fire readers see, so the fire lab and hole lab baselines would have to be taken again once it is
  said yes to: a named change (`lazyCorners`), not built. On the phone it is worth up to 3 ms of Liquids' step and
  2 of Ropes'; on the PC under 0.1 ms.

### Storage: flat arrays and cell pages

**Recommendation: wait. Not in this stage, and shrink it to what stage 3 needs when stage 3 comes.**

- Speed is no reason: stage 0's prototype found reads by index worth 0.1 to 0.2 ms in the heaviest scene, and stage
  5 takes them where arrays already exist.
- Moving storage behind the same names means accessors on `customMeta` (slower, and every spread and `in` test
  changes) or rewriting the hundreds of places that read `meta.heat`. Either is a large change for nothing the
  player sees, and every lab would have to come out the same again.
- Stage 3 needs the cells on the graphics card. The declared cell planes say what to upload: stage 3 can pack the
  active grids' `heat`, `fuel`, `wet`, `eaten` into a texture at upload time, from `CELL_PLANES`, without changing
  where the cells live. If that copy is measured too slow, cell pages (all grids in a few big arrays) are the fix, and
  then only for the planes the texture needs.
- Per body, what the drawing reads (char, wet, wear) can be read from `customMeta` the same way when the instance
  data is filled.

The corners (stage 0b) were to come with the arrays; the audit above doesn't need them: a lazy scheme for drops
is a change to `box2d/step.js` and the four readers, whatever the storage.

## Stage 2 results (2026-12-18)

**Done: parts A and B, changing nothing (`d460c46`), then the approved named changes, each its own commit (below).**

- `js/matter/state.js` declares every piece of state above (115 fields, the cell planes, Rewind's 11 groups and
  Retry's 7), and every list that was kept by hand is now made from it:
  - Rewind's snapshot and restore in `materials.js` (the material, lava and ash groups and the bodies it brings back),
    `fuels.js`, `acid.js`, `glassworks.js`, `grid.js`, `toys/dispensers.js` and `toys/rewind.js`;
  - Retry's resets in the same modules and `challenges/challenge.js` (the chimes, and the level bodies it brings back);
  - the save's dropped keys, the dispenser's saved values and the keys a load carries over (`scene/serialize.js`;
    `RUNTIME_MATERIAL_KEYS` is gone);
  - the fire lab's fingerprint (`dev/firelab.js`) and the F3 overlay (`render/cells.js`).
- Each module keeps only what is more than a copy (its hooks): the burning set, the shrink and its scaling back, the
  pits and etch shapes, the hottest cell, a fuel drop's fire size, rubber's grip from `softFrom`.
- Each list is made in its old order, and the copying functions are compiled from the declarations, so each module's
  snapshot is the same array as before.
- The Select tool's undo (`body-props.js`) is still a list by hand, on purpose: it lists what that tool edits.
- README: "Adding a piece of state", the code layout and the check.

**Proof** (the page at `localhost:8137`, a started game, after the last edit):

- `js/dev/statecheck.js`, new, can be rerun:
  - `lists()` compares each made list with the old one, written out in the check as it was at `a4b55a2` (also under
    Node).
  - `check()` runs every scene of the fire lab, the hole lab and the levels (237) side by side with the old code: a copy
    of `a4b55a2` under `dev/lab/state-old/`, in the same tab, with the same random numbers and a stopped clock. At two
    checkpoints it compares every body, joint and cell, each snapshot's contents field by field, and the save text. It
    then restores half a second back, steps 60 on and compares again. At the end it runs Retry, steps 60 on, then
    saves, loads and saves again.
  - `saves()` loads every `levels/*.json` as it is, in the old exact form and with a screen frame, in both copies, and
    compares the worlds and the saves.
- Results: `lists()` `[]`; `check()` `[]` over 237 scenes (one note, the same in both copies: `hole:jelly`'s save,
  loaded and saved again, doesn't come back the same); `saves()` `[]`. Its own test: switching one named change on
  makes `check(['campfire'])` report 122 differences.
- `mattercheck` `[]`, holelab `check()` `[]`, `checkLevels()` `[]`, firelab `check()` `[]`, `checkSolutions()` `[]`.
- `rewindlab.check()` equal to stage 0's table, field by field and scene by scene (`dev/lab/rewind-stage2-partB.json`
  against `rewind-stage0.json`): 237 scenes, 21 clean, 57 with the same continuation, `preset:cradle` unexplained.

**What a Rewind snapshot costs** (the user's condition for keeping Rewind; open question 3), on the PC, the history
full, the Benchmarks' stress scenes after 640 steps, the median of 9 runs of 60 snapshots, each copy in a freshly loaded
page of its own (the old one: `a4b55a2`'s files served from `dev/lab/state-old/`), as ms a step:

| | Shapes (`avalanche`) | Liquids (`flood`) | Ropes (`ropes`) | Fire (`inferno`) |
|---|---|---|---|---|
| Before stage 2 (two loads) | 0.013 | 0.033 to 0.037 | 0.041 to 0.043 | 0.035 to 0.048 |
| After | 0.013 | 0.035 | 0.048 | 0.043 |

The same, within what separate loads vary by. A first build was a third slower: the glass snapshot made a small array
for every body, kept or not; it now makes one only for what it keeps, and the material and moving-number copies run
their loop inside the compiled code.

**By hand in the Browser pane:**

- Exercised:
  - Rewind bar, in the sandbox, with Fire's stress scene burning: the slider scrubbed back (paused, "-3.3s"),
    Slow-motion replay (the cursor moved on an eighth of a snapshot a frame), Resume (live again, the later history
    dropped, the fire burning on, no number not finite), and Hold to rewind (20 snapshots back in 20 frames, then live).
    Frames were drawn by calling the game's own `renderLoop`: the pane draws none.
  - Save Creation, clicked (its download caught in the page), then Clear Canvas, clicked, then the file handed to the
    Load input: "Creation Loaded Successfully!", and saving the loaded scene gave the same 620 bodies, byte for byte.
    The save also showed the "changing" fault: after the Rewind, none of the 620 bodies had its exact grip and weight
    written.
  - Retry in a level, level 5 (Melt the Gate):
    - Show a solution, then Go, clicked. Acid ate the gate (melt 0.11, the gate taken out, two pieces made).
    - Pause, then "Snap everything back and keep your pieces", clicked. The gate came back whole (the same area),
      cold, `melt` 0; the pieces were gone; the player's acid drops were back at `strength` 1 and `spent` 0.
    - Go again: solved in 147 frames.
    - Restart the level ("Start over") also tried: it builds the level anew.
- Not exercised by hand: Copy Shareable URL (the same `serializeScene`), the level editor's save (no runtime keys
  reach a level file: `saves()`), My Levels import and export, and the hole lab's scenes in the UI.

**Part C: the named changes, made 2026-12-18** (approved by the user: the fields Rewind doesn't restore, the
inconsistencies in saves, the keys that mean two things, the corners). Each was made as its own commit after parts A and
B (`d460c46`, where nothing had changed), with the checks run in a freshly loaded page after it:

| Change | What the player notices | Checks after it |
|---|---|---|
| Rewind keeps `faceChar`, `litTick`, `litX`, `litY`, `smother`, `ashRide`, `lift`, `lean`, `tarDue`, `tarFrom`, `shocked`, `etchRough`, `blastWear` (`09cf087`) | after a Rewind, a log's black face, a fire's spread, smothering, ash in a plume, rubber's tar, heat shock, etched metal's grip and blast wear are as they were at that moment; a restore no longer puts out burning tar lumps | labs and solutions `[]`; `rewindlab`: those 13 rows gone, nothing new, the continuation the same in the same 57 scenes (`dev/lab/rewind-stage2-rewindfix.json`) |
| Saves: a body is "changing" only while a runtime key holds more than its empty value (`changing()`); `nextTearAt`, `streakUntil`, `brokeAt`, `_lastRing`, `flash` not saved (`e3700d2`) | a scene saved after a Rewind or a level's Retry keeps its exact grip and weight (Fire, saved straight after a restore: 518 of 611 bodies exact, none before) | labs and solutions `[]`; every level file loads and saves as before |
| The keys that meant two things renamed: `burntOut`/`acidSpent`, `rubberWas`/`etchGripWas`, `rubberSoft`/`glassSoft`, `lavaCool`/`tarCool`, `sandToGlass` (glass keeps `glassMelt`), `coalCrumbled`/`paperTorn` (`d80fb22`) | nothing | labs, solutions and level loading `[]`; `rewindlab` the same but for the names. No old save or level file holds any of them (runtime keys) |

`statecheck` now reports exactly these changes against `a4b55a2` (its lists, and every snapshot after a restore), as
it should; the inventory above is as at `a4b55a2`.

**Not made, and why:**

- **The corners, moved only when read: none.** The simulation reads drops' bounds (made from the corners) in every
  scene with fire, gas or sparks, and bounds made another way change the last digits, so drops don't qualify; rope
  links' corners are read by the drawing every frame, so not moving them each step saves nothing. Nothing else was
  looked at that the simulation never reads.
- **Rewind gaps that need more than a declaration:** rubber's grip and bounce (a hook to set the body's grip), a
  shrunk body's area and mass, the step counter and what is timed by it (keeping it changes every continuation),
  acid drops that never ate, `hottest`, lava's `pooled` and ash's `fade` (set by the restore; small), the gas kept
  every few snapshots, the chimes, module state (bursts, fizz, sparks) and Box2D's own. Left for a later change.
- **Saves:** the keys a ball, plain box or hull piece keeps on load and a stroke, shape or drop doesn't (`melt`,
  `pits`, `blastWear`, `bead` and the rest): carrying them needs each module to take the body back on load (pits into
  etch.js's set, cracks into blast.js's). Left as it is.
- **Retry** (`retryClearsMarks`: wood stays charred and a blasted wall weaker after Retry, and the blast's cracks):
  outside what was approved; still a switch in `CHANGES`, off.

**Storage:** not built. The recommendation in "Storage" above is to wait and let stage 3 take the cell planes from the
declarations.

**Seen in passing:** after frames were driven by hand on Liquids, the canvas liquids once threw `IndexSizeError`
(`drawSparkles`, `render/liquids.js` line 276: a negative radius, -0.012). It is drawing code this stage didn't touch.
The dev server sometimes drops one of the ~110 level requests a page load makes, and the game then stays on "Loading…"
(`ERR_CONNECTION_TIMED_OUT`). Curl got all of them at once. It went away once the ~1,000 closed connections the
labs' loads had left (Windows' TIME_WAIT) had cleared, about two minutes without loading: a reload then started the game
again.

## Stage 3: WebGL drawing (design)

Written 2026-12-18, from the code at `35b2ea4`, before the code.

### What draws today, and what it costs

A frame (`loop.js` `renderLoop`) is drawn on one 2D canvas, in this order: the bars, backdrop and terrain (kept as a
picture between the frames that change them, `backdrop-cache.js`), black holes' wells and portals, goals, jellies,
then `render/bodies.js` `drawPhysicsBodies`: motion trails, scenery, every body one by one (`drawRigidBody`: magnets,
fans, dispensers, cars, spikes, notes and plain shapes in `bodies.js` itself; bodies with a material in
`render/materials.js`), the liquids, the drops left over (grains, and every drop at Low graphics), gas, flames, sparks
and the F3 cells. After the bodies: pickups, the editor's marks, joints and thrusters, particles, the laser, the
workshop tools, the holes (`holes.js`, whose lens in `holes-lens.js` copies the canvas into WebGL and bends it),
previews, the selection and blast rings.

A body with a material (`materials.js` `drawSolid`, `drawStroke`) is, each frame and in this order: its outline
filled; its painter's pattern clipped to it, in its own frame (`PAINTERS`: grain, sheen, speckles, checks, frost,
panes, rules, flecks, band, gloss; at High only); acid's pits (`etch-look.js`); char: cell by cell
(`burn-look.js`: blocks, crack pictures made in script, ash, glow) or as a whole (`char.js`: darkening and crack
lines); wet as a dark wash; heat as a whole (metal's dark and glow, others' red) or cell by cell (`cells.js`
`drawCellGlow`: a picture of the cells made in script each frame, stretched over the body); metal's halo
(`lighter`); TNT's fuse flash; the outline stroked; a fresh crack's flash; a ball's spoke; a balloon's knot. The
painter's pattern is made each frame again from the body's own seeded random numbers, so it is the same every
frame.

**Two WebGL contexts already:** the liquids (`liquids-gl.js`) and the holes' lens (`holes-lens.js`), each on its
own canvas, each copied onto the 2D canvas with `drawImage`.

**Measured** (2026-12-18, this PC: RTX 4090, Chrome, the app's Browser pane, canvas 1536 x 1152;
`js/dev/drawlab.js` `parts()`: each scene stepped 10 s (fire lab scenes 20 s), then frames drawn with the world
paused, the graphics card made to finish every frame, ms a frame; "solids" is all of `drawPhysicsBodies` less the
four parts beside it):

| Scene (bodies) | Frame, High | Solids and strokes, one by one | Liquids | Gas | Flames | Sparks | Frame, Low | Solids, Low |
|---|---|---|---|---|---|---|---|---|
| Shapes, `avalanche` (537 plain shapes) | 6.5 | 6.0 | | | | | 6.1 | 6.3 |
| Liquids, `flood` (1,567, mostly drops) | 1.6 | 0.6 | 0.5 | | | | 2.0 | 1.5 |
| Ropes, `ropes` (1,148: 748 plain and 396 wooden links) | 8.3 | 6.8 | | | | | 5.3 | 3.5 |
| Fire, `inferno` (647) | 11.4 | 9.8 | 0.5 | 0.25 | 1.0 | 0.14 | 3.6 | 2.3 |
| `pile-lava` at 20 s | 24.5 | 21.6 | 0.3 | 0.24 | 1.1 | 0.11 | 9.1 | 7.6 |
| `bigwood` at 20 s | 5.5 | 3.2 | 0.7 | 0.38 | 1.3 | | 2.1 | 0.9 |
| `campfire` at 20 s | 2.9 | 1.5 | 0.4 | 0.12 | 0.7 | 0.13 | 1.0 | 0.4 |

- **The solids drawn one by one are 75 to 90% of every frame but Liquids'**, at High and at Low.
- **Most of it is not the script.** The game's own script is 0.7 ms of Shapes' frame and about 5 of
  `pile-lava`'s; the rest (5.7 and 18 ms) is the browser turning the canvas's paths, clips and state changes into
  pixels, which the script's clock doesn't see: in the profile it is the wait for the finished frame. The figures
  in "Where the time goes" (6.2 ms for `pile-lava`'s frame) were the script's alone. In play the two run side by
  side, so a frame takes about the longer of the two: `pile-lava` can't draw faster than about 40 a second here.
- Plain shapes cost as much as material ones (Shapes: 537 plain bodies, 11 µs each): it is the count of separate
  paths and fills, not the look.
- Flames are about 1 ms, gas and sparks a few tenths, liquids half a millisecond (already WebGL).

### The parts, in order

The audit changes the order inside the stage: the bodies are nearly all of it, so they come first and in steps,
split by what makes a body's look change from frame to frame. Flames and gas come after and are measured again
then. Each part ends with the five checks, `piclab` and `drawlab` before and after, and can be committed by
itself.

**A. One scene context.** `render/scene-gl.js` owns one offscreen canvas and one WebGL context for the whole
scene. The liquids and the holes' lens draw through it (each sets all the state it needs at every draw, since
they no longer own the context). The canvas is sized to the world's picture, and a user draws into part of it.
- **Lost context:** on `webglcontextlost` everything that uses it says "not now" and the canvas draws as today; on
  `webglcontextrestored` each user builds its programs and textures again on first use, and the bodies' kept
  pictures are painted again.
- **The fallback is forceable:** `setSceneRenderer('canvas')` (and back with `'auto'`), as `setLiquidRenderer` is
  for the liquids today.
- The F2 meter shows which renderer drew.

Expected gain: none on the PC; one context on a phone. Check: liquids and holes pictures the same to the bit as
before (the same shaders on a different canvas).

**B. Bodies whose look doesn't change: kept pictures.** A body is painted once, by today's own drawing code, into
a picture in its own frame, kept in an atlas (texture pages of 2048 x 2048, packed in shelves), and drawn each
frame as one quad (two triangles) turned and moved to where the body is; all of them in a few calls, into the scene
context, and the result put on the canvas with one `drawImage` where the bodies are drawn today.
- **Painted by the same code.** `core/canvas.js`'s `ctx` becomes a binding that can point at another 2D context
  for a while (`drawingOn(pictureCtx, fn)`), so `drawRigidBody` paints the picture with the same lines it draws
  the canvas with, under a transform that puts the body in the picture at rest. No painter is rewritten.
- **Kept until it changes:** the picture's key is the body's outline in its own frame (its local corners, to
  1/64 px), its colour, material and the fields its drawing reads (thickness, points, frayed ends, rough outline,
  cell outline, ice's melt, paper's wet lines, obsidian, leaf, note, chime), whether it is fixed, the graphics
  quality and the canvas pixels to a world unit. A changed key paints it again.
- **Which bodies:** this part takes only the bodies whose look is still: no heat to draw, not burning or
  charred, not wet, not etched, no fuse, flash or crack flash running, not the golden ball (it pulses). Everything
  else is drawn on the canvas exactly as today. To keep the order bodies are drawn in, the list is cut into runs
  of the kept and the not kept, each run drawn in turn; past a few runs (a scene where they alternate a lot), the
  not kept are drawn after the kept, which only shows where two of them overlap.
- **No triangles for the outline**, against the plan's sketch: the picture's own edge is the outline, as the
  canvas anti-aliases it, with strokes' round ends, broken pieces' rough edges and cell outlines included for
  free. Triangles would only save atlas room on long thin things drawn at a slant; a body whose picture would be
  over 1024 texels a side is drawn on the canvas instead.
- **New pictures per frame are capped** (a preset of 1,000 bodies would otherwise paint them all in one frame); the
  rest are drawn on the canvas until their turn, which looks the same.
- **What can differ from today:** the picture is resampled (bilinear) when the body isn't at a whole canvas pixel
  of where it was painted or is turned, so edges and one-pixel specks are a little softer. A fixed body is painted
  at its own fraction of a pixel and is not resampled. The tolerance for `piclab` is measured from exactly that:
  the canvas's own picture of a scene against the same picture moved by a fraction of a pixel and turned through a
  kept picture on the canvas (no WebGL), so it is the resampling alone.

Expected gain: Shapes, Ropes and the cold bodies of the fire scenes, which is most of their 6 to 22 ms.

**C. Changing looks in the shader.** Each picture is split in three, in the same atlas place on three pages: the
inside (fill, painter, pits), its mask (the outline's coverage, which the canvas clips to) and the edge (outline,
spoke). The shader lays on the inside, in today's order, what changes from frame to frame, from per-body numbers
worked out by today's functions: the melt fade, the char wash, the wet wash, metal's dark and glow and other heat's
red, the fuse flash; then the edge; then, adding light, metal's halo (its coverage a fourth picture) and a crack's
flash. Same-first: the colours are today's (`metalGlowRGBA`, `heatColor`, `wetShade`), so the sums are canvas
compositing written out. A light that adds is written as premultiplied colour with no alpha, which adds on the
scene canvas and adds again when copied onto the 2D canvas, as `lighter` does.

**D. Cells.** What is drawn cell by cell: the cells' heat glow (`drawCellGlow`), burning in cells (`burn-look.js`:
blocks, ash, glow, crack pictures) and acid's dark round eaten cells. Following the stage 2 recommendation, the
cells stay where they are: at upload the active grids' planes (from `CELL_PLANES`: heat, fuel, wet, eaten, and the
state) are packed into one texture, a rectangle a grid, and the shader works the colours out. The cell colour
functions move to the shader with the canvas copies kept as the fallback. Crack pictures (`crackTile`: a quarter of
`bigwood`'s frame in script) become a function in the shader. Cell pages are built only if packing is measured too
slow, and only after the user says yes. Measured before it is built: what is left of the fire scenes' frames after
C.

**E. Flames, sparks and gas** in the scene context: the flame field `fire.js` works out in script stays (it is
script work on a coarse grid, the same on every device) and is uploaded as a texture, with the colour tables
(`FLAME_TABLES`) as a small texture, instead of being drawn in the canvas cell by cell; sparks as points; gas's
field uploaded and blurred in the shader. Measured first: 0.7 to 1.3 ms of a frame on the PC.

**F. The rest:** drops at Low graphics and grains, motion trails, the knot, spikes and notes' text. And the fallback
cut to the Low look (decided 2026-12-18): this changes what a player without WebGL sees at High, so it is listed as
a named change to make once every look is in WebGL, not made in this stage.

### What is checked, and how

- After every part, in a freshly loaded and started page with no failed modules: `holelab` `check()` and
  `checkLevels()`, `firelab` `check()`, `checkSolutions()`, `mattercheck` `check()`, all `[]`. Drawing must not
  change what happens. Two things drawing writes today stay written once a frame whoever draws: a fresh crack's
  `crackFlash` and a note's `flash` fade as they are drawn, so a body with either running is drawn on the canvas.
- `piclab`: the scene renderer forced to the canvas, then auto, one picture straight after the other (with a
  throwaway picture first), for the Benchmarks scenes and fire lab scenes, compared within the measured tolerance.
- `drawlab`: `parts()` and `times()` with the scene renderer on the canvas and on WebGL in the same tab, in turns.
- By hand: tools, Rewind, Retry, level select, the editor, resizing (the canvas and the atlas's pixels to a world
  unit change), Low and High, F2, `WEBGL_lose_context` (lose it and restore it) and the forced fallback.

### Not changed in this stage

- **The liquids' twelve layers.** Adding a kind of drop still needs a fourth field picture in `liquids-gl.js`. One
  context makes no texture unit scarcer, but the shader is written for three pictures by hand; making its source
  from the number of layers is a small change best made with the next kind of drop.
- **The simulation and the cells' storage** (stage 2's recommendation stands).

## Stage 3 results (2026-12-18)

Parts A to D are built and checked; E is measured and left, F is a named change. In short, on the PC, ms a frame with
the graphics card finishing it, before stage 3 and after:

| Scene | Before | After |
|---|---|---|
| Shapes (`avalanche`) | 6.2 to 6.5 | 0.7 to 1.1 |
| Ropes (`ropes`) | 7.9 to 8.3 | 2.2 to 2.4 |
| Liquids (`flood`) | 1.5 to 1.6 | 1.5 to 1.6 |
| Fire (`inferno`) at 10 s | 10.9 to 11.6 | 3.2 to 3.5 |
| Fire at 15 s | 14.0 to 14.6 | 3.8 to 4.0 |
| Fire at 15 s, Low graphics | 4.5 to 4.7 | 2.6 to 3.2 |
| `pile-lava` at 20 s | 21.8 to 24.4 | 2.0 to 3.3 |
| `stack` at 15 s | 2.4 | 0.95 |
| `bigwood`, `campfire` | 2.8 to 3.3 | the same (a few bodies: drawn on the canvas) |

The phone's numbers are measured after the push (see the end of this section).

**Part A, one scene context: done.** `render/scene-gl.js` owns the one WebGL context. `liquids-gl.js` and
`holes-lens.js` draw through it. The lens has a uniform of its own for the height of the canvas it draws on, since its
picture's size and the canvas's are no longer the same. The liquids lay their picture's last row and column again one
pixel past it, because `drawImage` from part of a canvas blends in the pixel just past the part it copies.
`setSceneRenderer('canvas')` forces the canvas for everything, and `loseScene()` and `restoreScene()` lose and get back
the context. The F2 meter names the renderer.
- Pictures of 13 scenes (liquids of every look, the hole lens, gas, fire) against the old code, each set in a freshly
  loaded page: the same to the bit, except one row at the bottom edge of the liquids' picture (1 of 255).
- Losing the context: liquids go to the canvas and come back once it is restored.
- The five checks: `[]`.

**Part B, bodies with a still look from kept pictures: built.** `render/bodies-gl.js`; `core/canvas.js`'s `ctx` can
point at another context for a while (`drawingOn`). Changes to the design, found while building:
- A run of fewer than 8 kept bodies is drawn on the canvas instead. Copying a large picture for a few bodies cost
  about 1 ms in Fire.
- The labs' preset pictures start the step counter at 0 (`holelab` `reset()`). Without it, two takes of Liquids
  differed in the world itself, not in the drawing.

Measured in one tab, the GL bodies off and on in turns (`setGlBodies`), three rounds, ms a frame with the card
finishing it:

| Scene | Before | After |
|---|---|---|
| Shapes (`avalanche`) | 6.2 to 6.5 | 0.7 to 1.1 |
| Liquids (`flood`) | 1.5 to 1.6 | 1.5 to 1.6 |
| Ropes (`ropes`) | 7.9 to 8.3 | 2.2 to 2.4 |
| Fire (`inferno`) | 12.8 to 13.1 | 12.9 to 13.0 (every body there is hot or burning: part C) |
| `pile-lava` at 20 s | 23.9 to 24.4 | 9.5 to 10.0 |
| `bigwood` at 20 s | 5.1 to 5.9 | 5.1 to 6.1 |
| `campfire` at 20 s | 2.7 to 3.1 | 2.8 to 2.9 |

The picture against the canvas's (`drawlab.pair`: only the bodies' renderer switched; the share of pixels that
differ by more than 0, 16, 32 and 64 of 255, and the largest difference):

| Scene | > 0 | > 16 | > 32 | > 64 | largest |
|---|---|---|---|---|---|
| Shapes | 7.1% | 0.84% | 0.08% | 0 | 65 |
| Ropes | 6.6% | 0.75% | 0.05% | 0 | 49 |
| Liquids | 0 | 0 | 0 | 0 | 0 |
| `pile-lava` | 10.5% | 0.66% | 0.02% | 0 | 63 |
| `bridge` | 0.6% | 0.04% | 0 | 0 | 38 |
| `tower` | 0.56% | 0.02% | 0 | 0 | 39 |
| `campfire` | 0.11% | 0 | 0 | 0 | 16 |
| `glass-lava`, `acid-gate` | 0 | 0 | 0 | 0 | 0 |
| Fire (`inferno`) | 0 | 0 | 0 | 0 | 0 |

- What differs is where pictures are resampled: edges and thin painter lines (wood grain) of moving or turned bodies
  come out about half a pixel softer (looked at in the difference pictures). Resting bodies differ by at most 16 to
  39: the small canvas is drawn by the processor and the game's by the graphics card, and they anti-alias a little
  differently.
- **The tolerance stated:** under 0.5% of the picture differing by more than 32, under 0.1% by more than 64, and a
  mean difference under 1. Every scene passes.
- Fire first differed (0.15% by more than 64, in patches by the burning piles). The cause, found in part C: the
  pictures that bodies burning in their cells are drawn through (`cells.js` `pic`, `burn-look.js` `scratch`) only
  grow, and what an earlier body left in them shows along a later one's bottom and right edges. So that picture
  depends on the order bodies are drawn in, and painting kept pictures changes the order. `pair` takes a throwaway
  of each first, which mostly hides it (named change C1 below removes it).
- The five checks with part B: `[]`.

**Part C, changing looks laid over kept pictures: built.** A body that is hot, wet, burning (not in its cells) or
has a lit fuse keeps three pictures side by side, painted by the canvas's own code (`render/materials.js`
`paintingPart`). The first is its inside: fill, pattern, acid's marks, and the char once the fire is out. The second
is a mask: red where the colours go (its outline), green half of hot metal's halo, blue its cracks. The third is its
outline and spoke. Each frame `changingLook` works out the colours with the functions the canvas uses: char,
glowing cracks, wet, hot metal's dark and glow, the glow of anything else hot, the halo and the fuse's flash. They go
with the body's corners, and the shader lays them over its inside in the canvas's order. The halo is added as light,
with no alpha, as the canvas's `lighter` does. Still drawn on the canvas: coal heating up or burning (its fissures
widen as it heats), bodies hot or burning in their cells (part D), acid's bites, ghost logs, melting ice, wet paper,
melting, and a balloon's knot. Found while building:
- When the atlas was full, a page was started over during a frame, and the bodies already queued from it that frame
  showed the new pictures painted over theirs (stray dots). A page used this frame is no longer started over, and a
  page that is started over is cleared, since a picture's edge is sampled half a texel past it.
- `drawlab.looks()` is a new test: pile-lava's heap with its bodies given, in turn, hot metal, wet, a fuse on and
  off, fire, heat, char after the fire, wet and hot together, or nothing. It is only drawn, at a pinned clock.
- `pair` also reports `noise`, how much two canvas takes differ, and compares with the nearer one.

Measured in one tab, the GL bodies off and on in turns, three rounds, ms a frame with the card finishing it:

| Scene | Before (canvas) | After part B | After part C |
|---|---|---|---|
| Fire (`inferno`) | 10.9 to 11.5 | about the same | 9.3 to 9.6 |
| `pile-lava` at 20 s | 21.8 to 22.5 | 9.5 to 10.0 | 2.0 to 3.3 |
| `bigwood` at 20 s | 2.8 to 3.3 | | 2.8 to 3.3 |
| `campfire` at 20 s | 2.4 to 3.0 | | 2.1 to 2.2 |

(The canvas numbers are lower than part B's table: that was measured in an earlier page.) What Fire still costs:
of its 165 bodies with a material, 102 are drawn from pictures. Of the 62 left, the 26 hot or burning in their cells
cost about 5 to 6 ms, and the 36 lumps of coal heating up about 1 ms. Flames are about 1 ms.

The picture against the canvas's (share of pixels differing by more than 32 and 64, and the largest difference):

| Scene | > 32 | > 64 | largest |
|---|---|---|---|
| Shapes | 0.082% | 0 | 65 |
| Ropes | 0.05% | 0 | 51 |
| Liquids | 0.002% | 0 | 49 |
| `pile-lava` | 0.035% | 0 | 78 |
| `pile-lava` at Low | 0.038% | 0 | 72 |
| `bigwood`, `campfire`, `tower`, `bridge`, `metal-glow`, `hot-beam`, `paper-fuse` | 0 to 0.001% | 0 | 0 to 39 |
| `looks()` | 0.26% | 0.05% (worst seen 0.08%) | 236 |
| `looks()` at Low | 0.18% | 0.037% | 230 |
| Fire (`inferno`) | 0.01% | 0 (0.18% on the first pair after other scenes: C1) | 53 |

- In `looks()` the largest differences are sparks (drawn with chance). The rest are edges of moving bodies, softer
  by resampling, most of all the white-hot rims of hot metal.
- Many fire lab scenes come out at 0 because their bodies hold cells or come in runs of fewer than 8.
- Fire's first pair after other scenes: canvas takes match each other, and the WebGL take differs by the burning piles.
  With the two scratch pictures cleared before each body (tried, then put back), it is 0.011% and 0. So it is the
  drawing order through those pictures, not part C.
- Checked by script, with errors caught (none): a lost and restored context while layered bodies are shown,
  zoomed and panned views (scales 0.6 and 1.37: at most 0.002% by more than 64), the pane resized to 768 x 1024, levels
  0, 3 and 7 with Retry and a Rewind (all 0), the level editor, Low and High graphics, and the F2 meter (it names
  `webgl`, or `canvas (forced)`). Not checked: the tools used with a real pointer, and the level select screen by eye.
- The five checks with part C: `[]`.

**Part D, cells: built, differently from the design.** The design had the cells' planes packed into a texture and
the cell colour functions moved into the shader. Built instead: the colour functions stay where they are, once, and
only their output goes to the graphics card. `cells.js` `cellGlowLayer` and `burn-look.js` `burnLayers` are the first
halves of `drawCellGlow` and `drawBurnLook`, split off unchanged: the per-cell loops that make the pictures one pixel a
cell (the glow; or the brown or ash, the char, the faces' glow and the cracks' glow). The canvas draws them as before.
For a body drawn from kept pictures, `changingLook` gets them each frame, `bodies-gl.js` copies them into one texture
(1024 x 1024, one upload a frame of the rows used, each picture with a texel of nothing round it), and the shader lays
them over the inside between the wet and the outline, under the mask, as the canvas clips them. The burn look's crack
tiles go into a texture of their own once. The burn look is drawn by the canvas in two smoothed steps: the cells
stretched to texels of about a screen pixel and cut by the tiles there, then those texels stretched to the screen. The
shader does both: four texels of the first step a pixel, each with its cell values and its tile texel. Why not the
design's way: same-first. The colours, the flicker and the edge cells copied from a neighbour stay in one place, and
the pictures match the canvas's within the tolerance at once. The cost of the loops stays in script: about 0.3 ms of
Fire's frame. Moving them to the shader is for when a look is new and written once for WebGL.
- Still on the canvas: lines (drawn strokes) hot or burning in their cells (their cells are cut to their parts and
  round ends), bodies with acid's bites or blackening, coal heating up (its fissures widen), and any whose char lies
  over all of it as well.
- At Low graphics the canvas never draws a body's cells, so grid bodies now use their plain kept pictures at Low too
  (before, any hot or burning grid went to the canvas): Fire at Low 4.6 to 2.6 ms.
- Coal burning in its cells has its own char, not the fissures over all of it, so it no longer goes to the canvas for
  them.
- `drawlab.pair(scene, s, { fewest: 1 })` lets a scene of a few bodies use WebGL, to compare its pictures (the game
  draws fewer than 8 on the canvas). `drawlab.stillPair(scene)` compares one built world drawn both ways, never
  stepped: a Benchmarks scene doesn't build the same world twice (finding N1 below), so `pair` there compares
  different worlds now and then. `presetPicture` gives the steps and the frames each their own random numbers.

| Scene | Canvas against canvas (noise) | > 32 | > 64 | largest |
|---|---|---|---|---|
| Fire (`inferno`, `pair`, steady) | 0 | 0.027% | 0 | 57 |
| Fire (`stillPair`) | 0.145% | 0.153% | 0.017% | 220 |
| Fire zoomed out (0.6) | | 0.027% | 0 | 65 |
| `bigwood` at 40 s; at zoom 2.6; at 0.35 | 0 | 0.001%; 0; 0.020% | 0; 0; 0.001% | 63; 40; 91 |
| `bigpaper`, `bigrubber`, `bigcoal`, `paper-candle` (`fewest: 1`) | 0 | 0 | 0 | 19 to 32 |
| `coal-lump`, `plank-front`, `tyre`, `campfire`, `hot-beam` | 0 | 0 to 0.004% | 0 | 38 to 67 |
| `stack` (`fewest: 1`) | 0 | 0.015% | 0.008% | 193 |
| `looks()`; at Low | | 0.258%; 0.085% | 0.052%; 0.020% | 235; 246 |
| Fire at Low (`pair`) | 0.34% by more than 64 | | 0.31% | 237 |

- Fire at Low: two canvas takes differ as much as the WebGL take does, all in the flames (looked at): the flames at
  Low vary from take to take by themselves.
- The first `pair` of Fire in a freshly loaded page differs in the flames at the piles' edges (0.49% / 0.14%), the
  canvas takes as much as the WebGL one; from the second on it is the steady value above.
- A lost and restored context while bodies burn in their cells, and the forced canvas (no body drawn from pictures,
  F2 says `canvas (forced)`): no errors.
- Same tab, GL bodies off and on, three rounds: Fire at 15 s 14.0 to 14.6 → 3.8 to 4.0 ms (at 10 s 11.3 to 11.6 → 3.2
  to 3.5), Fire at Low 4.5 to 4.7 → 2.6 to 3.2, `coalbed` 2.8 to 3.0 → 2.1, `stack` 2.4 → 0.95.
- The five checks with part D: `[]`.

What is left of Fire's frame after D (`parts`, High): bodies 3.1 ms, of which flames 1.3 to 1.5, liquids 0.5 to 0.8,
gas 0.3 to 0.5, sparks 0.1 to 0.2, and the solids 0.3 to 0.8.

**Part E, flames, sparks and gas: measured, not built.** Flames are 1.3 to 1.5 ms of Fire's frame at High and 0.8 at
Low. What a shader could take is the High-only smoothing, a `blur(1.2px)` filter over the flame picture: about 0.5 to
0.7 ms. The flame field and its colouring are script work on a coarse grid, and stay (the simulation stays on the
processor). Matching Chrome's blur kernel closely enough for the tolerance would be most of the work, for a gain of
half a millisecond on the PC. Gas (0.1 to 0.5 ms) and sparks (at most 0.2 ms) are smaller still. Left as they are. If
the phone shows the flames much dearer, they are the next thing to move, with a look written once for WebGL.

**Part F: the fallback cut to the Low look: a named change, not made** (F2 below). The canvas fallback draws today's
look, whatever the setting. It is used when WebGL is missing, fails to set up, or its context is lost, and the page
goes to it by itself:
- Missing: `scene-gl.js` gets no context and every user draws on the canvas.
- Fails to set up: a program that doesn't compile or link makes `bodies-gl.js` warn once and draw on the canvas for
  that context.
- Lost: everything goes to the canvas until the context is restored, then the programs and pictures are made again.
Tested with `setSceneRenderer('canvas')`, `loseScene()` and `restoreScene()`.

**Adding a kind of drop** is not eased by this stage. The liquids' twelve channels are full, and a thirteenth kind
still needs a fourth field picture in `liquids-gl.js`. One context makes no texture unit scarcer, but the shader is
written for three pictures by hand. Making its source from the number of layers is a small change, best made with the
next kind of drop. A new solid, by contrast, gets the kept pictures for nothing: they are painted by its own drawing
code.

**On the phone (measured after the push, the evening of 2026-12-18).** Honor Magic V2, Chrome 159, Adreno 740, inner
screen 718x652 CSS pixels at 3x (canvas 1436x1304 at High, 718x652 at Low). The four Benchmarks, stage 3 (the main
checkout, 5d6cc72 plus stages 4 and 5's first commits, which don't touch the drawing) against the copy from before it
(35b2ea4, `dev/lab/pre-stage3/`), both from the PC's dev server over `adb reverse`, in turns, minutes apart. Thermal
status 0 and the skin at 34.9 °C throughout; the caps were 1.34 of 2.02 GHz and 2.23 of 3.19 throughout, and the middle
cores' moved by themselves (2.32, then 1.79, then 1.65 of 2.80): only runs under the same caps are compared. The screen
ran at 60 Hz in the High runs and up to 90 Hz in the Low ones (the phone picks the rate; not the 120 Hz of the
baseline), so Shapes is held by the screen. The phone had no network that evening: the scripts the page takes from
CDNs were answered from the PC through DevTools.

| fps (drawing ms a frame: script less physics) | Shapes | Liquids | Ropes | Fire |
|---|---|---|---|---|
| High, before stage 3 | 59 (4.5) | 36 (4.9) | 32 (12.9) | 21 (19.0) |
| High, stage 3 | 60 (4.4) | 37 (4.7) | 41 (9.7) | 23 (16.1) |
| Low, before stage 3 | 85 (3.9) | 41 (1.8) | 54 (7.0) | 35 (5.7) |
| Low, stage 3 | 88 to 90 (3.3 to 3.5) | 41 (2.1) | 43 to 44 (9.2 to 9.4) | 32 to 34 (5.9 to 6.1) |

(High: one run each under caps of 1.79 GHz; the first pair, at 2.32, had the old copy's caps drop during its run and
is left out, though it pointed the same way: Ropes 59 against 32, Fire 30 against 22. Low: two runs of stage 3 and one
of the old copy under 1.79; its other run, at 2.59, is left out.)

- **At High stage 3 helps where bodies are many:** Ropes 32 → 41 fps, Fire 21 → 23 fps with its speed 67 → 71%.
  Liquids is held by physics and Shapes by the screen.
- **At Low it costs in Ropes:** 54 → 43 to 44 fps. Fire is about level, 35 → 32 to 34.
- **It is the WebGL bodies:** Ropes at Low in one page, GL bodies on and off in turns: 42 and 42 fps on (drawing 9.3 to
  9.4 ms), 48 and 51 off (7.3 to 7.5).
- **Why: the phone runs the game's script without V8's optimising compilers.** Android's Advanced Protection is on
  (`settings get secure advanced_protection_mode` is 1), and in Chrome it turns the JavaScript optimisers off. A loop
  of plain stores into a `Float32Array` (1,200 bodies' worth) takes 5.8 ms on the phone against 0.039 on the PC, 150
  times as long; the same stores made with `set` and `copyWithin` take 0.72 against 0.077, 9 times. The live site
  measures the same as localhost. So on this phone each body's script in `bodies-gl.js` (the look, the comparison with
  its picture's record, its six corners: `keepBody` was 41% of a Ropes frame's samples) costs more than the few canvas
  calls it replaces when the canvas is small. At High the canvas's own drawing is dearer, and WebGL wins.
- **Tried and dropped:** `keepBody` rewritten with plain stores in place of the typed-array calls and the closure.
  Its corners came out the same to the bit (the vertex arrays sent to the card compared in 14 scene and quality pairs,
  old and new code drawing the same frozen world in one page). On the PC it was 12% faster (0.68 against 0.77 ms for
  all of Ropes' bodies), on the phone 75% slower (11.6 against 6.6 ms). Not kept. On this phone, script that hands its
  work to built-in calls (typed-array copies, canvas calls, WebAssembly) wins over script that does it itself.
- **A lost context on the phone:** frames go on, all 1,145 bodies are drawn on the canvas, WebGL is back on restore,
  the forced canvas works, no errors (the live site, Fire and Ropes).
- **What could be done about Low: the user chose (a), to leave it (2026-12-18).** (a) leave it, since High gains more
  than Low loses; (b) pick the bodies' renderer by timing both, as `render/resolution.js` picks the canvas's size; (c) cut the
  script a kept body costs: instanced quads (`ANGLE_instanced_arrays`, which the phone has) would write about 30
  numbers a body instead of 150, and a number counting changes could stand for the 25 comparisons with the picture's
  record. Neither gain is measured.

### Named fix made in stage 3

- **F1. Acid's bubbles no longer throw with the labs' stopped clock.** The `IndexSizeError` seen in stage 2
  (`drawSparkles`, `render/liquids.js`, radius -0.012) is reproduced. holelab, levelcheck and the level AI's harness
  stop `performance.now()` at -1e12, and `%` keeps the sign in JavaScript, so a bubble's phase came out below 0. For a
  drop whose id is a multiple of 5 and 2 more than a multiple of 17, with radius 4.2, that makes the radius -0.012353,
  and `arc` throws (with the canvas and with WebGL). The phase is now wrapped into 0 to 1. The game's clock never goes
  below 0, so what the game draws is unchanged to the bit; only the labs' stopped-clock frames now draw instead of
  throwing.

### Named changes found in stage 3, not made

- **C1. The cell and burn-look pictures start clean for each body.** `cells.js` `pic` and `burn-look.js` `scratch`
  only grow, and what an earlier body left there shows along a later one's bottom and right edges (their own comments
  say so). Clearing the part used before each body would remove that seam. The picture would then no longer depend
  on drawing order, so the WebGL and canvas pictures of Fire would match on the first take too. It changes what is
  seen (a seam goes), so it waits for a yes.
- **F2. The canvas fallback draws the Low look** (decided 2026-12-18 as the aim). A player without WebGL at High would
  see less, so it waits until every look is in WebGL.

### Findings outside stage 3

- **N1. A Benchmarks preset doesn't build the same world twice.** Fire (`inferno`) built three times with nothing
  drawn (`drawlab.build`, which seeds `Math.random` but leaves the clock running) gives three worlds; with
  `performance.now` pinned, the same one three times. So something its steps reach reads the wall clock; not traced
  (the simulation's own reads of it are timing, sound and scorch marks). Shapes and Ropes repeat. The labs pin the
  clock, so their scenes repeat. Not a drawing leak: it happens in a page where nothing has been drawn.
- **N2. The yardstick phone runs JavaScript without the optimisers** (Android's Advanced Protection, on: see "On the
  phone" above). It was most likely on for the baseline too, which would explain why the game's script was 7 to 10
  times slower than the PC there and Box2D's WebAssembly only 3.3. Every phone number in this document is under it.
  A phone without it will run the script much faster than these numbers say; this one rewards work done in built-in
  calls and WebAssembly (stage 7) more than most. It is the user's setting, and not touched.
- **N3. Without a network the game stops at "Loading…".** Tailwind and Lucide come from CDNs; when they fail to load
  (the phone was offline), the start never finishes and the sandbox doesn't open (`state.mode` stays null). The game's
  own files were all there. Not traced further.

## Stage 4: reactions (design)

Written 2026-12-18, from the code at `5d6cc72`, before the code. The audit's full notes (every function, its reads,
writes and draws of chance, with line numbers) were kept beside the work; what decides the design is below.

### Where reactions live today, and when they run

One physics step (`loop.js` `physicsStep`), in order, with the reaction work in it:

1. Balloons lift and pop (`materials.js` `applyBalloonLift`), holes heat and boil (`toys/holes`), the torch heats
   (on materials ticks only), blasts push, heat, light fuses and pop (`blast.js` → `materials.js` `blastHits`,
   `processMaterialEvents`).
2. Box2D steps. Its begin events, in their order, run `collisions.js` `hit`: acid or lava eats what it hits
   (`fluids.js` `corrode` → `acid.js` `acidBite`, or `acidMeltsIce`), two different drops mix (`mixFluids`: acid thins in
   water, eats ash), and `materialImpact` queues shatters and pops (only queues: they wait for the next materials tick
   or blast).
3. **The materials tick** (`stepMaterials`, every second step), in this order: a slot for every body; the fixed
   bodies close enough to pass heat (every 15 ticks); **the pair pass** over Box2D's contacts in its touching map's
   order (`touchPair`); the heat flows applied; **radiant heat and the plume** (every 3 ticks); the cell grids
   (`grid.js` `stepGrids`, in the order grids became active); **the fuel drops' step** (`fuels.js`: rubber softens and
   drips tar, drops spread fire through their own grid, radiant heat on drops every 3 ticks, oil spits, each drop
   burns, gunpowder bursts, tar sets every 15 ticks); **the burn loop** over the `burning` set in the order things lit
   (`burnFire`, smothering, crumbling, shrinking, burning out into embers, lumps and ash: `burning.js`); lava's crust
   settles (every 15 ticks) and pools; **the threshold loop** over every body in the world's order (lava cools, ash
   ages, molten glass and sand tick, remains are counted, things dry, cook, light, melt, pop and cool to the air);
   fuses burn down and go off; heat shock; sparks fly and land; the tick's remains are added; queued shatters and
   pops.
4. After the tick: drops lying on things soak and eat (`soakStep`, every 8 steps), dissolves, acid's shrinks and slag
   (`flushAcid`), etching, gas (`stepGas`, every second step).

What caps the products: remains 40 (embers, lumps, chunks), ash 90, tar drops 120, tar lumps 16, cinders 120, slag 160,
molten glass 200, beads 80, dew drops 120, sparks in flight 64, debris 700, blast pieces 80 a step, gas by kind (1,500
or 3,000), shrinks 6 a tick (fire) and 6 a step (acid), and per-event limits (40 water drops from melting ice, 6
sparks from crumbling char, up to 12 slag at once). Each is counted where its product is made, in its own way: a
list's length, a count taken in the threshold loop and used the next tick (remains, ash, molten glass, beads), or
live drops counted in the fuels' step (tar, cinders). What a refused product does differs too: dropped with its debt
paid (ash, tar drips), deferred (slag, tar lumps, embers from cells), or swapped for another (cinders for embers,
ash for every third cinder, a lump for melting rubber).

Chance: one stream, `physicsRandom` (`physics/random.js`), seeded by the labs and `Math.random` in play. Draws are
often behind a test (`a && physicsRandom() < p`), and some caps return before their draw, so the order of tests is
part of the stream.

### The pair rules today: five dispatchers

Where two things touch in a materials tick, `touchPair` decides in this order:

1. either is a drop of fuel (`meta.fuel`): `fuels.js` `touch`, which then picks by the other's kind: lava warms it,
   acid eats gunpowder, water soaks gunpowder, makes oil spit and douses tar and cinders, sand soaks oil, ash under
   cinders does nothing, sand and ash smother the rest (sand twice as well), tar sticks to what isn't a drop, a
   burning drop flames a body, a burning or hotter body warms the drop;
2. else `CONTACT_RULES` (`materials.js`), by the two kinds' names (a drop's kind, `solid`, `thing`): 10 rules (lava
   with lava, water, acid and solids; molten glass, water, sand and ash on solids; solids with solids and things);
3. else, when neither has a material: `glassFluids` (`glassworks.js`): molten glass meeting molten glass, lava, water,
   acid, sand or a thing, and sand in lava.

At impact and at rest, `mixFluids` (`fluids.js`) picks by name again: acid with ash, acid with water. Corrosion
(`corrode`) already picks by properties (`acidic`, `corrosion`, `heatsMaterials`).

So one contact runs at most one rule, picked by the two kinds: a table can give exactly the same choice. 27 of the
120 name checks counted at the start of this stage do nothing but pick a rule (`fuels.js` 14, `glassworks.js` 9,
`fluids.js` 2, `materials.js` 2: only lava, not molten glass, is spent by what it heats).

### Parts

Each part is finished, checked (the five checks, `rewindlab` the same scene by scene, `namechecks`, speed), committed
and pushed on its own.

**A. One table of pair rules.** `js/matter/pairs.js` holds every rule as data: `[kind, kind, rule, numbers]`, where a
side is a drop kind, `solid` (a body of a material), `thing` (a body of neither), `fuel` (any drop of fuel) or `drop`
(any drop), and a rule is a name with its numbers (lava's heat on fuel, sand's and ash's smothering weights, molten
glass's share of lava's heat, the field changes of today's data rules). `js/physics/pairs.js` compiles it at start-up
into one array by the two kinds' numbers, `(kinds + 2)²` cells, each the rule function with its arguments in the
order the rule names them. The most specific row wins (a kind over `fuel` over `drop`), and the fuel rows win over the
others as `touchPair` does today. The functions stay in their modules (`materials.js`, `fuels.js`, `glassworks.js`,
`fluids.js`) and are handed over by name at start-up (as `setFuelHooks` does now), so a lab copy without the
start-up calls behaves as today's copy does (no fuel rules). `touchPair` becomes: the two kinds' numbers, one look-up,
one call. `mixFluids` takes its two rules from a second column of the same table (`mix`).
- Checked at start-up and by `mattercheck`: every kind named exists, every rule named has a function, no two rows
  claim one cell at the same level, and the compiled table gives, for every ordered pair of the 13 contact kinds,
  the same rule as today's dispatch (written out in `mattercheck` as it is at `5d6cc72`).
- Not moved: corrosion (already by properties), the fuel drops' drop-on-drop rules (they run through `fuels.js`'s own
  grid, not contacts), sparks landing and blasts (sources, below).

**B. Products and their budgets in one place.** `js/matter/products.js`: what each reaction leaves (an ember is
charcoal, a melted rubber lump is `tar`, a tar drip and a cinder are those drops, a lava pebble is stone, slag,
steam) and the budget of each, the caps above with today's values. The modules read their cap and their product's
kind from it, so `MATERIALS.charcoal`, `FUELS.tar`, `FUELS.cinder` and `leaves === 'charcoal'` (27 product name
checks) become reads of the product. **The counting stays where it is:** gathering it (one count of remains, taken at
one moment) would change when a product is refused, and so the world: a named change (below), not made.
`mattercheck` checks the budgets (whole numbers above 0, each read by a module) and that every product names a kind.

**C. Hooks: a kind's own tick.** The threshold loop picks lava's cooling, ash's ageing and the glass tick by name.
A kind gets `ownTick` (a hook name: `lava`, `ash`, `glass`), and the loop calls the hook a kind names. A hook is code
that is one kind's alone (lava pooling and crusting, ash riding the plume, sand turning to glass); the table only
says who has one. Gunpowder's eruption, tar setting, oil's spitting and the rest inside `fuels.js` stay as they are:
each is one kind's behaviour written for it, and a property would only rename the kind (stage 1's finding). TNT and
balloons already go by properties (`fuse`, `pops`).

**Not built, and why:**
- **Behaviours as separate functions with registry numbers.** They are functions already (`conduct`, `touchLava`,
  `touchWater`, `burnFire`, `meltIce`, `burnCells`...), and since stage 1 their kinds' numbers come from the registry.
  What ties them to `materials.js` is the tick's scratch arrays by slot (cover, roof, feed, depth, the heat flows), which
  every one of them reads and writes; moving them out would export that scratch and widen the module's surface for
  nothing a player or the next kind gains. What a new kind needs is a row in the pair table (A) and properties.
- **Bodies' fire and drops' fire as one behaviour.** They differ in ways a merge can't keep: a smouldering fire's
  strength (0.12 against 0.3), how fast air comes and goes (0.1 against 0.15), how fast cooking is forgotten (0.1
  against 0.5), how radiant heat adds up (a capped sum against the largest, eased each tick), what heat is left when
  put out, drying, blast heat (drops take twice), and dying down (bodies only). One model is a named change
  (stage 6, "one heat for drops").
- **One grid of sources across a gap.** Radiant heat and the plume already use one grid (`heat.js`: fires in 40 px
  cells, hot things and lava as sources, the targets filed in 40 px cells). Gas is a field on its own 12 px grid, not
  sources; blasts sort what they hit by distance; sparks hash their paths in 32 px cells; holes look at every body.
  Putting them on one grid changes the order each sums in, so the last bits change: a named change, with no speed in
  it (radiant heat is 0.04 ms of `pile-lava`'s 2 ms step, stage 0).

**D. `reactionsRunning()` made from the active lists: designed, a named fix, not made.** Today it is `burning`, fuses
or `melting` not empty. It misses burning drops, cooling lava, molten glass, acid eating, gas and a queued shatter or
pop, and `melting` keeps ice that melted away by its cells, broke or was erased, so it can stay true for good. Made
from: `burning`, `fuses`, `melting` (pruned of bodies gone or cold), the fuels' lit drops, lava drops still cooling
(not pooled), molten glass drops, acid with bites pending (`acid.js`), `state.pendingShatter`, `state.pendingPop`,
`state.pendingDissolve`. Only the level AI reads it (`dev/levelai/harness.js`), so it changes no play, but it changes
when the level AI says a run has settled, and with it its results: it waits for the user's yes.

### Named changes found by the audit, not made

- **R1. `reactionsRunning()` from the active lists** (D above).
- **R2. A flame on a drop of fuel leaves the heat flows out of step.** `flameOn` (`materials.js`) records a flow
  without its place, so every later flow in that tick takes the place of the flow before it, and one past the end puts
  its heat into a grid's first cell. Fixing it moves heat in every scene where burning fuel touches a body.
- **R3. Products counted once, in one place, at one moment** (B above): the remains' room is lowered by ash and
  cinders made in the same tick (`burning.js` `fresh`), two makers of tar lumps count against both caps, glass shards
  aren't counted against beads.
- **R4. One fire for bodies and drops** (above).
- **R5. Sources across a gap on one grid** (above).
- **N1** (below, traced): the simulation shares its random numbers with sound and with drawing in play.

### Finding N1, traced

A Benchmarks scene (`drawlab.build`) seeds `Math.random` but not the physics' own stream, so `physicsRandom` draws
from `Math.random`, as in play. The game's noise sounds (`audio.js` `playHiss`, `playBurst`, `playRumble`) are Tone.js
noise synths, and Tone starts every noise at a random place in its buffer with `Math.random()` (`Tone.Noise._start`).
Each sound plays only if enough wall-clock time has passed since the last (`audio.js` lines 149, 167, 197). So with
sound on, how fast the steps run decides how many numbers sound takes from the stream, and the world parts.
- `inferno`, 1,500 steps, sound on: two builds give 731 and 736 bodies, with 9 and 12 noises; with sound off, the same
  world twice; with the physics' stream seeded and sound on, the same world twice though the noises differ (12, 14).
- Not the drawing: frames drawn between the steps at different gaps, and 600 or 900 steps with sound off, give the same
  world every time. The simulation's own clock reads (`gas.js` timing, `blast.js`'s boom gap, streaks and scorches) are
  for statistics, sound and drawing only.
- In play the same holes are there by design: `physicsRandom` is `Math.random`, which sound (through Tone) and the
  drawing-only draws inside physics code (a drying hiss, fuse sparks, burst sparks, debris) also take from. Play isn't
  meant to repeat, but a level solution or a shared scene can play differently with sound on.
- **The fix, a named change:** give the simulation its own stream in play too (seeded at a scene's start), so nothing
  else can take from it. It changes the random numbers every scene gets. Not made. The labs' own fix is in the lab:
  `drawlab.build` now seeds the physics' stream as the fire lab does (no game file changes).

## Stage 4 results (2026-12-18)

All three parts were built, each pushed on its own with the checks run in a freshly loaded page with no failed
modules. Nothing that happens changed: the five checks `[]` after each, and `rewindlab` the same as before stage 4
(`dev/lab/rewind-stage4-before.json`) in every scene after each, with 0 differences.

| Part | Commit | Name checks (`namechecks.py`) | What it is now |
|---|---|---|---|
| (before) | `5d6cc72` | 120 in 22 files | |
| A. One table of pair rules | `6b952cf` | 93 in 21 | `js/matter/pairs.js` `TOUCH_RULES` (29 rows) and `MIX_RULES` (2), compiled by `js/physics/pairs.js` into one table by the two kinds' numbers (13 contact kinds: the 11 drops, `solid`, `thing`); a contact is `cellOf(table, ka, kb)`. The five dispatchers are gone (`CONTACT_RULES`, `fuels.js` `touch`/`touchWater`, `glassworks.js` `glassFluids`/`moltenMeets`, the mix's ifs) |
| B. Products and budgets | `d8c771b` | 66 in 21 | `js/matter/products.js`: the kind each reaction leaves (7) and how many of each the world holds (11 budgets); each product still counted where it was |
| C. A kind's own tick | (this commit) | 63 in 21 | `ownTick` on lava, ash, molten glass and sand names a function in `materials.js` `OWN_TICKS`; the threshold loop calls it |

**Checked at start-up:** two rows as specific for one pair (`pairFaults`, `initMaterials`), a row whose function no
module gives (`checkPairFunctions`, `initFuels`), a product that is no kind or a budget that is no whole number above
0 (`registryFaults`, `initMatter`), an `ownTick` naming no function (`initMaterials`). `mattercheck` adds: every one
of the 169 ordered pairs of contact kinds and every mix gives the rule the dispatch at `5d6cc72` gave (that dispatch
is written out in it), 13 contact kinds, and every product and budget what it was. It was shown to catch a changed
row, budget and product.

**Speed**, ms a step, mean of 20 s, the copy before the part and after it stepped in turns in one tab, two rounds
(the second in the other order), bodies the same in both copies in every run (`dev/lab/speed4.js`):

| Scene | A: before / after | B: A / B | C: B / C |
|---|---|---|---|
| pile-lava | 2.100 / 2.072, 2.121 / 2.101 | 1.985 / 1.984, 2.100 / 2.063 | 2.043 / 2.011, 2.114 / 2.110 |
| bigwood | 0.434 / 0.434, 0.416 / 0.414 | 0.389 / 0.396, 0.379 / 0.384 | 0.417 / 0.416, 0.383 / 0.369 |
| tuz | 3.119 / 3.072, 3.105 / 3.164 | 2.909 / 2.881, 2.917 / 2.938 | 2.896 / 2.843, 2.914 / 2.930 |
| inferno | 1.823 / 1.852, 1.834 / 1.844 | 1.659 / 1.660, 1.638 / 1.640 | 1.753 / 1.751, 1.698 / 1.672 |
| avalanche | 0.796 / 0.778, 0.816 / 0.806 | 0.760 / 0.727, 0.760 / 0.767 | 0.787 / 0.778, 0.763 / 0.759 |
| flood | 2.479 / 2.417, 2.516 / 2.481 | 2.353 / 2.347, 2.444 / 2.440 | 2.407 / 2.422, 2.309 / 2.287 |
| ropes | 0.721 / 0.737, 0.727 / 0.736 | 0.672 / 0.670, 0.658 / 0.663 | 0.733 / 0.722, 0.713 / 0.687 |

Every pair within the noise (the largest gap 4%, the newer copy faster as often as slower): the same speed.

**By hand** (in the sandbox, stepping with `physicsStep`, since frames don't run in the Browser pane): the lava,
water, acid and gunpowder brushes poured with the pointer on a wood plank drawn with the pointer; lava met water and
left obsidian, acid ate, gunpowder and the wood burnt and left ash and cinders. The blowtorch through `state.torchAt`
lit the wood and set off a TNT stroke drawn with the pointer. A save, a Rewind and a load mid-fire gave no errors (a
save leaves fire out: it is runtime state, stage 2). Retry in two levels on fire (`bucket-brigade`, `bridge-out`)
put the fire out with the level's bodies all back. Ten fire lab scenes (tar, coal, ice and lava, acid, glass and
lava, molten glass in water, gunpowder, TNT, oil and water, sand in lava) were saved, rewound and loaded mid-reaction
with no errors. **Not done by hand:** the laser and the glass tools with the pointer (synthetic pointer events don't
reach the tools, and a drag can't be held while steps run). The fire lab's scenes and the levels cover what they do.

**Found while building:**
- **N1 traced** (above): the simulation shares `Math.random` with sound in play. The labs' fix is made
  (`drawlab.build` seeds the physics' stream); the game's fix is named change N1, not made.
- `drawlab`'s Benchmarks now build the same world twice (N1's lab fix), so `pair(scene)` could replace
  `stillPair(scene)` there; not tried.
- Not stage 4's: `js/toys/holes/feeds.js` `drawFlash` threw `IndexSizeError` (a negative radius, -9.4) while the
  labs ran in one page with frames drawn. Left alone.

**Named changes, none made** (each changes what happens, so the user's to approve): R1 `reactionsRunning()` from the
active lists, R2 a flame on a drop of fuel leaving the heat flows out of step, R3 products counted once at one moment,
R4 one fire for bodies and drops, R5 sources across a gap on one grid, N1 a seeded stream of the simulation's own in
play. Each is described under "Named changes found by the audit, not made" above.

**Left, and why:** the behaviours as separate functions, one fire and one grid of sources (see "Not built, and
why"); lava's radiant heat (`materials.js`, as a source of heat) keeps its name checks: it is one kind's behaviour
inside the heat pass, not a tick of its own, and a property would only rename the kind. The 63 name checks left are
in `fuels.js` (15: each fuel's own behaviour, stage 1's finding), `materials.js` (13) and the rest of the game outside
the reactions.

## Stage 5: speed in script (design)

Written 2026-12-18, from the code at `5d6cc72` (stages 0b to 3 in), before the code. The reactions stage (4) runs
beside this one and is taking `materials.js`, `burning.js`, `fuels.js`, `fluids.js`, `acid.js`, `glassworks.js`,
`etch-effects.js`, `grid.js` and `js/matter/` apart, so the stage comes in two halves: what lives elsewhere now,
what lives in those files once stage 4 is on `main`.

### The profile

This PC, the app's Browser pane hidden. `js/dev/steplab.js` (new, below) builds a scene as the labs do (the four
Benchmarks scenes stepped 10 s, the fire lab's at 20 s), then steps it 300 steps three times. `passes()` times each
pass of `physicsStep` directly: a copy of its calls in its order (`sameAsLoop()` checks the copy against `loop.js`),
with Box2D's parts from `stepTimes` in `box2d/step.js`. ms a step, the lowest and highest of the three rounds:

| Scene (bodies) | A step | Box2D's step | Writing back | Passing in | Contact events | `stepMaterials` | Rewind snapshot | Gas | Other passes |
|---|---|---|---|---|---|---|---|---|---|
| Shapes, `avalanche` (539) | 0.85–0.87 | 0.53–0.55 | 0.09–0.10 | 0.03 | 0.003–0.005 | 0.06 | 0.025 | 0 | toys 0.02–0.03 |
| Liquids, `flood` (1,574) | 2.2–2.5 | 1.41–1.68 | 0.24 | 0.07–0.08 | 0.006–0.022 | 0.20 | 0.074 | 0 | toys 0.06–0.07 |
| Ropes, `ropes` (1,150) | 0.69–0.71 | 0.22–0.23 | 0.11 | 0.05 | 0.002–0.006 | 0.06 | 0.056 | 0 | joints 0.02, toys 0.04–0.05 |
| Fire, `inferno` (754) | 1.9–2.8 | 0.71–0.88 | 0.17–0.20 | 0.06–0.08 | 0.035–0.07 | 0.48–1.03 | 0.09–0.11 | 0.09 | soaking 0.07, crumbs 0.04–0.07 |
| `pile-lava` at 20 s (850) | 3.4–3.6 | 0.97–1.05 | 0.18–0.20 | 0.09–0.10 | 0.05 | 1.49–1.64 | 0.19–0.20 | 0.13–0.17 | toys 0.08, crumbs 0.06–0.07 |
| `bigwood` at 20 s (394) | 0.85–0.96 | 0.26–0.34 | 0.06–0.07 | 0.02 | 0.07–0.09 | 0.15–0.20 | 0.035–0.044 | 0.04–0.05 | soaking 0.03 |

"Toys" is the balloons' lift, magnets, fans and dispensers: each a walk over every body, each step, which finds
nothing to do in these scenes.

**Inside `stepMaterials`** (`split()`: the browser's profiler, which samples only every 16 ms here, so 2,400 steps a
scene and shares rather than exact figures; ms a step):

- `pile-lava`: the pair pass (`eachContact(touchPair)` and what it calls) 0.41, of which reading the contacts'
  manifolds (`readManifold`, through `contact.depth` and `contact.point`) 0.16; the fuels' own step 0.19; fires
  burning 0.13; radiant heat 0.07; heat flows 0.05; the rest under 0.02 each.
- `inferno`: the pair pass 0.19 (manifolds 0.07), the fuels 0.09, sparks 0.05, radiant heat 0.03.
- `bigwood`: the pair pass 0.09 (manifolds 0.06); outside it, reading the contact events 0.09 and the impacts 0.08
  (lava drops landing).

**The Rewind snapshot** (`snapshots()`: one snapshot, the history full, the median of 9 rounds of 60; ms a snapshot,
taken every second step):

| Scene | A snapshot | The material group (`materials.js`) | The moving numbers (`rewind.js`) | Dispensers | Gas |
|---|---|---|---|---|---|
| `avalanche` | 0.035 | 0.025 | 0.005 | 0.005 | 0 |
| `flood` | 0.107 | 0.082 | 0.010 | 0.015 | 0 |
| `ropes` | 0.127 | 0.120 | about 0 | 0.012 | 0 |
| `inferno` | 0.107 | 0.088 | 0.006 | 0.008 | 0.005 |
| `pile-lava` | 0.27 | 0.223 | 0.032 | 0.010 | 0.005 |
| `bigwood` | 0.038 | 0.028 | 0.004 | 0.003 | 0.003 |

What the 300 snapshots hold: in `pile-lava` 55 MB of material rows (26 float64 numbers for each of about 886 bodies
with a material, every snapshot), 6.6 MB of moving numbers and 4.3 MB of body lists; only 44% of the material rows
hold anything but empty values. In Liquids 11 MB of moving numbers and 0.75 MB of material; in Fire 4.5 and 8.9 MB.

### What the shipped WebAssembly file can do for contacts

There is no bulk read of contacts in it. Its own fast paths (`csrc/hotpaths.cpp` upstream, read here from the names
the file registers) are `BodyStateBuffer`, `b2Body_GetStateInto`, `b2World_GetBodyMoveEventsInto`,
`b2PogoJoint_GetStateInto` and a debug-draw buffer; for contacts it has only the ordinary bindings:
`b2World_GetContactEvents`, `b2Contact_GetData` (one contact), `b2Shape_GetContactData` and `b2Body_GetContactData`.

But the time is not in those calls. It is in what the bindings do around them: every manifold point is a copy made
and freed (`GetPoint`), every field and vector a call of its own, every begin event a copy. The structs they copy lie
in the WebAssembly heap, at an address the handle holds, so after the one call that hands a contact's data (or the
step's events) over, everything can be read from the heap in place. A prototype on all 2,117 contacts of `pile-lava`
read every manifold both ways: the same numbers to the bit, 1.8 to 1.9 µs a contact through the bindings' fields, 0.4
to 0.6 µs from the heap, and the one `b2Contact_GetData` call alone 0.4 to 0.5 µs. So:

- **No rebuilt file.** Reading in place gets nearly all of what one read of every contact would: what is left is the
  one call a manifold, about 0.04 ms a step in `pile-lava` on this PC. Not worth a rebuild; listed below as what a
  rebuild would still give.
- The layouts are the shipped file's own (`b2ContactData`, `b2Manifold`, `b2ManifoldPoint`, `b2ContactEvents` and its
  events), fixed as long as the file is: a new file has to be checked again, and a check that compares every read
  with the bindings' own fields is part of the work.

### Against the plan's list

| The plan's item | What the profile says | Decision |
|---|---|---|
| The one-read contact pass | Manifolds 0.16 ms a step in `pile-lava`, 0.07 in Fire, 0.06 in `bigwood`; events 0.05, 0.035–0.07 and 0.07–0.09. On the phone contacts were 0.1 to 0.75 ms a step | **Built first, half one**, without a rebuild: manifolds and events read in place. Expected: about 0.1 ms off `pile-lava`'s step here, 3 to 4 times less contact reading everywhere |
| Lighter snapshots | A snapshot is 0.035 to 0.27 ms, 2 to 8% of a step every second step; 80 to 95% of it is the material group in `materials.js`, made from `js/matter/state.js`. `rewind.js`'s own copy is 0.005 to 0.03 | **Half two** (stage 4's files). Rows only for bodies whose material state isn't empty (with a proof that what a restore writes is the same), the body list shared between snapshots while the world is unchanged (as `rewind.js` already does), the arrays of the snapshot that drops off the far end reused. Never float32 for material state: that would change what a restore gives back |
| Active lists | `stepMaterials` costs 0.06 ms a step in Shapes, which holds no material at all, and 0.2 in Liquids (water only); the toys' walks 0.02 to 0.08 | **Half two**: a tick that only visits what is hot, burning, wet, melting or touching something that is. Must give every rule the bodies in today's order |
| Reads by index | Stage 0's prototype: 0.14 to 0.21 ms of `pile-lava`'s pair pass. The pair pass is 0.41 ms a step here (with the manifolds, which half one takes) | **Half two**, in the pair rule that two solids touching run (`cover`, `touchFire`, `conduct`) and where the registry already has typed arrays (`numbersOf`, flags). Not a reason to move state into arrays |
| `weakestCut` kept | Not in the top of any of the six scenes above; the doc's "a third of `bigwood`'s step" was at 30 s with a loaded beam | **Half two**: measured first in the scene and second where it runs, then kept between ticks only if it is that big |

**Found in the profile, cheap, and not changing what happens:**

- **The toys' walks** (balloons' lift in `materials.js`; magnets, fans and dispensers in `js/toys/`): 0.02 to 0.08
  ms a step in the heavy scenes. A list of the bodies that are toys, kept as the world changes, would make them
  nearly free, but a body can become a magnet or a fan without the world changing (the Select tool, a level loading),
  so the list needs care for 1 to 3% of a step. **Not built; listed.** On the phone, at 5 to 10 times the PC's cost,
  it is 0.15 to 0.5 ms of Liquids' 22 ms step.
- **Passing in** (`passOnChanges`, 0.03 to 0.10 ms): five comparisons and a function call a body. Not worth it.
- **The dispensers' snapshot** walks every body looking for one (0.003 to 0.015 ms a snapshot). Too small alone;
  with the toys' list above if that is built.

### What is checked

After each part, in a freshly loaded, started page with no failed modules: `holelab` `check()` and `checkLevels()`,
`firelab` `check()`, `checkSolutions()`, `mattercheck` `check()` (all `[]`), and `rewindlab` `check()` the same as
stage 2's last report field by field (`dev/lab/rewind-stage2-renames.json`). For the contacts also
`steplab.contactReads(scene)`: after every step, the game's list of touching things (each contact's id, bodies and
parts, in order) against a shadow list kept the old way from the events read field by field, and every manifold
against one read through `GetPoint`, bit for bit. Speed: old and new code in turns in one tab (`steplab.turns()`,
two copies under `dev/lab/`), several rounds, with the spread.

## Stage 5 results (2026-12-18)

### Half one: what doesn't touch the reaction code

**The contacts read in place: built** (`js/physics/box2d/contacts.js`). No rebuilt file.
- `readManifold` makes the one `b2Contact_GetData` call it made before and reads the normal, the point count and
  each point's anchor and separation from the heap at the copy's address, instead of `manifold.normal`,
  `GetPoint(i)` (a copy each) and each field through the bindings. `readContactEvents` makes its one
  `b2World_GetContactEvents` call and reads the begin and end events from Box2D's own arrays, instead of a copied
  begin event each with its ids taken field by field. A contact's id is built as the same plain object the
  bindings gave. Sensor events are left as they were (a few at most a step).
- The layouts are written down in `contacts.js` and checked against the bindings' own fields by
  `steplab.contactReads()`.

**The same contacts, in the same order, with the same numbers:**
- `steplab.contactReads(scene)` (300 steps, then 600 checked step by step) in `pile-lava`, `bigwood`, Fire, Liquids,
  Shapes, Ropes, `campfire`, `tower`, `acid-gate` and `glass-lava`: 7.2 million contact reads and 25,000 events, no
  difference. (Its first version read the old way after the whole step instead of when the game reads, and found
  the same "difference" in the old code: the passes after Box2D's step add end events when they take a body out. It
  now reads when the game does.)
- The five checks `[]` and `rewindlab` equal to stage 2's report, field by field and scene by scene (237 scenes, 21
  clean, 57 with the same continuation).
- By hand in the page: Rewind held back 30 snapshots in Fire then resumed, a slow replay then resumed (the
  contact list against the old read after each: 1,512 and 1,286 contacts, none off); 200 bodies taken out of
  `pile-lava` mid-scene (none left in the list); Go, Retry and Go again in three levels; a glass block dropped on
  stone (it broke in six where it hit, the impact's point on the stone's top). No errors.

**What it saved, on this PC** (the old code at `5d6cc72` and the new, each under `dev/lab/`, built the same scene and
stepped in turns, 60 steps at a time, 8 rounds; the lowest and highest round):

| Scene | Reading every contact's manifold once, old | New | The step's event read, old | New |
|---|---|---|---|---|
| `pile-lava` (about 2,100 contacts) | 3.4–4.8 ms | 1.1–1.5 | 0.008–0.025 ms a step | 0.003–0.013 |
| `bigwood` | 0.9–1.1 | 0.3–0.5 | 0.007–0.018 | 0–0.010 |
| Fire (`inferno`) | 2.6–3.2 | 0.8–1.4 | 0.007–0.025 | 0.003–0.010 |
| Liquids (`flood`) | 7.1–8.3 | 2.5–2.8 | 0.005–0.038 | 0.002–0.010 |

The game reads a manifold only where a rule asks for the depth or the point: in `pile-lava` that was 0.16 ms a step,
so about 0.11 ms comes off its 3.4 to 3.6 ms step, plus a few hundredths in the events; Fire and `bigwood` about 0.05.
The whole step moves less than its own noise between rounds (`pile-lava` 2.26–2.56 ms against 2.29–2.66 in the
copies, which run as a game not started, so without fuels and impact rules). On the phone, where contacts were 0.1
to 0.75 ms a step, the same three to four times less is 0.1 to 0.5 ms a step.

**Lighter Rewind snapshots in `rewind.js`: nothing worth doing there.** Its own copy (the moving numbers) is 0.005 to
0.03 ms a snapshot and already reuses the arrays of the snapshot that drops off. The cost and the memory are the
material group's, in `materials.js` (half two).

**New dev tool: `js/dev/steplab.js`** (the game doesn't load it): `passes()`, `split()`, `snapshots()`,
`contactReads()`, `turns()`, as used above. `firelab.step(n, stepper)` takes the stepper the tool times with.

### Not built, and why

- **A rebuilt Box2D file to read every contact in one call:** the one call a manifold left is about 0.5 µs, 0.04 ms a
  step in `pile-lava` on this PC. Not worth a toolchain and a second build to keep the same to the bit.
- **The toys' walks** (balloons, magnets, fans, dispensers: 0.02 to 0.08 ms a step in heavy scenes), **passing in**
  (0.03 to 0.10) and **the dispensers' snapshot** (0.003 to 0.015 a snapshot): see the design; small, and the toys'
  list needs care. Listed for later.

### Half two: on stage 4's layout

**The material snapshot keeps only the rows that hold something: built** (`materials.js` `materialSnapshot` and
`restoreMaterialSnapshot`, `js/matter/state.js` `keepSome`).
- Each snapshot still lists every body with a material, as before, and now gives each a row number (`rowOf`) or -1.
  A body is left without a row when its row would put back exactly what `blank()` writes: every field at its empty
  value (all 24 of the group are numbers kept as `value || 0`), not burning and not shrunk. Putting such a body back
  blanks it, with burning off and its size back to 1, as putting back its row of zeros did.
- The test is built into the compiled row writer (`keepSome`, from each field's codec: a number is blank when it is
  its empty value, a flag when 0, a value kept as is only when it is the same to the bit), the rows are written where
  they are kept in a scratch array reused from snapshot to snapshot, and the kept part is copied once. `keepAll`, the
  dense writer it replaces, is gone.
- Same to the bit: the five checks `[]` and `rewindlab` equal to the reference taken on stage 4's tree before any
  change (`f59ca3c`: 237 scenes, 21 clean, 57 with the same continuation), field by field and scene by scene. By hand:
  `campfire`, `pile-lava`, `tower`, `paper-fuse` stepped 600 steps, then 60 more, then put back to the snapshot
  taken at 600: every material field as it was at 600, in the old code and the new alike (in `campfire` and `tower`
  the same four heats differ from 600's in their last bits in both, as `rewindlab` lists for those scenes); then a
  held Rewind, a slow replay and resume, 200 steps on, the burning list and the bodies' own flags in agreement, no
  errors.
- `steplab.snapshots()` now also gives what the history holds (`mb`: the moving numbers and the material rows).

What it saved, on this PC (old `f59ca3c` and new under `dev/lab/`, in turns, 4 rounds of 60 snapshots each, `flood`
and `avalanche` 3 rounds of the second try, which wrote the same rows; the lowest and highest round; ms a snapshot,
the whole snapshot and its material part; MB the material rows of a full history, 300 snapshots):

| Scene | Snapshot, old | New | Material part, old | New | History's material rows, old | New |
|---|---|---|---|---|---|---|
| `pile-lava` at 20 s (850 bodies) | 0.21–0.23 | 0.21–0.25 | 0.18–0.19 | 0.20–0.21 | 55.4 MB | 23.5 MB |
| Fire (`inferno`) | 0.08–0.10 | 0.08–0.14 (one round; the rest to 0.09) | 0.07–0.11 | 0.07–0.09 | 8.9 MB | 7.5 MB |
| Liquids (`flood`) | 0.07–0.08 | 0.07–0.08 | 0.05–0.06 | 0.05–0.06 | 0.75 MB | 0.48 MB |
| Ropes (`ropes`) | 0.11–0.12 | 0.10–0.11 | 0.10–0.15 | 0.08–0.09 | 24.8 MB | 0.48 MB |
| Shapes (`avalanche`) | 0.02–0.03 | 0.02 | 0.02 | 0.02 | 0 | 0 |

So the history's material rows are a little over half less where things burn and nearly gone where nothing does,
and a snapshot costs the same, but for `pile-lava`, where most rows are kept and the test is paid on each: about 0.01
to 0.02 ms more a snapshot there, half a percent of its step. Two first tries were slower (writing every row, then
moving the kept ones down: 0.28 to 0.31 ms in `pile-lava`; the test as a second pass over each row: 0.02 ms more)
and were dropped. Kept for the memory: 30 MB less to hold and to collect in the heaviest scene, which the timing of
one snapshot doesn't show.

Not measured: the same on the phone (it was asleep, and stayed so; it runs without V8's optimisers, where a plain
loop costs more, so it may differ).

**Active lists: measured, not built.** `stepMaterials` timed pass by pass (a copy under `dev/lab/` with a lap after
each pass, 300 steps, 3 rounds, ms a step) shows the per-body walks are not where a cold scene's time goes:

| Scene | Begin (scratch, slots) | The pairs (with fixed links) | Radiant heat | The body loop | Everything else |
|---|---|---|---|---|---|
| Shapes (`avalanche`, nothing of a material) | 0.003–0.004 | 0.016–0.018 | under 0.001 | under 0.003 | under 0.003 |
| Liquids (`flood`) | 0.006–0.008 | 0.107–0.113 | 0.002–0.004 | 0.019–0.021 | about 0.01 |
| Ropes | 0.005–0.010 | 0.001–0.002 | 0.002–0.006 | 0.014–0.020 | about 0.01 |
| `pile-lava` | 0.005–0.008 | 0.27–0.33 | 0.06–0.20 | 0.06–0.10 | burning 0.04–0.09, flows 0.02–0.06, sparks 0.02 |

The cost in Shapes and Liquids is the walk over the contacts: 1,276 contacts in `avalanche`, all thing on thing, and
4,018 in `flood`, 3,762 of them water on water. Visiting one costs about 25 ns (the map of contacts and the check that
both bodies are still the ones Box2D knows), and finding the two kinds about 22 ns more; there is no rule for most of
them. Visiting fewer would mean knowing the kinds without reading the bodies, kinds kept on the contact, which change
when a body does (lava hardening, the Select tool): new state to keep right, for 0.02 to 0.1 ms a step on this PC. The
body loops a list of active bodies would shorten are 0.02 ms a step or less in the cold scenes. Listed, not built.

**Reads by index in the pair rule: measured, not built.** Stage 0's prototype (`js/dev/pairproto.js`) run again on
stage 4's code, `pile-lava` 20 s: the two versions agree to the bit on every pair (fingerprint `944:9e17a7beca6a8380`
at the end, as before); today's rule 0.355 ms a tick (180 ns a pair), the same on arrays by slot 0.054, filling
those arrays from the bodies every tick 0.109. With state left where it lives the arrays have to be filled each
tick, so the saving is 0.096 ms a step in `pile-lava`, under 3% of its step, and nothing in the other scenes (in
`bigwood` 2 pairs a tick are two solids; in `flood` 12). The filling is a walk over every body, a cost in the scenes
with many bodies and few solid pairs, and a plain loop of the kind that costs most on the phone. Not built. The
prototype is on the live site, so `await (await import('/js/dev/pairproto.js')).measure('pile-lava', 20)` on the
phone would settle it there.

**`weakestCut` kept: measured, not built.** Calls counted and timed in the copy, 2,400 steps from the start of each
fire lab scene with cells: `stack` 2,072 calls, 0.014 ms a step; `tower` 670, 0.002; `cell-snap` 395, 0.003;
`campfire` 320, 0.001; `shelf` 6; `bigwood`, `bigcoal`, `cell-shelf` and `plank-front` none. The profiler doesn't find
it in `bigwood` at 30 s either. About 7 µs a call and a call a step at most: the "third of `bigwood`'s step" stage 0
saw is gone. Nothing to keep between ticks.

**Not measured on the phone in half two:** the lighter snapshot (it was asleep), and the prototype above.

**Changes to what happens:** none made, and none found that stage 5 would need. Everything built is the same to the
bit.

### On the phone (measured 2026-12-18, after the push)

The live site at `e51a515` on the Honor Magic V2 over USB, thermal status 0 before and after, skin 34.9 °C, the speed
caps of the phone baseline (2.23 of 3.19 GHz, 1.79 of 2.80, 1.34 of 2.02), the screen at 90 Hz. Chrome there runs the
game without V8's optimisers (Android Advanced Protection, the user's setting), so a speed-up has to be measured on
the phone itself.

- **The contact read, old and new, in turns in one tab** (both written out in the page, every one of `pile-lava`'s
  2,125 contacts at 10 s, 7 rounds each): 17 to 21 µs a contact through the bindings' fields, 5 to 7 µs in place,
  the same numbers for every contact. Three times faster, as on the PC, and ten times the PC's cost either way: where
  the game read manifolds for about 0.16 ms of a PC step, that is about 1.6 ms of a phone step, now about 0.5.
- **A step of `pile-lava` at 10 s on the phone** (`steplab.passes`, 120 steps, two rounds, ms a step): 15.7 to 17.5.
  Box2D and its bridge 7.8 to 8.0 (its own step 5.0 to 5.1, writing back 2.2, passing in 0.5, the contact events
  0.08 to 0.10); `stepMaterials` 4.8 to 6.0; the Rewind snapshot 0.82 to 0.88; gas 0.4 to 0.5; the toys' walks
  0.38 to 0.40 (balloons 0.19 to 0.21, magnets and fans 0.11, dispensers 0.08); soaking 0.1.
- So on the phone the Rewind snapshot is 5% of the step, as on the PC, and the toys' walks 2.4% (on the PC 2%).
  Against 60 frames a second (16.7 ms) this scene's step alone is at the limit; against 120 (8.3 ms) far over it.

Not measured on the phone: the other scenes, a warm phone, and `snapshots()` part by part.

## Open questions

1. The aim on the phone: a steady 60 frames a second, or its screen's 120?
2. The one-read contact pass is still in stage 5. Should it move up next to the write-back fix (stage 0b), if both
   turn out to need the rebuilt Box2D file? Contacts are small on the phone (0.1 to 0.75 ms a step), so there is
   little speed in it; it would only save a second rebuild. **Answered by stage 5 (2026-12-18): no rebuild was
   needed.** The contacts are read from Box2D's own structs in the heap after the one call each already made
   ("Stage 5 results").
3. **Decided 2026-12-18: Rewind stays.** The user's words: "rewind can stay if its cheap to have". It is cheap by
   what has been measured: a snapshot every second step costs 0.013 ms a step in Shapes, 0.035 in Liquids, 0.048 in
   Ropes and 0.043 in Fire on the PC after stage 2 (with the code before it, in pages loaded the same way: 0.013,
   0.033 to 0.037, 0.041 to 0.043, 0.035 to 0.048), which is 1 to 5% of the step. Not measured on the phone: if it
   turns out not to be cheap there, the condition opens the question again (halfway: record less often, or not on
   Low graphics).

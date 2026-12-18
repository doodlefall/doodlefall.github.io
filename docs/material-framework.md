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
   - **One read of all bodies' states instead of a call a body: built 2026-12-18, not committed.** No rebuilt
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
   when something reads them, where the simulation doesn't.
3. **WebGL drawing** (first, as decided: the biggest measured gain). One context with the liquids moved in; bodies
   with their kept pictures; heat, char, wet and wear from the cell texture; flames, cracks and gas in shaders; the
   canvas fallback. Measured on the phone at the end.
4. **Reactions.** All pair rules in one table; behaviours taken out of `materials.js`, `burning.js`, `fuels.js`,
   `acid.js` and `glassworks.js`; one maker of products; one grid of sources; `reactionsRunning()` made from the
   active lists (a named fix for the level AI).
5. **Speed in script.** Active lists, reads by index, the one-read contact pass (with the rebuilt Box2D file),
   `weakestCut` kept, lighter snapshots (the write-back from Box2D moved to stage 0b). Measured
   against the targets, and on the phone, warm. What stage 0's prototype says to expect on this PC, in the
   heaviest lab scene (`pile-lava`, a 2.0 ms step): reads by index take 0.1 to 0.2 ms off the pair pass, and
   reading the contacts is another 0.23 ms that one read could cut. Together that is at most 15 to 20% of that
   step, and nothing in a scene without a pile of touching solids (`bigwood`). So the order inside this stage
   is: the one-read contact pass and `weakestCut` first, each measured on the phone, and reads by index
   wherever stage 2 has already put the state into arrays. It is not a reason to move state into arrays by
   itself.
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
     new thing built on the framework. It doesn't need the drawing or the speed stages.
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

## Open questions

1. The aim on the phone: a steady 60 frames a second, or its screen's 120?
2. The one-read contact pass is still in stage 5. Should it move up next to the write-back fix (stage 0b), if both
   turn out to need the rebuilt Box2D file? Contacts are small on the phone (0.1 to 0.75 ms a step), so there is
   little speed in it; it would only save a second rebuild.
3. Remove Rewind and its bar at the right edge (asked 2026-12-18, not decided)? As a speed measure it is small:
   a snapshot every second step costs 0.006 ms a step in Shapes, 0.06 in Liquids, 0.08 in Ropes and 0.10 in Fire
   on the PC (one run, the history full), which is 1 to 5% of the step; not measured on the phone. What it would
   save is code: the seven snapshot functions and the Rewind fixes of stage 2. Saves, Retry and the level
   solutions would still need the same state declared, and the simulation would still have to be the same on
   every device. Halfway: keep Rewind and record less often, or not at all on Low graphics.

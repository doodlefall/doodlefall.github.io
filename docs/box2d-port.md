# Porting Gravity Sketch from Matter.js to Box2D v3

Plan written and its decisions made 2026-12-12. Stage 0 is done; nothing of Box2D runs in the game yet.

## Why

`dev/engines.html` runs the same scenes in Matter 0.19, Rapier 0.21 and Box2D v3 (box2d3-wasm 7.0.1). Against
Matter, Box2D:

- steps a 1200-body pile in 0.7 ms instead of 4.2 ms;
- stops 30 of 30 fast balls at a 10 cm wall, where Matter lets 29 through, from 20 m/s up;
- keeps a 210-box pyramid still (3 cm of drift against 23 cm);
- holds heavy loads up, where Matter collapses: it holds a slab 100× a box's mass, though the slab sinks 21 cm
  at default settings;
- keeps a crate on a rope bridge, where Matter flings the bridge past its posts and drops the crate through;
- has firmer joints and a real wheel joint.

Rapier came close, but needed tuning to get there and has no wheel joint.

## What the game depends on

Matter is the game's data model, not just its solver. The body objects are the game's things:

- **Spread:** 50 files import from `js/core/engine.js`.
- **Reads:** the code reads `.position` 438 times, `.bounds` 110 times and `.parts` 66 times, and keeps its own
  data in `customMeta` (467 uses).
- **Writes:** direct writes to physics fields are rare: about 80, in 18 files.

The work falls into four groups:

- **Goes away:** `js/core/matter-patches.js` (1006 lines) only makes Matter faster, to the bit, so the port
  deletes it. So do the unused `MouseConstraint` in `engine.js` and the solver-pass switching in `loop.js`.
- **Maps directly:**
  - collision groups and category/mask: `b2Filter.groupIndex/categoryBits/maskBits`
  - restitution, which both engines combine with max
  - sensors, static bodies, setting position, velocity and angle
  - bodies made of several parts: one body with several shapes
  - pins, rods and springs: revolute and distance joints
  - Rewind's snapshots of position, angle and speeds
- **Needs a stand-in.** These are Matter internals the game reads or writes:
  - `engine.pairs.list`, read in fluids, fracture, materials and the car's "in the air" test
  - `collision.supports` and `depth`
  - `positionPrev`, read in level pickups, black hole swallowing and orbits
  - `body.force` and `torque` writes, in wells, gun, jets, whirl and balloons
  - the per-body `timeScale`, in time holes, fuses and burning
  - `frictionStatic`, `slop` and `sleepThreshold` per body
  - Matter's insertion order, which `gun.js` `ate()` relies on
  - `Common._nextId`
  - the world's `afterAdd`/`afterRemove` events, which Rewind listens to
- **Needs a rewrite:**
  - Jelly: it moves beads with `setPosition` every step and uses soft springs between beads.
  - Car axles: a zero-length soft spring, with a motor that sets the wheel's spin every step. Box2D's wheel
    joint does this properly.
  - Orbits: it bends paths with `setPosition`, and its throw preview copies Matter's integrator step by step.
  - Polygons with more than 8 corners: chamfered rectangles, stars, fracture pieces, bitten pieces. Box2D
    shapes have at most 8, so these need splitting.
  - Pointer dragging: it teleports the body every move.

## Approach

1. **Seams first, on Matter.** Move every use of a Matter internal behind a small game function, while Matter
   still runs. `js/dev/simcheck.js` and `holelab.check()` prove each change leaves every body moving exactly
   as before. This shrinks what has to change when the engine does, and can ship at any point.
2. **A compatibility layer for Box2D.** Write `js/physics/box2d/`. Its body objects keep the shape the game
   reads: `position`, `angle`, `velocity` in px/step, `parts[].vertices`, `bounds`, `area`, `circleRadius`,
   `customMeta`. A Matter-named namespace (`Bodies`, `Body`, `Composite`, `Constraint`, `Events`, `Query`,
   `Vertices`, `Bounds`, `Sleeping`) covers only the subset the game uses. Most of the 29,000 lines keep
   working unchanged.
3. **Both engines behind a switch.** `?engine=box2d` picks Box2D and Matter stays the default. Levels and
   scenes can then be compared side by side until Box2D is ready.
4. **Native once it's the default.** Move the hot paths to Box2D's own API, then delete Matter and the
   switch.

### Units

- Box2D's `b2SetLengthUnitsPerMeter(40)` lets it work in the game's pixels, scaling its internal tolerances to
  match. The game's world stays 1600×900 px, and a 4 px drop is 0.1 m.
- **Position:** pixels in both engines, unconverted. Box2D needs no y flip either: Matter already runs y-down,
  and angles keep their sense.
- **Velocity:** the game uses px/step, Box2D px/s. The wrapper converts ×60 / ÷60, so thresholds like the
  throw clamp of 22 and impact speeds keep their meaning.
- **Spin:** rad/step in the game, rad/s in Box2D, also ×60 / ÷60.
- **Gravity:** the game's 0.95 × 0.00045 px/ms² is 427.5 px/s².
- **Force:** the game uses Matter's units (mass·px/ms², applied over one step). One helper converts them.
  Mass and density follow Matter's per-px² density.
- **Air friction:** Matter's `frictionAir` *f* per step becomes linear damping (4·60)·((1−*f*)^(−1/4) − 1) per
  second, which takes off exactly *f* of the speed over one step of 4 substeps. Gravity-off's 0.14 becomes
  about 9.

## The body wrapper

**As built in stage 1:** simpler than planned below. The game's bodies and joints stay Matter objects, made by
Matter's `Bodies` and `Constraint` and listed in Matter's world, so `Composite.allBodies` and everything that
reads a body's fields keep working. Matter's solver never runs. `worldAdd` builds a Box2D body or joint for each
(`body._b2`, `constraint._b2`), `worldRemove` destroys it, and a body that comes back (Rewind, Retry, redo) is
built again from its Matter object, its joints with it. After each step `step.js` writes every moving body's
position, angle, velocity, `positionPrev`/`anglePrev`, its parts' vertices, axes and bounds straight back
into the Matter object, all of them rather than lazily: it costs less than a wasm call per body read later.
`compat.js` wraps the `Body` setters the game calls (`setPosition`, `setVelocity`, `setStatic`, `setDensity`,
`scale`…) so they reach Box2D too, and fields the game sets directly (`friction`, `restitution`, `frictionAir`,
`collisionFilter`, `isSensor`, `isStatic`) are compared with what Box2D has before each step. Native objects
can come later, once Matter is gone.

The plan as first written:

`js/physics/box2d/body.js`: one JS object per Box2D body, holding its `b2BodyId`.

- **Plain fields, refreshed after every step:** `position`, `angle`, `velocity` and `angularVelocity` (in game
  units), plus `positionPrev` and `anglePrev` (the values before the step).
  - Reads stay cheap: one `BodyStateBuffer.UpdateMoved` per step, then a loop over the moved bodies.
- **Worked out when first read after a step, then kept:**
  - `vertices`: world corners of the first shape.
  - `parts`: Matter's convention is `[self, ...shapes]`, each with its own world `vertices`.
  - `bounds`.
- **Stored when the body is made:** `area`, `mass`, `inertia`, `circleRadius`, `label`, `customMeta`, and `id`
  from the game's own counter.
- **Setters that pass the change on to Box2D:**
  - `friction`, `restitution` → every shape of the body
  - `frictionAir` → damping
  - `isSensor`, `collisionFilter` → filters on every shape
  - `isStatic` → `b2Body_SetType`
  - `density` → `b2Shape_SetDensity` + `b2Body_UpdateMassFromShapes`
  - `frictionStatic`, `slop` → stored, unused
- **Collected, then applied and cleared at the next step, as Matter does:** `force` and `torque`.
- **Game-side:** `timeScale`, emulated around the step. Before the step, multiply the body's velocity by *s*
  and set its gravity scale to *s*². After the step, divide its velocity by *s*.
- **Not in the world for a while:** Rewind, ground swaps and Retry put the same objects back. A removed body
  is disabled (`b2Body_Disable`) rather than destroyed, so the same object can come back. Its joints are
  stored as definitions and rebuilt when it does.

### Shapes

- **Rectangle:** `b2MakeOffsetBox`. A chamfered one is `b2MakeRoundedBox`.
- **Circle:** a true circle. Matter's are polygons with 10 to 25 sides (a drop has 10), so drops will pack and
  roll a little differently.
- **Polygon:** `b2ComputeHull`. Anything over 8 corners is split into several shapes on one body. Slivers the
  hull rejects are dropped.
- **Stroke:** one body with a box shape per segment, as now.
  - Later, a capsule per segment.
  - Ground strokes become chain shapes.
- **Body origin:** at the centre of mass, as in Matter. `carLook` points and joint anchors keep their meaning.

### Joints

The scene format keeps Matter's `stiffness`, `damping`, `length` and `pointA/B`, and the mapping happens on
load, so old saves and share codes still load.

| Matter constraint | Box2D | Notes |
|---|---|---|
| Length 0 (pins, presets) | Revolute joint | A pin motor becomes the joint's motor (`motorSpeed`, `maxMotorTorque`) instead of setting spin every step |
| Rod (stiffness ≥ 0.5) | Distance joint, no spring | Rope and chain beads (0.85) too |
| Spring (stiffness < 0.5) | Distance joint with spring | `hertz` and `dampingRatio` from a calibration table (see stage 1) |
| End tied to a point in the world | The same joint, to one shared static "ground" body | |
| Car axle | Wheel joint with spring, limit and motor (a revolute joint on stiff suspension) | Brake = motor speed 0 at 6× the drive torque |
| Breakable joint (`breakStress` as stretch) | The stretch test, plus how far a dragged body would pull it | See stage 2 |
| Pointer drag | Velocity towards the pointer each step: (target − position) / step | Pushes other things rather than going through them |

## Stages

Each stage leaves the game working and can be pushed on its own.

### Stage 0: seams, still on Matter (done 2026-12-12)

Behaviour must not change: simcheck fingerprints and `holelab.check()` stay identical after every step. They
did, on the 46 holelab scenes (a hole gun scene was added for `ate()`) and the other 92 levels; step times
match the commit before to within the timer's 0.1 ms.

- [x] **`js/physics/contacts.js`:** `eachContact(fn)` gives the pairs touching now, as whole bodies, with
  depth, a contact point and whether one is a sensor, read from `engine.pairs.list` for now. `fluids.js` (soak,
  corrode), `fracture.js` (crushing crumbs), `materials.js` (heat, lava, smothering) and `car.js` (in the
  air) use it.
- [x] **`js/physics/forces.js`:** `addForce(body, fx, fy, at?)` and `addTorque`, used by `wells.js`, `gun.js`,
  `jets.js`, `whirl.js`, `materials.js` (balloon lift), and in place of `Body.applyForce` by `mechanisms.js`
  (thrusters) and `jelly.js` (pressure).
- [x] **`prevPosition(body)`:** in `body-utils.js`, for `challenge.js` (pickups), `wells.js` (swallowing) and
  `orbits.js`.
- [x] **`bodyTime(body)` and `setBodyTime`:** in `body-utils.js`, for `holes/time.js`, `materials.js` (fuses,
  burning), `wells.js` and `orbits.js`.
- [x] **`onImpact(fn)`:** in `contacts.js`, with `point`, `speed`, `approach` (along the contact), `mass` and
  each body's own speed. `collisions.js` no longer reads velocities or parts. Under Matter it keeps two quirks so
  nothing changes: a part's velocity, which Matter never updates, so a stroke counts as standing still, and a
  part's mass. Box2D, reporting per body, ends both. Sparks now take the colour of the body rather than of its
  part, which only changes how sparks off strokes look.
- [x] **Queries as game functions:** in `js/physics/queries.js`, `pointInBody` (the game's own sums, the same
  as Matter's `Query.point`), `partsOverlap` and `bandHitsAny` (still Matter's `Collision.collides` and
  `Query.ray`: stage 1 gives them Box2D versions). `js/physics/geometry.js` has `pointInConvex`,
  `polygonCentre` and `sortClockwise`, copies of Matter's sums. No game file outside `js/core/` and these two
  functions uses `Matter.` any more.
- [x] **`worldAdd`/`worldRemove`/`worldClear`:** in `core/engine.js`, used everywhere instead of
  `Composite.add`/`remove`/`clear`. Rewind reads `worldVersion()` instead of Matter's world events.
- [x] **`gun.js` `ate()`:** the meal carries `pieces`, what is left of a bitten body, instead of `ate()` reading
  the end of Matter's body list.
- [x] **Clean-ups:** `setNextId(id)` in `core/engine.js` for simcheck and holelab, instead of
  `Common._nextId`. The unused `MouseConstraint` is gone. Its `Mouse` used to cancel the canvas's touch and
  wheel events; `input/pointer.js` now does that itself, so a tap still makes no click and ctrl+wheel doesn't
  zoom the page.
- [x] **Levels as data:** done before the port began. The 100 levels are files in `levels/` (scene format v4),
  loaded through the scene loader, and edited in the level editor (level select → Edit, on localhost, with
  `dev/serve.py` writing the file). So the port needs no level code of its own: once the scene loader builds
  Box2D bodies, the levels load. Re-tuning them is the owner's job in the editor, not part of the port.
- [x] **Vendoring:** box2d3-wasm 7.0.1 `compat` is in `vendor/box2d3-wasm/` (147 KB JS + 680 KB wasm, each
  file checked against jsDelivr's SHA-256), with both MIT licences. `dev/engines.html` loads it from there.
  `dev/serve.py` sends `.mjs` as JavaScript and `.wasm` as `application/wasm`. GitHub Pages sends
  `application/wasm` too. A server that doesn't makes the loader fall back to a slower start and log a warning.

Left on Matter for stage 1 to replace: `Engine.update` in the test benches (forgetting the last scene's
contacts), and the reads of `Composite.allBodies`/`allConstraints`, which the wrapper's `Composite` keeps.
Stage 1 did: compat's `Engine.update` steps Box2D, and `worldClear` forgets Box2D's contacts too.

### Stage 1: the Box2D core, behind `?engine=box2d` (done 2026-12-12)

- [x] **`js/physics/box2d/load.js`:** loads the module and sets length units (40 px a metre). It awaits the
  module at its top level, so every module that imports `engine.js` waits for Box2D, and `main.js` needs no
  change. Without the switch it loads nothing.
- [x] **`world.js`:** the world: gravity, 4 substeps, sleep off, the friction callback, contact settings, and
  one static ground body for joints tied to a point in the world. **`step.js`:** gravity and fields changed by
  the game in, forces in (× 1e6, Matter's px/ms² to px/s²), the time-scale wrap, `b2World_Step`, then each
  moving body's state read and written back (a call a body, `b2Body_GetStateInto`, until 2026-12-18; since
  then all of them in one call from a `BodyStateBuffer`, where each body's slot is its place in `b2.bodies`:
  the same numbers, a tenth of the time). **`contacts.js`:** begin and
  end touch events and sensor events keep the list of what touches, for `eachContact`; `depth` and `point`
  are read from Box2D only when asked. Since 2026-12-18 (material framework, stage 5) the manifold and the
  begin and end events are read from Box2D's structs in the heap, after the one call that hands them over,
  rather than field by field through the bindings (a manifold 1.9 µs to 0.5 µs on the PC; the same numbers). The
  layouts are the shipped file's: `js/dev/steplab.js` `contactReads()` checks them, and must be run again after
  the file is replaced. Impacts for `onImpact` come from begin-touch events, with the speeds
  from before the step, as Matter's `collisionStart` had them.
- [x] **`body.js` and `joints.js`:** as described under "The body wrapper" (as built). Shapes live in
  `body.js`: a circle is a true circle; a polygon of up to 8 corners is one hull, a bigger one a fan of hulls;
  slivers the hull rejects are dropped. Rotational inertia is Box2D's own (decision 1). Joints: a stiff one of
  length 0 is a revolute joint, any other a distance joint, with a spring when its stiffness is under 0.5.
  The car's axle is still a distance spring here; wheel joints are stage 2.
- [x] **`compat.js`:** the Matter-named namespace. `engine.js` exports Matter's or this one, depending on the
  switch, and `worldAdd`/`worldRemove`/`worldClear` pass the change on to Box2D. `matter-patches.js` leaves
  Matter's solver alone under Box2D.
- [x] **Push-apart speed:** contacts at 60 Hz (the most Box2D takes at 4 substeps), damping ratio 5, push-out
  speed up to 400 px/s, instead of Box2D's 30 Hz, 10 and 120 px/s. Steps until things drawn overlapping are
  apart (a contact deeper than 1.5 px is left):

  | Drawn | Matter | Box2D's own settings | Ours |
  |---|---|---|---|
  | Two 80 px squares, half over each other | 1 | 27 | 15 |
  | Five 50 px circles drawn into one another | 5 | 43 | 14 |
  | A 40 px square entirely inside a 120 px one | 1 | never | never |

  Higher push-out speeds changed nothing: the contact's stiffness sets the pace. A pool of 1,000 drops settles
  as still with these as with Box2D's own. **Not solved:** a shape drawn entirely inside another stays there,
  as Box2D only pushes apart along the edge nearest to the overlap. Matter pushed it out within a step. Worth a
  look in stage 2: separate such pairs when they are drawn, or accept it.
- [x] **Joint calibration:** a table in `joints.js` from Matter's stiffness and damping to `hertz` and
  `dampingRatio`, covering stiffness 0.005–0.3 and damping 0–0.1 (between rows by the logarithm of the
  stiffness). Measured with a ball on a joint 80 px long, stretched 20 px and let go, no gravity: Matter's path
  over 90 steps, then the Box2D spring whose path comes closest. The game's springs (car suspension 0.007 and
  0.016, joints 0.02 and 0.035, jelly 0.05–0.30, damping 0.02–0.08) now follow Matter's paths within 0.05 px on
  average. Matter's joints lose speed even at damping 0, so none of them is undamped here either. From 0.3 up
  Matter pulls back within a step; Box2D gets 52.8 Hz, near its limit.
- [x] **Done when:** drawing, shapes, gravity on/off, the 13 presets, the bench scenes, save/load, undo and
  redo, Rewind and the grab tool run without console errors, and every scene of the simcheck and holelab
  baselines and all 100 levels load and step. bench.js medians of one physics step:

  | Scene | Matter | Box2D |
  |---|---|---|
  | pool | 0.68 ms | 0.40 ms |
  | deepPool | 2.51 ms | 1.20 ms |
  | threeKinds | 1.78 ms | 1.00 ms |

  Matter's path is unchanged: every simcheck, holelab and level fingerprint matches the baselines.

Found on the way:

- **The binding's struct fields are references.** Reading a field that holds a struct (`def.base`,
  `shapeDef.material`, `shapeDef.filter`, `manifold.normal`, `point.anchorA`) gives a view into the parent
  object: deleting it frees memory inside the parent and corrupts the heap ("memory access out of bounds" a
  few calls later). Only objects from `new`, from `b2Default…Def()` and other function results are deleted.
  `world.js` says so at the top.
- **Distance joints can't be 0 long:** Box2D refuses them (and logs "invalid input"), so a soft joint of
  length 0 gets 0.01 px.
- **The friction callback works:** a box of ice on a 1:10 slope slides 41 px in 2 s with the lower of the two
  frictions, 0.2 px with Box2D's √(a·b).
- **`crushCrumbs` in `fracture.js`** checked each contact's depth first, which under Box2D is a call into
  the engine per contact and made a pool of drops slower than Matter. It now checks the bodies first; the
  same result under Matter.
- **Rotation is written back from Box2D's sine and cosine** as a change since the last step, so the angle
  keeps counting past ±π as Matter's did.

### Stage 2: the sandbox features (done 2026-12-12)

`js/dev/compare.js` measures what a player sees under each engine, scene by scene: `cmp.run()` under one,
then the other, and `cmp.table()` side by side. Its numbers are below as Matter | Box2D. Matter's path is
unchanged: every simcheck, holelab and level fingerprint still matches the baselines.

- [x] **Materials:** impacts come from begin-touch events (stage 1) and needed no re-tuning: glass breaks when
  hit at 8 px/step | 8 or dropped from 160 px | 160, TNT lights when hit at 10 | 10, a stone shatters a pane
  into 12 | 12 shards, a bomb throws boxes at the same speeds. Balloons keep their lift through `addForce`
  rather than a negative gravity scale: a free balloon rises 1001 | 1002 px in 2 s, one with a box 74 | 72.
- [x] **Friction:** `world.js` mixes as before (the lower of the two, so ice stays slippery), and tyres and
  rubber get their grip back: a static friction over 1 rides along as the shape's user material and
  multiplies the lower friction, up to the higher one and never on anything under 0.1. A car's tyres (1, 1.6)
  then grip the floor (0.5) at 0.8.
- [x] **Liquids and sand:** soak and corrode work through contacts (acid eats a wooden block, 0 | 0 left). Pools
  of true circles pack and settle better than Matter's: the kit's loose pool slumps 46 | 12 px, the packed one
  36 | 26. Sand and lava get rolling resistance in place of static friction (0.045 × their static friction):
  a poured pile stands 77 | 76 px high, but spreads wider at the foot, 280 | 330–370 px (with none: 59 high,
  470 wide).
- [x] **Fracture:** pieces go through the hull/split helper from stage 1; crushing crumbs through contacts.
- [x] **Jelly:** under Box2D the beads collide with each other except where a spring joins them, so the shared
  collision group, the self-contact push and the jelly-on-jelly push are off (`jelly.js` skips them). The
  pressure, the speed limit and the ribbon's untwisting stay. A jelly bounces 7.3 | 8.8 px and squashes to
  0.97 | 0.95; one dropped on another sinks no bead into it under either. A ribbon draped over a peg is a
  little stiffer (it spans 232 | 276 px). The longest ribbon (156 beads, 538 springs) dropped in a heap
  folds without crossing itself and steps in 0.39 | 0.20 ms.
- [x] **Car:** an axle on soft suspension is a wheel joint along the car's up and down, its spring from the
  table at 1.2× the frequency and 1.5× the damping (as the table had them, cars sank a third deeper on landing
  and settled later), with travel limited to half the wheel's radius. A stiff axle is a revolute joint. The
  motor drives with at most the torque that pushes the wheel and half the body at 1.5 g, and a brake holds
  at 6× that. Two things keep it close to Matter, which set the wheels' spin outright:
  - The engine doesn't turn the car's body back (`steadyCarBodies`, before each step). With it, heavy wheels
    spinning up reared the buggy and the monster truck over backwards from a standstill.
  - Keys drive the motor at top speed straight away; its torque does the spinning up. Matter's ramp of the
    target, under Box2D, only chased the wheel as the road held it back, and cars crawled.

  | In 2 s with a key held, then braking | Matter | Box2D |
  |---|---|---|
  | Racer | 402 px, brakes in 18 px | 376 px, 45 px |
  | Buggy | 407 px, 27 px | 380 px, 48 px |
  | Monster | 526 px, 40 px | 441 px, 84 px |
  | Bus | 206 px, 21 px | 245 px, 17 px |

  Brakes are weaker: Matter stopped a car faster than its tyres' friction allows; under Box2D a locked wheel
  slides at 0.8 g. Suspension: a buggy dropped 120 px sinks 6.9 | 5.9 px and settles by step 65 | 65, a
  monster truck 9 | 10 px, by step 73 | 74. With extras, in 2 s: Auto 454 | 456 px, booster 875 | 974,
  plow 200 | 240, trailer 340 | 263, balloons 381 | 249 (the balloons lift weight off the tyres, so they
  grip less). Ice tyres held the road under Matter by the road's static friction; under Box2D they get a
  friction of 0.3 (`car.js`) and spin as they crawl off: 301 | 152 px. The tilt control in the air works
  as it was.
- [x] **Joint tool:** a pin's motor is the revolute joint's (`motors.js`: `turnJoint`, `letJointTurn`), with
  at most 4× the torque that would lift its bodies at the edge of the larger one. A wheel on a motor pinned to
  the world turns at 0.194 | 0.187 rad/step; a bar on a box turns it back a little (0.02), as it should.
  Breaking: Box2D's stiff joints barely stretch, under hits or drags. A joint broke under Matter when a drag
  put its body too far from the other end (a knock never broke one); under Box2D it is measured where the
  pointer wants the body (`jointStretch`), so a drag breaks it as before (from 2 px/step | 2) and a hit still
  doesn't. Thrusters push through `addForce`.
- [x] **Everything else:** the grab tool steers the held body under Box2D (`body-utils.js`: `moveGrabbed`,
  `steerGrabbed`): each step it gets the speed that takes it to the pointer, up to 60 px/step, so it shoves
  what is in its way and stays where the pointer is when it stops moving (under Matter it was put there on
  each move and fell in between). While the world stands still it is put there under either engine. Throwing
  is unchanged. Portals keep the speed (5.44 → 5.52 | 5.45 → 5.52). The property panel's friction, bounce,
  weight, material and fixed/loose reach Box2D; Rewind puts bodies back exactly; a saved scene with a car, a
  jelly and joints loads back with every body and joint in Box2D.

Still open: a shape drawn entirely inside another stays there (stage 1).

### Stage 3: black holes and terrain (done 2026-12-12)

Numbers are Matter | Box2D from `dev/compare.js`, as in stage 2 (`holes`, `orbit`, `preview`, `time`, `jets`,
`whirl`, `ground`, `feeds`, `drift`, `trap`, `tides`, `swaps`). Scenes that break things move a little from run
to run under either engine. Matter's path is unchanged: holelab and the 92 level fingerprints still match.

- [x] **Pull, tides, gun, jets, whirl:** a Box2D force moves a body by only 5/8 of the speed it gives it within
  the step (its four substeps), where Matter moves it by all of it. Near a hole's core, where the pull is
  strong and turns fast, that pumped energy into whatever passed: a ball by a hole that doesn't swallow kept
  circling 20–40 px out, where under Matter it settles 11 px out. So the pull, the gun's tug and the whirl's
  push go through `addKick` (`physics/forces.js`): under Box2D, speed given at the start of the step, gathered
  on the body until `step.js` sets it, in one call with the disc's drag (`addDrag`). Under Matter both are
  what they were (`addForce`, `setVelocity`). Gravity, jets and balloons stay forces, and so does the part of
  the whirl's push that carries a drop's weight, so the two still cancel. Matter's circles are polygons a
  little smaller than Box2D's true circles, so a circle part gets that much less density (`densityOfPart` in
  `box2d/body.js`) and weighs what the game takes it to weigh; the pull came in 7% short on a drop without it.
  A ball by a hole that doesn't swallow settles 11.5 | 11.4 px out. A whirl drinks 238 | 224 of 300 drops
  in 5 s (over 10 s the two curves run together), a jet lifts a box 680–709 | 714 px, tidal breaks happen
  within 8 px of Matter's for every material, the gun leaves 7 | 7 things. `b2World_OverlapAABB` was measured
  and not used: a hole's reach covers most of the world, and the query's JS callbacks cost about 20× the plain
  loop over the bodies (375 µs for 940 shapes against 18 µs for 1,023 bodies). Jets keep their strip code
  rather than a ray: a ray finds the first thing, and the beam pushes everything in its width up to a wall.
- [x] **Time holes:** the time-scale wrap works as it was. Box2D's air damping now goes by the body's time
  scale (`airOf` in `box2d/body.js`), as Matter scales `frictionAir`: before, a ball on a half-speed clock
  lost speed as if time ran at full pace (3.93 | 3.13 px/step after 30 steps, now 3.93). A ball by a slowing
  hole lands after 178 | 179 steps, a TNT box's fuse there goes off after 137 | 137, a stack of wood burns
  up through the zone at steps 1 13 25 51 63 81 | 1 11 25 49 61 83, and things leave a zone at the speed they
  should.
- [x] **Orbits:** under Box2D the spin turns a body's speed, half before the step and half after it, never its
  position. The half before also turns the pull's kick still to come, as Matter turns the speed after the
  pull: without that, orbits crept in or out by a few px a round. Bodies in a clean hole's reach are spared
  the air for the step (`spareFromAir` in `body-utils.js`: under Box2D the body's damping is 0 for that
  step). An orbit holds 217.7–222.4 px out, 2.9 times round in 10 s, under both, with no creep over 3,000
  steps. `predictPath` has a Box2D branch that steps as the step does (the half turns, the holes' drags and
  kicks, four substeps with gravity at s² and the air at `frictionAir × s`): the throw preview is off by
  0 | 0 px, by under 0.02 px in every harder case tried and 0.0003 px in a throw made by hand.
- [x] **Biting:** keeps the swap model (new bodies for the pieces, the old one consumed), which Rewind relies
  on. Measured, putting a piece into Box2D costs about 3.5 µs (7–15 µs with cold caches) and taking one out
  under 0.3 µs; `Body.create` costs both engines 1.3 µs. Swapping shapes in place would save about 1.5 µs,
  only for the one piece that stays, so it isn't worth doing: in a pile of crates eaten by a hole there are
  about 1,250 broken pieces to 15 bites in 10 s, and putting in and taking out is 8% of the step. The body and
  shape definitions are written field by field, and only the fields that differ from the last body
  (4.0 → 3.5 µs a piece). The crates scene steps in 0.20 | 0.41 ms (0.13 | 0.20 in a quieter run), most of
  it the engine step itself; a scene of strokes 0.10 | 0.22. A weak hole leaves 25 | 31 things, as Box2D's
  wood box breaks into more pieces.
- [x] **Ground eating and `dig.js`:** the same rectangle strokes rebuilt. Identical: 14,427 | 14,427 px²
  eaten, 7 | 7 fixed pieces. `dig.js` has no tool of its own; ground eating is its only caller. The chain
  version stays on the native-wins list.
- [x] **The rest:** `feeds.js` rebuilds eaten bodies (65 | 64–69 come out by the white hole), `belly.js`'s
  thick rays run on the game's own outlines and work as they are (a spit throws out 70 | 69 pieces, none
  inside a wall), and `ground.js` swaps go through the same put-in and take-out. Rewind across bites,
  breaking, jelly springs and ground swaps brings back the same bodies and joints, each with a Box2D body,
  and Box2D's counts of bodies, shapes and joints equal the world's.
- [x] **Checked from the UI:** the hole tool and rails, dragging a hole through a pile and flinging it,
  drifting and merging, grows, evaporates and reacts, a hole fixed to a body, and saving and loading all of
  them, under both engines. One bug on both engines is fixed: a hole that merged away and that Rewind
  brought back stayed on Replay (`holes/core.js` now takes it again).

For stage 4: jets and thrusters turn things 4× faster under Box2D, as Box2D's inertia is the true one
(decision 1), so `JET_TWIST` may want a look. A hole fixed on a body that rests on a slope pushes it uphill
more, as the balls it draws in bump it (no static friction, decision 3).

### Stage 4: tuning and checking (done 2026-12-12)

Numbers are Matter | Box2D, from `dev/compare.js` unless said otherwise. Matter's path is unchanged: holelab and
the level fingerprints still match.

- [x] **Decisions:** real spin, the friction callback and no static friction went in with stages 1–2. Of the
  speed and spin thresholds, one needed re-tuning: the twist a jet gives a thing it hits off-centre
  (`JET_TWIST`) is a made-up share of the push, set for Matter's 4× inertia, and is a quarter under Box2D (a
  box hit 12 px off-centre turns 0.037 | 0.037 rad/step after 10 steps; 0.148 before). A real push off the
  middle keeps the real spin (decision 1): a thruster 30 px off-centre spins a box at 0.095 | 0.377 rad/step.
  What sets the spin outright needed nothing: the car's tilt control (2.21 | 2.49 rad in 1 s in the air),
  bombs, fracture pieces, Launch. The rest reads alike: glass, TNT and ice breaking, a note block rings from
  a 4 | 4 px drop, the resting and still-in-the-pool speeds, motion streaks, the jets' speed cap. Challenge
  goals go by position, pickups, spikes, chimes and feeding, so they fire alike.
  Different, and not tuned: the level ball is Box2D's true circle and rolls cleanly where Matter's polygon
  slipped and bumped (1.64 | 2.59 px/step after 2 s on a 20° ramp, `roll`). Dropped wooden boxes bounce once
  more (30 boxes: 30 | 42 clacks).
- [x] **Levels:** `js/dev/levelcheck.js` plays all 100 campaign levels for 10 s under each engine and ranks
  how differently they behave (`run`, `save`, `compare`; `driveLevel` drives a car level). Under Box2D no
  level throws, gives NaN, fails to build a body or breaks a joint at load, and the level select, the level
  editor (open, test, save) and the goals work. What plays differently, mostly from the ball rolling more:
  - It solves itself: Seesaw (the loose plank tips the other way), Retro Rocket (the ball stays in the goal
    instead of bouncing out), Thin Ice and Stunt Park (the resting ball rolls into the goal).
  - The resting ball rolls off a slight slope: Furnace, Melt the Gate, Powder Keg. It rolls further down
    ramps: Bridge the Gap (694 | 1036 px), The Vault, First Note, Heavy Lid. A rolling resistance on the ball
    alone would bring most of these back (0.02 for Thin Ice, Stunt Park and Furnace, 0.05 for Powder Keg,
    about 0.1 for the ramps); it is left real instead (decision 6).
  - Black Ice: the rover's wheels spin on the ice beads (friction 0.002) and it gets to x 398 | 1033 in 15 s.
    Sled: the thruster sled slides further (82 | 416 px).
  - Glass Jar: a hole at its centre eats the jar and the ball (the jar held under Matter). Rube and Cushion:
    the ball pops under Box2D only.
  - The car levels: Box2D's cars stay upright and push the ball further (Test Drive, Tunnel Vision, Hill
    Climb). Bridge Out's bridge holds the ball where Matter's dropped it. Cut the Rope's rope settles at load
    and sways less (163 | 37 px).
  - Starve levels: Round and Round's hole eats fewer drops (1 | 19 of 55 left).

  Box2D's WebAssembly can finish loading after the page's load event; `main.js` now starts the screens either
  way (under Box2D the menu didn't always come up).
- [x] **Baselines:** Box2D runs repeat to the last bit within a page. Clearing the world (the Clear button,
  loading a scene or a level, Retry, and holelab's and simcheck's scene builds) makes a new Box2D world
  (`renewWorld` in `world.js`), so a scene built from scratch moves as on a fresh page, whatever ran before;
  Rewind and Undo never clear it. holelab's `check()` and `checkLevels()` compare against
  `dev/lab/simbaseline-box2d.json` and `levelbaseline-box2d.json` under `?engine=box2d`, Matter's files
  without it: 46 scenes and 92 levels (the 8 levels with holes are among the scenes).
- [x] **Speed:** Box2D's physics step is 3–5× Matter's speed on the big scenes:

  | ms a step | Matter | Box2D |
  |---|---|---|
  | deepPool (1,005 bodies) | 6.1 | 1.1 |
  | pool (355) | 1.8 | 0.38 |
  | pile (405) | 2.8 | 0.57 |
  | pour (323) | 1.1 | 0.28 |
  | terrain (257) | 1.3 | 0.30 |
  | a hole eating ground (152) | 1.1 | 0.33 |
  | Black Ice, the heaviest level (299) | 1.7 | 0.34 |

  `bench.benchSteps()` times them (`STEP_SCENES`, `heaviestLevels()`); under Box2D it splits out
  `b2World_Step` (about 70% of the step), the write-back (about 15%) and the event reads (`stepTimes` in
  `step.js`). Contact passes loop over the maps' values, so they make no garbage per contact, and an impact's
  point and approach are read from Box2D only when something asks (each its own object: glass that shatters
  after the step breaks where it was hit, not where the step's last contact was). Drawing doesn't depend on
  the engine. Not done: one call that reads every body's state needs a custom build of the binding (about
  0.25 ms per 1,000 bodies); move events help only once sleep is on.

### Stage 5: switch over (done 2026-12-12)

- [x] **Default (2026-12-12):** Box2D runs the game; `?engine=matter` in the address runs it on Matter, the
  fallback for one release. `load.js` picks the engine. `index.html` starts downloading Box2D (680 KB of
  WebAssembly and a 147 KB module) before the page's other scripts, from where the game's modules take it
  without fetching it again, and not under `?engine=matter`. Until the game has started, a cover with the
  title and "Loading…" hides the page (`#startCover`, lifted in `main.js`), as Box2D can come after the page's
  load event. Both engines check clean against their own baselines; the README and CLAUDE.md describe Box2D
  as the engine.
- [x] **Delete (2026-12-12):** done at once at the owner's word, without the release on the fallback. Matter's
  script tag, `matter-patches.js`, the `?engine=matter` switch and every Matter branch are gone; the game's
  bodies, joints and world list are its own (`js/physics/model/`, Deleting Matter, below). Box2D's baselines
  hold as they were. Testing it by hand found a bug from stage 4: a world made new while gravity was off
  (opening a level after playing with gravity on) never got gravity once it was turned on, as `step.js`
  compared the game's gravity with the old world's. The world's gravity is now kept with the world (`b2`).
- [x] **Docs:** the README's code layout and CLAUDE.md.

#### Deleting Matter

Under Box2D the game still calls Matter for what its bodies, joints and world list are:

- `Bodies.circle`, `rectangle`, `polygon` and `fromVertices` (29 call sites) and `Body.create` (17, mostly
  compound bodies from parts).
- Matter's setters (`setVelocity` ×31, `setPosition` ×19 and the rest), which `compat.js` wraps.
- The fields the game reads: `parts`, `bounds`, `vertices`, `area`, `circleRadius`, `collisionFilter`,
  `timeScale` and the like.
- `Composite.allBodies` and `allConstraints` (67 call sites) for the world list.
- `Constraint.create` (25 call sites).
- `Collision.collides` and `Query.ray` in `queries.js`.
- `Engine.create` for `engine.gravity`, and `Common._nextId` for ids.

The replacements, in packages that can be built side by side while Matter is still loaded, each in its own
files:

| Package | Files | Check |
|---|---|---|
| Body model: the game's own vertices, bounds, `Body` and `Bodies`, keeping Matter's shape, maths and id order | new `physics/body-model.js`, `geometry.js` | every body of the scenes and levels built both ways, equal field by field; Box2D baselines `[]` |
| Joints: `Constraint.create` with Matter's defaults | new `physics/joint-model.js` | field by field on every joint the scenes make |
| World list and engine object: the game's own lists behind a `Composite`-shaped shim | `engine.js`, `loop.js`, `demo.js`, `holes/core.js` | `check()`, `checkLevels()` `[]` |
| Queries: Matter's SAT test and its thick ray, copied | `queries.js` | the same answers as Matter's on random parts and rays |
| Matter-only code out: `matter-patches.js` (1,008 lines), the Matter branches behind `usingBox2D`, Matter's integrator copies | about 13 files | Box2D baselines `[]`, compare.js unchanged |
| Dev tools and docs: Box2D's baselines become the only ones | `js/dev/*`, README, CLAUDE.md | |
| Wiring: `engine.js` takes the new models, the switch and the script tag go | `engine.js`, `box2d/compat.js`, `box2d/load.js`, `index.html` | everything `[]`; no `Matter` left |

The first four can start now and wire nothing in; the rest wait for the fallback release. About 800 lines
new and 1,300 removed.

How it went (2026-12-12), five agents side by side, then the wiring:

- **Bodies** (`model/body.js`, `bodies.js`, `vertices.js`, `vector.js`, `bounds.js`, `axes.js`, `common.js`): every
  `Body.create`, `Bodies.*` and setter call of the 138 scenes and levels (44,969 calls), and a 34-step setter
  sequence on 1,549 bodies, run on both models with the same ids and random seed: 0 differences, field by field
  and in field order. After the wiring the same harness, turned round to load Matter from its CDN, found 0 in
  46,930 calls. `fromVertices` keeps Matter's behaviour without poly-decomp (a concave outline becomes its
  hull).
- **Joints** (`model/constraint.js`): 1,680 joints from the scenes, levels, joint and rope tools, every car and
  jelly, and a save and load: 0 differences.
- **World list and engine object** (`model/world.js`): 10,550 adds, removes and clears recorded in 158 scenes
  (Rewind, undo, erasing, breaking, bites), replayed, plus 52,121 fuzzed calls: the same lists in the same
  order. The engine object is `{ gravity, world }`; the solver iteration counts, `Events` and `Sleeping` went
  with Matter (nothing sleeps under Box2D).
- **Queries** (`model/sat.js`): 25,914 part pairs and 87,520 rays at random and on edge cases, and every pair and
  a ray sweep in the 138 scenes and levels: the same answers. A hole's spit no longer uses up a body id for
  the ray, so bodies made after a spit get lower ids (no baseline scene spits).
- **Ids** (`model/ids.js`): one counter for bodies, parts, joints and the world, as Matter's was.
- **Checks:** `check(0, 2)`, `check(1, 2)` and `checkLevels()` `[]` (and a step 0.01% longer flags 22 scenes),
  compare.js's 34 scenes as before, and by hand: drawing, gravity, Select and fixed in place and back (mass
  and inertia come back to the bit), Rewind, undo and redo, save and load, a level, the level editor.
- In all 1,644 lines of model came in and 1,659 went out of the game's files (1,008 of them
  `matter-patches.js`). The baselines in `dev/lab/` took the plain names (`simbaseline.json`,
  `levelbaseline.json`, `compare.json`, `levelcheck.json`); Matter's last results stay as `compare-matter.json`
  and `levelcheck-matter.json` to compare against. The risk is in the body model: its sums have to match Matter's to the last bit (the
centre of a compound body, the sign of an area, the polygon of a circle, whose area sets a circle's density),
ids must be used up in the same order (fracture's random numbers come from them), and Rewind and saving copy
a body's fields, so they must stay the same set.

### Native wins, once on Box2D

- [ ] **Terrain:** a closed chain loop per earth polygon, so a bite rebuilds one chain instead of dozens of
  compound bodies. This also removes bumps where rectangles meet.
- [ ] **Strokes:** capsules, which are smooth and cheaper than overlapping rectangles.
- [ ] **Sleeping:** turn it on for big settled piles. It's off today because sleeping bodies missed joints
  and slider changes; Box2D wakes connected groups itself.
- [ ] **Fewer wasm calls per step:** reads only for bodies that moved, through move events, and garbage-free
  force helpers for the per-body loops.

## Decisions

Made 2026-12-12.

1. **Spin: real.** Matter gives every body 4× the true rotational inertia, except the level ball, so today's
   things turn sluggishly. Box2D keeps its own inertia: things spin as they really would. This is part of why
   Box2D feels right. It changes how levels play; the owner re-tunes them in the editor.
2. **Friction mixing: ice stays slippery.** Box2D's default mix is √(a·b), which would make ice far grippier:
   0.055 instead of 0.02 under ordinary things (0.15), and 0.14 instead of 0.02 under a car's tyres (1). A
   friction callback (`b2World_SetFrictionCallback`) takes the lower of the two, as Matter does, so ice stays
   at 0.02 against anything. Box2D calls it when a contact starts, not every step; still measure it in a
   liquid pour.
3. **Static friction: dropped.** Box2D has one friction value, so bodies use `friction`. Where
   `frictionStatic` was doing real work (wheels 1.6, sand piles), use a higher friction or
   `rollingResistance`.
4. **Levels: not the port's concern.** The port only has to load every level. The owner edits them afterwards
   in the level editor, which can now open and save the campaign's levels.
5. **Car suspension: along the axis.** The wheel joint moves only along its axis, where today's axle spring
   gives in every direction. That's what a car does.
6. **The level ball rolls as a real ball.** Box2D's ball is a true circle and rolls cleanly, where Matter's
   many-sided one slipped and bumped, so it rolls further and won't rest on a slight slope. It gets no rolling
   resistance to make up for that; the levels it changes (stage 4) are re-tuned in the editor.

## Risks

- **Jelly:** the biggest single rewrite, and the feel is easy to lose. Do it early in stage 2 and compare in
  the browser side by side.
- **The time-scale wrap:** approximate when slowed bodies touch normal ones. Fine for a toy; check it on the
  time-hole levels.
- **Contact data:** read through wasm per pair. Materials and fluids scan contacts every 2–8 steps over
  thousands of drops, so this needs measuring early in stage 2. If it's slow, take contacts from begin/end
  events and keep the list on the game's side.
- **Loading:** about 830 KB more to download (compressed, much less) and an async start. Show the menu while
  it loads.
- **One maintainer:** box2d3-wasm is a community binding. Pin the version and vendor it; the API follows
  Box2D's C API closely, so a future swap is mechanical.

## How to check each stage

- **Stage 0:** `simcheck` fingerprints and `holelab.check()` identical before and after.
- **Stages 1–3:** the browser pane with `?engine=box2d` and `?engine=matter` side by side; no console errors;
  bench.js times.
- **Stage 4:** every level loads without errors (`levelcheck.js`); Box2D's own fingerprint baselines, which
  `check()` and `checkLevels()` use under `?engine=box2d`.
- **Each push to `main` deploys.** Until stage 5 the default stayed Matter, so a half-done Box2D side never
  reached players unless they asked for it with the switch. From stage 5's first push, players get Box2D and
  nothing else: with Matter deleted, the way back is reverting the commits.

## Rough size

| Stage | Size | Mostly |
|---|---|---|
| 0: seams | Small to medium | Small, mechanical moves verified by simcheck |
| 1: core | Large | The wrapper, shapes, joints, events |
| 2: features | Large | Jelly, car, materials |
| 3: holes and terrain | Large | Biting, orbits, time holes |
| 4: tuning | Medium | Thresholds and speed; the levels are re-tuned by their owner in the editor |
| 5: switch over | Small | |

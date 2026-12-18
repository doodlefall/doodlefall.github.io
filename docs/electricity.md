# Electricity

Status: design, 2026-12-18. Electricity is the first change to what happens built on the material framework (stage 6
of `docs/material-framework.md`), chosen by the user on 2026-12-18: "start with electricity". What it should do in the
game is the user's call. This file gives the options with their costs, a recommended first version, and the questions
only the user can answer. Built so far: the `conducts` property on every kind and the lab's prototype (last section).
They change nothing that happens.

## What it must not break

- **A world without electricity plays exactly as today.** `holelab` `check()` and `checkLevels()`, `firelab` `check()`,
  `checkSolutions()` and `mattercheck` `check()` stay `[]`, with no baseline retaken. Electricity gets scenes and a
  baseline of its own (`js/dev/eleclab.js`, `dev/lab/elecbaseline.json`).
- **Its state is declared in `js/matter/state.js`,** so Rewind, saves and Retry carry it, and `rewindlab` comes out
  clean for its scenes.
- **It repeats.** The same scene stepped twice gives the same result, on every device. It adds no draws from
  `Math.random` (finding N1: in play the simulation shares that stream with sound).
- **Only what is live costs anything.** A world with no source of electricity pays one test a tick. On the user's phone
  Chrome runs script without its optimising compilers (finding N2), so a loop over every body every step is what to
  avoid.
- **New behaviour comes in as properties,** never as a comparison with a kind's name (`python dev/namechecks.py`: 63
  must not rise).

## What the game has that electricity would touch

Audited 2026-12-18 at `0b10c80`.

### Kinds of matter, and what conducts

`conducts` (`js/matter/schema.js`) says how well a kind carries electricity, against metal's 1. It is required on every
solid, plain body and drop, so a new kind without it stops the game at start-up. Gases have none: a gas is a field on a
grid, not bodies that touch.

| Conducts | Kinds |
|---|---|
| 1 | metal |
| 0.3 | acid (an electrolyte) |
| 0.1 | lava (molten rock) |
| 0.05 | water (tap water: enough to carry a current, not to be a wire), molten glass (its ions move) |
| 0.02 | charcoal (carbon) |
| 0 | wood, paper, coal, ice, glass, rubber, stone, TNT, balloon, plain; sand, ash, slag, oil, tar, gunpowder, cinders |

- **Wet things** carry a current by their water. A body's `wet` (0 to 1) is in its state already, so a wet plank
  conducts as `0.05 x wet` with no new state. Only kinds that soak get wet (`soaks`: wood, paper, TNT).
- **What fire changes:** wood burns into charcoal embers (0.02), so a burnt wooden spacer can leave a weak path where
  there was none. Metal never burns. It softens when red-hot (`weakens`) but never melts: a wire that blows like a fuse
  is new behaviour (below).
- The names are close: heat's `conduct` (how fast heat passes) is a different property from `conducts`. Both stay.
  Electricity's is plural so that a search for one never finds the other.

### Toys and tools

| Thing | How it is kept | Its step | What electricity could do with it |
|---|---|---|---|
| Magnet (`toys/magnets.js`) | `meta.magnet = { pull, strength }`, carried on load | `applyMagnets(all)` walks every body for each magnet, before Box2D's step | An electromagnet: a magnet with `electric: true` that pulls only while powered. Its strength is read each step, so switching it costs nothing |
| Fan (`toys/fans.js`) | `meta.fan = { power, size }` | `applyFans(all)`, the same | A powered fan |
| Pin joint motor (`tools/joints.js`, `physics/motors.js`) | `jointType: 'pin'`, `motorEnabled`, `motorSpeed` on the joint | `stepMotorsThrustersAndBreakables` walks every joint each step | A motor that turns only while powered |
| Car (`tools/car.js`) | axle pins with `drive` and `motorSpeed`; a headlight look (`carLook.light`, `flashHeadlights`) | `stepCars` | The headlight is the lamp's precedent in the drawing |
| Thruster | `state.thrusters`, `autoFire` | `mechanisms.js` | A powered thruster (later) |
| Note block (`toys/notes.js`) | a fixed stroke, `meta.note` | `ringNoteBlock` on impact, at most every 70 ms by the wall clock | A bell that rings while powered (later; the wall clock decides the rate, so it would only be sound) |
| Black hole (`toys/wells.js`, `toys/holes/`) | `state.attractors`, not bodies | | Nothing |
| Balloon | the `balloon` kind (0) | `applyBalloonLift` | Nothing (rubber insulates) |
| Rope (chain tool) | beads with `isChainNode`, no material | | Today its beads are plain, so a rope never conducts. A metal chain would be a choice for later |
| Weld, pin, rod, spring | joints; **joined bodies never collide** (`linkCollisionGroups`) | | A circuit must follow joints as well as contacts, or a welded wire is cut where it is welded |
| Laser (`tools/laser.js`) | | `fireLaser` on release: cuts, snaps joints, heats the cut edges | Cutting a wire opens a circuit (nothing to add) |
| Blowtorch (`tools/blowtorch.js`) | `state.torchAt` | `torchStep`, every second step | Nothing (there is no lighter tool) |
| Hammer, drill | | on a click | Nothing |
| TNT | the `tnt` kind | its fuse lights at its lighting heat (`materials.js`); `lightFuseOf`, `detonate` exported | A hot wire lights it through heat, with no new code |
| Bomb, blasts | `startBlast` (`blast.js`) | | Nothing (a blast may break a circuit) |
| Dispenser | `meta.dispenser` | `applyDispensers` | A dispenser of water or acid can feed a circuit |

Adding a tool is the same six places every toy uses: a button in `index.html` (with an options panel like the
magnet's), its binding (`ui/bindings.js`), `TOOL_META` and `selectTool` (`ui/tools.js`), a branch in `pointerDown`
(`input/pointer.js`), its defaults in `core/state.js` and `LEVEL_TOOL_DEFAULTS` (`challenges/challenge.js`), and
`PLAYER_TOOLS` (`editor/level.js`).

### Heat, fire, gas

- **Heat a spot:** `addHeatAt(b, x, y, dMean, limit)` (`physics/grid.js`) puts heat into the cells there, or into the
  whole body if it holds no cells. Everything after that is the material's own doing: metal glows and softens, wood and
  paper char and catch, TNT's fuse lights, ice melts, a balloon pops, gunpowder lights.
- **Sparks:** `sparkBurst(x, y, count)` and the internal `make(x, y, vx, vy, heat, glows)` (`physics/sparks.js`). A spark
  that lands on paper, gunpowder or oil lights it (`sparkLands`, `sparkOnDrop`). Sparks draw from `physicsRandom` and
  are capped by `BUDGETS.sparks` (64).
- **Hydrogen** pops next to anything at heat 0.5 or more, burning, or lava (`gas.js`). A hot wire lights it. There is no
  "light the gas here" function; a spark is enough.
- **Lighting is not instant:** a thing has to stay above its lighting point for a while (`cook`). A wire that heats
  for a second lights paper and gunpowder at once and a log slowly, as fire does now.

### Contacts and identity

- `eachContact(fn(a, b, contact))` gives every touching pair of whole bodies in the engine's order, the same on every
  run. `contact.point` and `contact.depth` each cost a read from Box2D's heap, so electricity reads them only where it
  must (which end of a battery).
- The pair pass (`touchPair`, every materials tick), `soakStep`, `crushCrumbs` and `stepCars` each walk the contacts
  already.
- **Two fixed bodies never touch in Box2D.** The materials step finds the fixed pairs close enough to pass heat itself,
  every 15 ticks (`findStaticLinks`). A fixed battery against a fixed wire needs the same list.
- Joints: `Composite.allConstraints(world)` gives `bodyA` and `bodyB` (one can be null: the world).
- Bodies are kept by object in Rewind, by their index in a save, and by `body.id` in Retry's `initialSnapshots`.

### Levels, the editor and the level AI

- A level is a scene (format v4, `editor/level.js`) plus `level: { tools, toolSettings, pieces, par, goal, ... }`.
  Everything in its scene is the level's own (`levelLocked`). `tools` lists what the player may use.
- Goals (`checkChallengeGoal`): the golden ball in the goal, every chime rung, feeding rules. "Light every lamp" would
  be a new goal of the same shape as chimes.
- The level editor builds with the player's own tools, so anything a tool makes is saved in the scene with nothing
  new.
- The level AI waits until `reactionsRunning()` and `blastsRunning()` are false and big loose bodies are still
  (`levelai/harness.js`). Today `reactionsRunning()` is fires, lit fuses and melting ice. A wire still heating must count
  there too, or the AI ends a run before a fuse blows. A lamp that is lit and stays lit changes nothing, so it need
  not count.
- The level AI's actions (`challenges/solutions.js` `FAMILY`): walls, notes, joints, shapes, paths (freehand, fluid,
  spray, chain, jelly), points (black hole, magnet, bomb), angled (fan, dispenser) and portals. A battery and a lamp
  would be points.

### Sound

- `audio/audio.js`: chimes, collisions, booms, hiss, rumble, pops (`playBurst`), the holes' drone and acid's hiss
  (`setHoleDrone`, `setEtchHiss`: continuous voices that glide and fade).
- **Every noise sound draws from `Math.random`** through Tone (finding N1), and noises are rationed by the wall clock.
  So electricity's sounds are made from oscillators (a hum is a tone at 100 Hz with its overtones, a zap a short
  chirp), which draw nothing, or from a noise buffer of its own with its own random numbers, as `fire-sound.js` does.

### Drawing

- The laser's beam, sparks and the torch's flame are drawn on the canvas with `'lighter'` (light that adds), next to
  `drawLaser()` in `loop.js`. Arcs belong there.
- Bodies are drawn from kept pictures by WebGL (`render/bodies-gl.js`). A body that is hot already gets its glow laid
  over its picture by the shader (`changingLook`), so **a wire heated by a current glows with no new drawing code.** A
  look that changes from frame to frame and is not heat must be sent to the canvas in `lookOf`, or added to
  `changingLook` as another colour.
- Low graphics (`lowGraphics()`) removes trails, the liquid surface, the metal halo, char looks and the shimmer, and draws
  fewer particles.
- Drawing must not write state the simulation reads.

### Saves, Rewind, Retry, random numbers

- A toy's settings are a `customMeta` key with `load: 'carried'` in `state.js` (`magnet`, `fan`, `dispenser`, `note`).
- Rewind keeps the material group's numbers (`material` group, only rows that hold something), the moving numbers and
  the bodies that come and go. Retry runs the material reset and brings back the level's bodies.
- `physicsRandom()` is the simulation's stream (seeded by the labs, `Math.random` in play). Electricity uses it only
  through sparks, as fire does.

## The model: three options

Measured on this PC (the app's Browser pane, hidden) with `js/dev/eleclab.js`. Each pass runs after the game's own
step, every materials tick (every second step), and changes nothing. ms are per tick, the mean of 100 ticks, each pass
run 40 times a tick. "Changes": how many ticks the set of conducting pairs differed from the tick before.

| Scene | Bodies | Conducting pairs | A step | Walk and groups | Split by resistance (iterations) | Changes |
|---|---|---|---|---|---|---|
| `elec-cold`: 600 plain shapes, nothing conducts | 603 | 0 | 0.84 | **0.049** (the contact walk alone) | | |
| `elec-metal-pile`: 600 small metal pieces, settled | 603 | 1,395 | 1.0 | 0.095 | 1.38 (171) | 0 of 99 |
| the same, falling (from 1 s) | 603 | 1,394 | 1.17 | 0.12 | 1.40 (172 to 175) | 43 of 99 |
| `elec-metal-pile-big`: 1,200 metal pieces | 1,203 | 2,967 | 2.53 | 0.22 | 3.66 (220) | 0 of 99 |
| `elec-mixed-pile`: 900 of metal, wood and stone | 903 | 220 | 1.54 | 0.11 | | 0 of 99 (falling: 33) |
| `elec-water`: 1,000 water drops in a tub | 1,006 | 2,711 | 1.23 | 0.17 | | 0 of 99 |
| Joints (Ropes' 1,145, both ends tested) | 1,149 | | | 0.018 | | |

- **The walk over the contacts is most of a pass,** and it costs 0.05 ms a tick even where nothing conducts. So the pass
  must not run at all in a world without a source: one test a tick (a count of batteries kept by `worldAdd` and
  `worldRemove`, the only ways in and out of the world).
- **Joining the pairs into groups (union-find) is cheap:** 0.05 to 0.17 ms a tick beyond the walk, for 600 to 1,200
  conductors all touching.
- **Splitting the current by resistance costs 15 times as much,** 1.4 to 3.7 ms a tick, solved to a residual of 1e-9 by
  conjugate gradients. It is affordable only when solved again just where the graph changed: never in a pile that has
  settled, nearly every other tick in one that is falling.
- **It repeats:** the groups and the current came out the same to the bit for one world passed twice
  (`repeats()`). Everything is float64 arithmetic in a fixed order (the engine's contact order, the lower root winning
  in union-find), which JavaScript does the same on every device: no `Math.sin`, no fused multiply-add, no random
  numbers.
- **On the phone (not measured: reasoned).** The game's script ran 7 to 10 times slower there than on this PC at the
  phone baseline, and plain loops of stores into typed arrays up to 150 times slower (N2). So a live pile of 600
  conductors would cost about 1 to 2 ms a tick for its groups, 14 ms or more for a split by resistance. The groups are
  affordable while a circuit is live. A split solved every tick is not.

### A. Live on touch

A source makes everything that conducts and touches it, directly or through other conductors, live. Live things do
what live things do: a lamp lights, a motor turns, an electromagnet pulls.

- **What the player sees:** touch a battery with a metal stroke and the stroke is live; anything metal touching it is
  live too. A lamp lights when it touches anything live.
- **Puzzles:** bring power across a gap with a bridge of metal, a falling piece, a pool of water; keep insulators
  between things. There is no loop and no short circuit, so nothing heats: a wire is either live or not.
- **Cost:** one walk and union-find a tick while a source exists (the table's "Walk and groups").
- **Same on every run:** yes.
- It needs a battery with one pole, which isn't what a battery is. It fits the zap tool better (below).

### B. A closed loop between two poles, no resistance maths (recommended)

A battery has a + end and a − end. Current flows when conductors join the two ends outside the battery. Each touching
pair is "joined" or not; no numbers are solved.

- **A loop through a device** (a lamp, a motor, an electromagnet) powers that device. A device has two ends like the
  battery, and it is powered when its two ends are joined to the battery's two ends.
- **A loop with no device in it is a short circuit.** Every conductor on it heats, thin metal fastest. A thin metal
  stroke heats to glowing in a second and blows like a fuse (it melts through and the loop opens). Paper, gunpowder,
  TNT and gas next to a hot wire light by the heat rules they have today.
- **The loop carries what its weakest part carries.** The strength of a loop is the least `conducts` along its best
  path (the most it can carry). That is a union-find that joins the pairs strongest first and notes the strength at
  which the poles first meet. Conductances come in a handful of values (1, 0.3, 0.1, 0.05, 0.02, and wetness), so this is
  a few union-finds at most, not a sort. A loop through water glows a lamp dimly and heats almost nothing; a loop
  through acid does more; a bare metal loop is the full strength.
- **What the player sees:** a battery, wires, a lamp that lights when the loop is closed and goes out when a ball
  knocks a wire away; a bare loop that glows red and snaps; a spark where a live loop breaks.
- **Puzzles:** close the loop to light a lamp or start a motor; a ball that rolls onto two contacts is a switch, which
  suits a physics sandbox; a fuse that blows and drops what it held; a short that lights a fuse to TNT; water as a
  weak conductor; keeping a wire from being shorted.
- **Cost:** two union-finds a tick while a battery exists: one over all conductors (is the loop closed, and through
  what) and one with the devices left out (is there a short). With the weakest part, a few more over the same pairs. On
  this PC that is about 0.1 to 0.4 ms a tick in a live pile of 600 to 1,200 conductors, nothing without a battery.
- **Same on every run:** yes, as above.
- **Not exact:** a metal piece that only touches the loop at one end (a dead end) is in the loop's group and heats as
  if current went through it. Finding only the conductors on a path from + to − (the blocks between the poles, Tarjan's
  biconnected components) is a later refinement, about two or three times the cost of a union-find.

### C. Current split by resistance

Each conductor a resistance, each loop solved (Kirchhoff): current, voltage and heat (I²R) everywhere.

- **What the player sees:** two lamps in series glow dimmer than one; a thick wire stays cool where a thin one burns;
  current shares itself between paths.
- **Puzzles:** the same as B and finer ones: series and parallel, voltage across a part. Few of them read in a sandbox
  where things fall over.
- **Cost:** 15 times B's, measured: 1.4 to 3.7 ms a tick on this PC for 600 to 1,200 conductors, 14 ms or more on the
  phone. Only possible solved again on change, with the last solution reused as the start (fewer iterations), and a
  cap on the size of a group.
- **Same on every run:** yes if the solve stops after a fixed number of iterations (a tolerance on a residual stops
  after a different number of steps when the last bits differ, which they don't across devices in JavaScript, but a fixed
  count is the safer rule).

**Recommendation: B.** It gives the two behaviours that make electricity worth having in this game, powering things and
heating wires, with the puzzles of switches and fuses, at the cost of union-finds. C is a later upgrade if the user
wants series and parallel. A is a subset of B (one pole), and survives as the zap tool.

## Sources

| Source | What it is | Needs from the framework | Work |
|---|---|---|---|
| **Battery** | A toy body like the magnet: a box with a + end and a − end, a strength setting, fixed or loose. It never runs flat in the first version | `meta.battery` carried on load (`state.js`); a count kept by `worldAdd`/`worldRemove`; the tool's six places; which end a contact is on (`contact.point`, read only for the battery's contacts; for a fixed pair, the nearer end) | Small to medium: a tool and a body, as the magnet was |
| **Zap tool** (lightning) | Click: a bolt from above to the conductor or ground under the pointer. A one-off: everything joined to what it strikes takes a jolt of heat, sparks fly from its ends, fuel lights, TNT goes off | One union-find at the click; `addHeatAt`; `sparkBurst`. No state of its own, no cost between clicks | Small. It could be the whole first version if the user wants electricity without circuits |
| **Generator** | A wheel on a pin joint that makes power while it turns (a water wheel, a crank, a car's axle), as strong as it is fast | A device that is a source; its speed read from Box2D each tick; a strength that varies, which B can take as the loop's strength | Medium, after B |

## Effects

| Effect | What it does | Needs from the framework | Work |
|---|---|---|---|
| **Wires heating** | Conductors on a short circuit heat each tick by the loop's strength, thin ones fastest (by the body's thickness, `heat.js`) | `addHeatAt` over the body (or its cells). The heat is `heat`, which Rewind, glow and fire already treat. No new state | Small |
| **A fuse blowing** | A thin metal piece (up to about 6 px thick) on a live loop that reaches its `blowsAt` heat melts through: it breaks at its hottest cell with a puff and sparks, or goes if it is small | A property `blowsAt` (metal: about 1, 1,000 °C); the break through the fracture or melt code the cells already have; sparks | Medium |
| **Sparks where a loop breaks** | When a contact that carried current ends, a spark at the point of the break (a hot spark from `sparks.js`). It lights paper, gunpowder and oil where it lands | The contact's end, read from Box2D's end events while a battery exists; `sparks.js`'s `make()` (private today: exported for it) or `sparkBurst`; `physicsRandom` | Small |
| **An arc across a gap** | A live end close to another conductor at the other pole jumps the gap | A distance test between live ends and nearby conductors each tick: a new walk | Medium; later |
| **Gunpowder, TNT, gas** | Through heat and sparks, by the rules they have | Nothing new | None |
| **Water carrying current** | Water and acid join a loop at their `conducts`; wet wood by its water | Read `conducts` and `wet` | In the pass |
| **Water splitting** (electrolysis) | Where a loop runs through water or acid, hydrogen bubbles off at the poles and pops near a spark | A row in `pairs.js`-like terms (water under current) or an effect in the electricity pass; `emitGas('hydrogen')` within its cap | Medium; later |
| **Lamps** | A toy body that glows while powered, brighter with a stronger loop. It warms what it touches, as a bulb does, much less than a short | `meta.lamp` carried; a derived `power` field for the drawing; optionally a little heat | Small to medium |
| **Motors** | A pin joint with `electric: true` turns only while powered, as fast as the loop is strong | The joint as a device: its two bodies are its ends | Medium |
| **Electromagnets** | A magnet with `electric: true` pulls only while powered | The magnet's two ends as a device; its strength scaled by the loop's | Small, after lamps |
| **Sound** | A hum while a loop is closed (louder with more current), a crackle at a spark, a snap when a fuse blows | Oscillators (no `Math.random`), measured from the electricity pass a few times a second, as `fire-sound.js` is | Small |

## How it sits in the framework

- **`schema.js`:** `conducts` (built). Later, as each effect is built: `blowsAt` (heat at which a thin live piece of it
  melts through: metal). Devices and the battery are toys (`customMeta` keys), not kinds: a lamp is made of metal and
  glass but behaves as one thing.
- **`state.js`:**
  - `battery`, `lamp` (and later `electric` on magnets and joints): what the toy is, `load: 'carried'`, never reset by
    Retry, not runtime.
  - `power` (per body, a number, 0 when off): how strong the loop through it is this tick, for the drawing, the sound
    and the level AI. Rewind `material: 'number'` (kept, so a restore puts the lamp's glow back exactly; the
    material snapshot keeps a row only where it isn't 0), `save: 'runtime'`, Retry 0. Electricity's lab fingerprint
    holds it.
  - Nothing else: the heat a current makes is `heat`, a blown fuse is a body taken out (Rewind brings it back with the
    bodies), sparks in flight are not kept by Rewind today (a gap stage 2 listed) and stay so.
- **`pairs.js`:** no row in the first version. Conducting is not a rule for two kinds meeting (every pair of
  conductors conducts, by their properties), and the pair table runs one rule per contact. Electrolysis, when built,
  is the first row of a new column (what happens where two kinds meet under current).
- **`products.js`:** sparks share `BUDGETS.sparks`; hydrogen from water splitting would share the gas cap. No new
  budget in the first version.
- **The pass: `js/physics/electricity.js`, `stepElectricity()`,** called from the materials tick after the pair pass and
  the heat flows (so the heat a current adds is taken by this tick's threshold loop, which lights things), and only if
  a battery is in the world:
  1. walk the contacts and the joints, and add the fixed pairs from `findStaticLinks`'s list (kept every 15 ticks);
     keep the pairs where both conduct (`conducts`, or water's by `wet`), with their strength, and each battery's or
     device's contacts by which end they touch;
  2. union-find with the batteries and the devices as two nodes each (their ends): is each battery's + joined to its −,
     through which devices, and with the devices left out (a short)?
  3. set `power` on the bodies of each live loop's group and on its devices, heat a short's conductors, blow a fuse that
     is hot enough, and throw sparks where a contact of a live group ended this step.
  It keeps nothing between ticks but `power` on the bodies: the graph is made again each tick from the contacts, so it
  follows bodies that move, break (pieces have the same kind), burn (wood to charcoal changes `conducts`), melt or get
  wet with no bookkeeping. Bodies a fire or acid removes are simply not in the next tick's contacts.
- **Later, if the phone needs it:** keep the conducting pairs between ticks from Box2D's begin and end events (read in
  `box2d/contacts.js` already) and make the groups again only when the set changes. A settled scene then costs
  nothing. It needs care where conduction changes without a contact event (a body getting wet, wood turning to
  charcoal, a joint made or cut), which is why it is not the first version.
- **`reactionsRunning()`:** true also while a short is heating something or a fuse is blowing (a set kept by the
  pass, empty without a battery, so no level today changes). A lit lamp is not a reaction.

## Looks and sound

- **WebGL (High):** a wire heated by a current glows through the heat look bodies already have. A live conductor gets
  a faint blue-white edge that flickers (a colour added to `changingLook`, drawn by the shader with the others). The lamp's
  glass fills with warm light by its `power`, with a soft halo added as light. Arcs and the break sparks are drawn as
  jagged lines with `'lighter'` next to the laser's beam; their jags come from the drawing's own random numbers,
  seeded per spark, never from the simulation's.
- **The canvas fallback** draws the plain look (agreed for new looks, 2026-12-18): the heat glow it already draws, a
  thin blue line along live conductors, and the lamp as a filled circle that is bright or dark.
- **Low graphics:** no edge flicker, no halo, arcs as one straight line; the lamp lit or dark and wires glowing by
  their heat.
- **Sound:** `js/audio/electric-sound.js`, measured from the pass 8 times a second and scheduled on the audio clock, as
  the fire's sound is: a hum (100 Hz and its overtones) while a loop is closed, louder with the loop's strength; a
  crackle of short chirps at sparks; a snap when a fuse blows. Oscillators only, so it takes nothing from
  `Math.random`.

## Tools, UI and levels

- **Buttons:** a Battery tool (click to place, drag to turn it; its panel: strength, fixed) and a Lamp tool (click to
  place, its panel: fixed), with the toys beside the magnet. Later the Zap tool, and `electric` switches in the magnet's
  panel and on pin joints.
- **Wires** are what the player draws already: a metal stroke, a metal wall, metal shapes. No wire tool.
- **The level editor** builds with the player's tools, so batteries and lamps are saved in a level's scene with nothing
  new. A level that offers them lists `battery` and `lamp` in its `tools`. A new goal, "light every lamp" (`goal.lamps`),
  works as the chimes do: the level's own lamps, lit at the same time for half a second.
- **Saves and share links** keep batteries and lamps (carried keys) and leave `power` out: a loaded circuit is dark
  until its first tick, which lights it again from the contacts.
- **The level AI:** a battery and a lamp are point actions (`FAMILY`), and a run is still running while a short heats.
  Its harness needs nothing else.

## Checks

- **`js/dev/eleclab.js` (built: scaffolding and the prototype).** Its scenes are built with the fire lab's harness
  (`firelab.addScenes`), seeded and stepped the same way. `takeBaseline()`, `saveBaseline()` and `check()` work on
  `dev/lab/elecbaseline.json`, with a fingerprint that adds `power` to the fire lab's. The baseline is taken once the
  first version is built and held from then on. Scenes for the first version:
  - a battery, a metal loop and a lamp: the lamp lit; the same loop opened by a ball knocking a wire away;
  - a bare loop of thin metal (a short): it glows and blows; a short touching a paper fuse to TNT;
  - a loop through a pool of water, and through acid (weak);
  - a switch: a metal ball rolls down a ramp onto two contacts and closes the loop;
  - a fixed battery against a fixed wire (the fixed pairs), and a welded wire (joints);
  - a wooden spacer that burns through, leaving charcoal between two wires;
  - two batteries, one loop through both;
  - the prototype's piles with a battery at one end, for speed.
- **`rewindlab`:** `rw.check(el.names())`: nothing new not restored (`power` is kept with the material group).
- **`mattercheck`:** `conducts` on every kind is already required by the registry's start-up check (it caught molten
  glass when the property was added). `blowsAt`'s kinds checked the same way when it comes.
- **Speed:** the four Benchmarks timed old and new in turns in one tab (they hold no battery: the pass must not run);
  `elec-metal-pile` with a battery, settled and falling; and on the phone.
- **By hand:** placing a battery and a lamp with the real tools, wires drawn with the pointer, Rewind and Retry with a
  live circuit, save and load, Low and High, the canvas fallback (`setSceneRenderer('canvas')`), a lost context.

## The recommended first version

**B, with a battery, lamps, hot wires, fuses and break sparks:**

1. The pass (`js/physics/electricity.js`): contacts, joints and fixed pairs; the loop test, the short test and the
   loop's strength; `power` on the bodies. Nothing runs without a battery.
2. The battery and the lamp: tools, bodies, saves, their drawing (WebGL and the plain fallback).
3. Shorts heat their wires; thin metal blows (`blowsAt`); sparks where a live contact breaks.
4. The hum, crackle and snap.
5. `reactionsRunning()` counts a short that is heating; the electricity lab's scenes and baseline; README and
   `CLAUDE.md`.

Each part ends with the checks above and a local commit.

**After it, in the order they build on each other:** the Zap tool; electromagnets and motors (devices that move things);
"light every lamp" levels and the level AI's actions; water splitting into hydrogen; arcs across gaps; generators; the
exact path through a loop (no heat in dead ends); keeping the graph between ticks if the phone needs it; current split
by resistance (C) if wanted.

## Questions for the user

1. **The model:** a closed loop between two poles (B, recommended), live on touch (A), or current split by resistance
   (C, with series and parallel, at about 15 times the cost)? Or no circuits at all: only a Zap tool?
2. **Where electricity comes from first:** a battery (recommended), the Zap tool, a generator turned by motion, or
   more than one?
3. **What it does first:** lamps and hot wires with fuses (recommended), or motors and electromagnets that move things?
4. **Where it appears first:** the sandbox only, or levels too (a "light every lamp" goal)?
5. **Does water conduct?** As planned, a pool is a weak wire (a lamp glows dimly through it). Or should water only
   conduct when it is dirty (acid), so pools stay safe?
6. **Should a rope of metal beads conduct?** Today a rope's beads have no material, so ropes never carry current.
7. **Publishing:** push each checked part (it goes live at doodlefall.github.io), or hold it on this PC until the user
   has tried it?

## Built so far (2026-12-18)

- **`conducts` on every kind** (`781d41c`): the values in the table above, required on every solid, plain body and drop.
  Nothing reads it. `mattercheck` `[]` (in the page and under Node); `namechecks` 63, as before.
- **`js/dev/eleclab.js`** (`781d41c`): the scenes `elec-metal-pile`, `elec-metal-pile-big`, `elec-mixed-pile`,
  `elec-water`, `elec-cold`; `measure()`, `measureAll()`, `repeats()` (the prototype above); `takeBaseline()`,
  `saveBaseline()`, `check()` for the lab's own baseline (none taken yet: its scenes have no electricity to fix).
  `js/dev/firelab.js` gained `addScenes()` and `kit` so another lab can use its harness; its own scenes, `scenes()` and
  `check()` are unchanged.
- **Checks** in a freshly loaded page with no failed modules: `holelab` `check()` and `checkLevels()`, `firelab`
  `check()`, `checkSolutions()`, `mattercheck` `check()`: all `[]` (79 s).
- **Not measured:** the prototype on the phone; the joint walk with conducting joints (Ropes' links are plain).

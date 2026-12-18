# Liquid / sand dispensers: finishing them

A plan, 2026-12-18, for the dispenser work that is in the working tree but not committed: `js/toys/dispensers.js`
and its hooks in the pointer, the loop, the toolbar and its panel, render/workshop.js, serialize, rewind, blast,
swap and the level editor's tool list.

**Where it stands:** stages 1, 2 and 3 are built (2026-12-18), the sound too. The open questions are still open.

## Where it stands

What works (checked in the browser with five dispensers, 210 steps):

- Drag to place one, nozzle along the drag; a click pours straight down. Kaleidoscope copies work.
- It pours the chosen kind at the set rate and drop size until its capacity is used up. The drops are ordinary
  fluid drops marked `derived`, so a level's Retry clears them, Rewind takes them back and the tank's level is
  rewound with them (`dispenserSnapshot`).
- It is a body: saved, undone, erased and moved like a fan. Blasts and the cutting tools leave it alone.
- `physicsRandom` is only drawn from when a dispenser exists, so the lab baselines can't move.

What is missing or wrong:

1. **Select tool, panel.** A selected dispenser shows the plain body panel: material, bounce, friction, weight,
   colour. Nothing changes what it pours, its rate, drop size or capacity, and a material chip turns it into wood
   that then burns, while it still draws as a dispenser.
2. **Select tool, mirror.** `flipBody` sets the angle to `-a`. The nozzle points along the body's x axis, so a
   dispenser pouring down (a = 90°) pours *up* after a left-right flip. The mirror of direction `a` is `π - a`.
   Fans have the same bug. (Magnets don't: a horseshoe is the same either side of its own y axis, so `-a` is
   right for it.)
3. **Select tool, scale.** `scaleBodies` scales the rectangle, but `drawDispenser` draws a fixed 32×34 tank, and the
   drops spawn at a fixed offset. A scaled dispenser draws small inside its own, bigger outline. Fans and magnets
   again the same.
4. **Level editor.** A level fixes the player's tool settings through `TOOL_SETTINGS` in `js/editor/level.js` (the
   inspector is hidden in levels), and there are no dispenser keys there. A level that allows the dispenser always
   gives the player 15 drops/s of water, 120 drops. The level brief (`challenge.js`, the "Liquid: N drops a pour"
   line) says nothing about it either.
5. **Level AI.** `FAMILY` in `js/challenges/solutions.js` has no `dispenser`, so a saved solution can't place one
   and the solver can't try one.
6. **Refill on every play.** `setGravityState(true)` refills every tank. In the sandbox, turning gravity off to
   draw and on again refills them; in a level that may be a way round the capacity (see the questions).
7. **Acid and lava eat a loose dispenser** (it has no material and isn't fixed). Its own acid lands next to it, so a
   loose acid dispenser dissolves itself.
8. **Looks.** At game scale the tank is a 32 px jar, hard to read. The level window fills along the nozzle axis, so
   on a dispenser pouring down the "liquid" hangs from the top of the tank. The stream is a dotted line of separate
   drops, not a pour. `drawDispenser` also paints four fake drops at the nozzle on a timer, which double up the real
   ones. Nothing shows that it is empty, apart from the window.
9. **Saved `remaining`.** A save or a copy keeps how much was left, so a level saved half-way pours less, and a
   pasted copy comes out half empty.

## Stage 1: correct and editable (Select tool)

- **One dispenser panel, two places.** Move the dispenser controls out of `index.html` into
  `js/ui/dispenser-panel.js`, built the way `js/ui/hole-panel.js` builds the hole controls: one
  `makeDispenserControls(container, source)` used by the tool's options panel (source: `state.dispenser*`) and by
  the Select panel (source: the selected dispensers, each change one undo step through `beginEdit`/`endEdit`).
  Kind chips, Volume, Rate, Capacity, Fixed, and for a selection a live tank bar (`remaining / capacity`) and a
  **Refill** button.
- **Select panel.** When everything selected is a dispenser, show that panel instead of material and colour (as a
  selected hole replaces the body panel). With dispensers among other things, the material chips and colour leave
  the dispensers alone, and the panel shows "mixed" for their settings. A `toyKind(b)` helper (magnet, fan,
  dispenser) keeps the checks in one place, and `setMaterial`/`setColor` skip toys.
- **Mirror.** In `flipBody`, a body whose look points along its x axis (dispenser, fan) gets `π - a`
  instead of `-a`. Top to bottom is that plus the half turn already there, so it comes out right too.
- **Scale.** `meta.dispenser.size` (1 when placed), multiplied by the scale. `drawDispenser`, the nozzle offset and
  the drop spread use `size`; capacity and drop volume don't change. Fans and magnets get the same field, since the
  fix is the same few lines.
- **Saves and copies come out full.** `serializeBody` writes `remaining = capacity` and `carry = 0`, so a save, a
  level and a paste all start with a full tank.
- **Acid-proof** (`meta.acidProof = true` when made, and on load through the carried-over keys). Lava still heats
  it as it heats a wall.

**As built:** `js/ui/dispenser-panel.js` (`makeDispenserControls`, `dispenserSettingsSource`, which stage 2's
editor row can use as the hole controls' `settingsSource` is used), `setDispenserField`, `refillDispenser`,
`DISPENSER_LIMITS` and `sizeOf` in `toys/dispensers.js`, `toyOf` in `physics/body-props.js`, whose snapshot now
keeps a toy's settings (so a dispenser edit is undone like any other; a capacity put back keeps what was poured).
A fan's wind and a magnet's face follow their size too. Checked: `holelab.check()`, `checkLevels()`,
`firelab.check()` and `checkSolutions()` all `[]`; by hand in the browser, a kind change and its undo, mirror both
ways on a dispenser and a fan, 2× scale drawn and pouring from the scaled nozzle, a save mid-run (full) against the
live tank (part-poured), a capacity raised mid-run, and Wood on a dispenser and a box together (only the box).

## Stage 2: level editor and levels

- **A designer's dispenser.** A level is a saved scene, so a dispenser placed in the editor is already kept and
  locked (`levelLocked`) like any piece. Check that it starts full, pours on Play, refills on Retry, and that the
  player's Select and Eraser can't touch it (the existing `levelLocked` rules). With stage 1 the designer picks its
  kind, rate and capacity from the Select panel in the editor.
- **The player's dispenser.** New `TOOL_SETTINGS` keys in `js/editor/level.js`: `dispenserKind` (from the seven the
  tool offers), `dispenserRate` (1 to 60), `dispenserCapacity` (10 to 500), `dispenserVolume` (0.5 to 2.5), each kept
  only when it differs from the default, as `keepToolSetting` does for the Liquid tool. A row for them in the editor's
  tools modal, next to Liquid. `LEVEL_TOOL_DEFAULTS` already has the keys.
- **The level's brief** names what the player's dispenser pours and holds, like the Liquid line ("Dispenser: lava,
  60 drops").
- **Level AI.** `FAMILY.dispenser = 'fan'` (a point and an angle, the same as a fan) in `solutions.js`, and the solver
  and templates may pick it. `checkSolutions()` stays `[]`, and one generated level with a dispenser ("fill the cup",
  "put the fire out") proves it end to end.

**As built:** `TOOL_SETTINGS` in `editor/level.js` has the four keys, within `DISPENSER_LIMITS`;
`PLAIN_DISPENSER_SETTINGS` in `toys/dispensers.js` is what a level hands out unless it says otherwise. The editor's
Settings has a folding "The player's dispenser" section with the shared controls (open when the level sets any of
them, shown only while the level allows the tool); only what differs from plain is kept. The brief adds
"Dispenser: lava, 120 drops at 40/s." when the level lists the tool. A designer's dispenser needed nothing new:
checked in a played level that it starts full, pours on Go, and comes back full with its drops gone on Retry, as the
player's does. The level AI: see its doc (the dispenser plays as a fan does; a new nudge template that it solves).
Checked: holelab `check()` and `checkLevels()`, `firelab.check()` and `checkSolutions()` all `[]`.

## Stage 3: looks and effects

All of it in `drawDispenser` and `drawDispenserGhost` (render/workshop.js) unless a line says otherwise; colours come
from `liquid-looks.js`, so a tank's liquid matches the puddle it makes.

- **A bigger, clearer tank**: 40×46 by default. A glass body with a dark rim, a bolt-on cap and a metal nozzle cone
  in place of the flat outlined box. The kind shows as the liquid inside, so no emoji.
- **Liquid that stays level.** The fill is drawn in world space, clipped to the tank: its surface stays flat
  whichever way the tank points, with a meniscus highlight. It **sloshes**: a damped spring on the surface's tilt,
  pushed by the body's turning and sideways speed, so a tank on a car or a knocked loose tank wobbles. The level
  falls smoothly as drops leave (drawn from `remaining + carry`).
- **By kind:** bubbles rising in water and acid, slow ones in oil; lava glowing through the glass, with the glow pass
  `liquid-looks.js` already has; sand, ash and gunpowder drawn as a grainy heap with a sloped top, not a liquid
  surface.
- **A pour, not a dotted line.** Liquids leave from the nozzle's mouth, not from half the tank's height, so they
  read as one jet, and the push grows with the rate. A short **pour ribbon** joins the mouth to the newest few
  drops (the dispenser keeps a small ring of its last drops): a tapered stroke in the liquid's colour, fading out
  within about 60 px, in both the WebGL and canvas liquid renderers so it merges with the drops. Grains (sand, ash,
  gunpowder) get no ribbon but a thin trickle and a small puff of dust where they leave. The four fake timer drops
  go.
- **Valve and states.** A small valve wheel on the cap turns while it pours. When it runs dry the last drops
  slow to a drip, the glass goes dark and a faint "empty" mark shows. On Refill, Reset Pose or Retry the level
  rises back up over about half a second.
- **Aiming ghost.** While dragging, a dotted arc shows where the stream will go (the nozzle's speed under the
  current gravity, until it leaves the screen or hits the ground line), so placing one in a level is a matter of
  aim, not trial.
- **Sound (optional):** a quiet trickle while pouring, pitched by kind and rate, through `audio.js`, off when the
  chimes are muted.
- **Speed:** a cap on live dispenser drops in the whole world (about 1500): above it, dispensers wait. A dispenser
  scene in `js/dev/bench.js`, timed before and after the ribbon; the canvas fallback checked with
  `setLiquidRenderer('canvas')`.

**As built:** in `render/dispensers.js` (out of `workshop.js`). The tank is 40×46. The liquid is the glass window
clipped by a level surface found by bisection for the share left, so it lies flat at any angle; the surface leans on
a damped spring from the tank's change of speed (against gravity's pull: a knock is a short hard push) and its
turning. Water, acid and oil bubble, faster while pouring; lava has a crust, embers and a glow round the tank;
sand, ash and gunpowder show grains, with no surface line or slosh. A valve turns while it pours; a light is green,
amber (waiting for physics) or red and blinking (empty, glass dimmed, a few drips for 1.6 s); a refill rises at
1.8 tanks a second. **The pour:** drops leave from the nozzle's mouth in a narrow jet (spread 0.05 rad for liquids,
0.12 for grains), pushed up to 60% harder at 60 a second. `pourGhosts()` gives blobs from the mouth along the newest
10 drops (64 px at most, broken at a 22 px gap) that the liquid renderers draw as drops, so both join them into one
stream; only while pouring, never for grains (they get a dust puff at the mouth). **The ghost's arc** steps a drop
as the game does (air drag, gravity per step); the head of a fast stream goes faster than one drop, because each new
drop is born overlapping the last, so `streamSpeed()` adds up to 40% by how much they overlap. Measured against real
streams for six settings: within 10 px after 55 steps, except small drops shot steeply upward (27 px). **Cap:**
1500 live dispensed drops (`meta.dispensed`), then every dispenser waits.
**Speed** (`bench.js`'s new `dispensers` scene: six pouring, 600 drops): building the blobs 0.02 ms, the six tanks
0.35 ms, liquids on the graphics card 1.4 ms with or without the blobs. The canvas fallback takes 15 to 23 ms there,
as in the old `pour` scene: streams spread over the whole screen. Both renderers look alike. Seen in passing and
fixed since: the canvas fallback drew faint vertical lines down the edge of a glow, from what an earlier group of
drops had left on its reused canvases (`liquids.js` now clears them whole).
**Sound** (`audio/pour-sound.js`, built after): one shared voice set, as the fire's. Liquids: pink noise through a
band-pass that jumps about (the burble), and plinks (a sine sweeping up) at random times; water at 1100 Hz, acid
1500 with a fizz, oil 520, lava 210 with slow low plinks. Grains: a pattering high-passed hiss (sand, gunpowder,
softer ash). Louder with the flow (drops a second by size, half the loudest at 30), the kinds mixed by their share
of it; per-kind gains even them out (measured at the output, one dispenser at 30 a second: 0.02 to 0.03 for most,
lava 0.018, ash 0.013; three at once no louder than one at 60). Silent when sound is off, physics off or paused,
behind a menu or hidden, and once nothing pours. `loop.js` hands it `pouringNow()`: importing the dispensers from the
sound module changed the order modules load in and broke `terrain/build.js`.
**Not done:** a sloped top on a grain heap (it lies flat).

## Testing

- `holelab.check()`, `checkLevels()`, `firelab.check()` and `checkSolutions()` stay `[]` after each stage. Stage 1
  touches `flipBody` and serialize, so holelab matters there.
- A dispenser scene added to holelab's baseline after stage 1, so later changes to the pour show up.
- By hand (none of this is in the lab scenes): place, select, change each setting, undo, redo; mirror both ways and
  scale up and down, then pour; copy and paste a half-empty one; Rewind across the moment it runs dry; a dispenser on
  a car; a level with a designer's dispenser and one that allows the player's, played, retried and saved.

## Order

Stage 1 first, as one commit, because it fixes bugs the Select tool already has (fans and magnets included). Stage 2
as a second commit. Stage 3 in two: the tank (shape, level, slosh, by-kind looks, states) and then the pour (mouth,
ribbon, ghost arc, cap, sound), each checked against the bench scene.

## Beyond the ask

- **Switchable dispensers in levels:** off until something hits a button or a note block, for "start the flow"
  puzzles. A field `startsOff` and a trigger; the same trigger could later switch fans.
- **Mixed tanks:** a dispenser that pours two kinds in turn (water then lava), for steam and stone set pieces.
- **A drain / sink** that eats drops that reach it, so a scene with a dispenser can run forever without filling up.

## Open questions

1. **When does a tank refill?** Today: every time physics turns on. Proposed: on Reset Pose, a level's Retry and the
   panel's Refill button only, so turning gravity off to draw and back on carries on where it was.
2. **Unlimited capacity?** A setting past 500 meaning "never runs dry" (sandbox only, capped by the drop limit), or
   always a capacity. Proposed: an ∞ at the end of the slider in the sandbox.
3. **Fans and magnets** get the mirror and scale fixes in the same commit (proposed), or separately?

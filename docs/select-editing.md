# Select tool: copy, cut, paste, rotate, mirror

A plan, 2026-12-14, accepted the same day with two additions: a visual rotation UI (stage 2) and resizing (stage
3, which pushes mirror to stage 4). Nothing here is built yet, except the pour/spray undo fix noted under Stage 0.

**Where it stands:** all five stages are built: moves are undo steps, `serializeParts` / `addParts`, the clipboard
(`js/tools/clipboard.js`), turning with the frame's handle, Q/E and the panel, scaling with the frame's corners and
the panel's Size (`js/tools/select-frame.js`), and mirroring with F, Shift+F and the panel (`js/physics/transform.js`
does the moving, turning, scaling and flipping). Mirroring makes a body's cell grid even again (it keeps its mean heat
and its fire as a whole), and acid's record of a worn outline is made again from the flipped one.

## What the Select tool does today

`js/tools/select.js` and `js/ui/select-panel.js`: click, shift-click and box select (a jelly goes whole, a click on a
drop takes its puddle), drag to move the selection, Delete, Ctrl+A, and the panel's material, fixed, bounce,
friction, weight and colour (each change one undo step). A black or white hole can be selected on its own and
moved and changed.

Gaps found while reading it:

- **Moving a selection is not an undo step.** `selectPointerUp` in `move` mode saves the scene but pushes nothing
  to `actionHistory`, so Ctrl+Z after a move undoes whatever came before it.
- The selection is drawn as one dashed box per object, so the group has no bounds or handles to grab.
- On touch there is no way to reach anything that only has a key (select all, and everything below).

## The idea that carries all of it

Copy, paste and duplicate all need "a piece of a scene": some bodies with their joints, jellies, rockets and the
holes riding on them. `js/scene/serialize.js` already writes and reads exactly that, but only for the whole scene:
`deserializeScene` starts with `clearCanvas`. So stage 0 splits it in two:

- `serializeParts(bodies)`: the bodies' records (as `serializeBody` writes them), the joints with both ends among
  them or one end pinned to the world, their jellies and thrusters, and holes anchored to them, with indices into
  that list. `serializeScene` becomes `serializeParts(all bodies)` plus floor, free holes and portals.
- `addParts(data, { dx, dy })`: the body-building half of `deserializeScene`, without clearing, returning what it
  made: `{ bodies, constraints, jellyGroups, thrusters, attractors }`. `deserializeScene` becomes
  `clearCanvas` + `addParts`.

The undo entry for a paste is then what `addParts` returned, and `undoLastAction`/`redoLastAction` in
`js/scene/editing.js` already undo and redo `{ bodies, constraints, jellyGroups, thrusters }` (only a plural
`attractors` needs adding).

Rotating and mirroring are done **in place**: the same bodies, so their joints, rockets, holes, fire and cells
stay attached. Everything a body keeps about its shape is in its own frame, unturned, about its centre of mass
(outline, `localPoints`, `rough`, acid pits, char, the cell grid), so turning a body turns all of that with it for
free. Mirroring has to flip that data; see Stage 4.

## Stage 0: groundwork

1. **Pour and spray are one undo step each.** *Done:* `spawnFluidParticles` and every spray burst pushed their own
   entry per pointer move, so Undo took a pour away a few drops at a time. The pointer now notes the history's
   length when a pour or spray starts (`state.dragHistoryFrom`), and on release `joinActionsSince`
   (`js/scene/editing.js`) joins what that drag added into one entry. It joins only plain additions, so anything
   else in between is left alone. Checked in the browser: one pour of 93 drops is one entry, and Undo and Redo each
   take the whole drag.
2. **Moves become undo steps.** A new entry kind, `{ transform: [{ body, before, after }], holes: [...] }`, where
   a pose is `{ x, y, angle }`. The same kind serves rotating and nudging later. A drag is one step, from the
   first move to the release, like the sliders.
3. **`serializeParts` / `addParts`** as above. A paste needs fresh identities: new non-colliding group ids for
   ropes and cars (`Body.nextGroup(true)`; otherwise a copied rope passes through the original), a new `car` id,
   new portal ids. Loading must not change at all: `holelab.check()` and `checkLevels()` must stay `[]`.
4. **Selection bounds**: one box round the whole selection (drawn faint behind the per-object boxes), its centre
   being the pivot for rotate and mirror, and the place for the handles.

## Stage 1: copy, cut, paste, duplicate

- **Ctrl+C**: `serializeParts(selection)` plus the selection's centre, kept in memory and in localStorage
  (`gravity_sketch_clipboard_v1`), so it survives a reload and goes between the sandbox, the level editor and
  My Levels.
- **Ctrl+X**: copy, then `removeBodies` (already one undo step).
- **Ctrl+V**: `addParts` with the copy's centre at the pointer, or, when the pointer is off the canvas, where it
  was copied from plus 24 px (another 24 px for each paste in a row). What is pasted becomes the selection, so the
  next drag moves it. It is one undo step.
- **Ctrl+D**: duplicate. Paste the selection 24 px down and right without touching the clipboard.
- **Alt-drag**: drag a copy away and leave the original where it was (as in drawing programs).
- A selected hole copies and pastes too (`wellToSave` / `wellFromSave`).
- Panel buttons for Copy, Cut, Paste and Duplicate, for touch and for finding them.

A copy is what a save keeps: shape (worn, burnt and cut outlines included), material, tuned bounce, grip and
weight. Fire, heat, wetness and melting are left behind, as `serializeBody` already drops them. That is the
default proposed; see the questions below.

## Stage 2: rotate

- Pivot: the selection's centre (one object: its centre of mass).
- Each body: its position turned about the pivot, `angle += φ`, speed and spin zeroed, then woken, with the pose
  recorded (`recordPoseSnapshot`).
- Joints: `pointA`/`pointB` are offsets turned with their body (`js/physics/box2d/joints.js` turns them after each
  step from the anchors in the body's own frame), so they are turned at once by φ. An end pinned to the world
  turns about the pivot when its body is selected (a pinned pendulum turns as a whole). Joints to bodies outside
  the selection stretch, as they do on a move today.
- Holes riding on a selected body: their `anchorX`/`anchorY` are unturned offsets, so turn them, along with
  `x`, `y` and `jetAngle`.
- Drops and jelly beads: only their positions turn.
- Inputs: **Q / E** turn 15° (Shift: 90°). Panel buttons ⟲90° and ⟳90°, and the angle of a single object as a
  number to type.
- **The rotation UI on the canvas** (accepted addition):
  - The selection gets one box round all of it, turned with a single selected object, so the box hugs a turned
    plank instead of growing round it. A round **rotate handle** sits on a short stem above the box's top edge,
    and the cursor turns into a rotate cursor over it. The handle is at least 24 px across on touch.
  - While turning, the pivot shows as a small cross, a faint arc sweeps from where the drag started to where it is
    now, and a label by the pointer reads the turn so far (`+35°`). For a single object it reads its angle as
    well (`35° (was 0°)`).
  - Free turning by default. **Shift** snaps to 15°. A single object also snaps softly (within 3°) to 0°, 90°,
    180° and 270°, so it is easy to set straight again.
  - The objects turn live as the handle moves, standing still (speed and spin zeroed each move, as a move does).
    The whole drag is one undo step.
  - The pivot is always the selection's centre. Letting the pivot cross be dragged elsewhere could come later.
- Undo: the `transform` entry from stage 0. A handle drag is one step.

## Stage 3: resize (accepted addition)

- **Handles**: a square handle on each corner of the selection's box. Dragging one scales the selection evenly
  about the opposite corner (with **Alt**, about the centre). A label by the pointer reads the scale and the new
  size (`×1.25 · 180×64 px`), and **Shift** snaps to 10% steps. The panel has a size field (`100%`) to type into.
- Only even scaling, not stretching along one side: a circle stays a circle and a turned object keeps its shape.
  Stretching could come later for single unturned boxes.
- Limits: 0.2× to 5× per drag, and no object goes below what its tool could draw (about 6 px across) or above the
  world.
- What scales, in place, about the pivot:
  - positions;
  - outlines (`Body.scale`, which makes `compat.js` rebuild the Box2D body);
  - a stroke's `localPoints` and `thickness`;
  - `circleRadius` and `meta.radius`, a primitive's `width`/`height`, a star's radius;
  - `hull`, `rough`, acid's `pits`, `etchRough` and `cutOutline`, and char's `faceChar`.
- The cell grid is made uniform again and keeps its mean heat; fire on a cell grid goes with it. Density stays,
  so a bigger thing is heavier, as a bigger drawn thing is.
- Joints: their anchors and `length` scale. Thrusters: `localPos` scales. Holes riding on a body: their offsets
  scale (the hole itself keeps its size). Jellies: node positions and link lengths scale, and the rest area is
  worked out again. Drops: their positions spread or gather, but each drop keeps its size. Cars scale whole,
  their wheels included.
- Undo: the entry keeps the factor and the pivot, and undo scales by its inverse. If rounding makes that drift,
  keep `serializeParts` of the selection from before instead and rebuild from it.

## Stage 4: mirror

- **F** flips left to right, **Shift+F** top to bottom; panel buttons for both. Top to bottom is left to right
  followed by a 180° turn, so only one flip needs writing.
- The maths, flipping about the vertical line through the pivot: `x' = 2·px − x`, `angle' = −angle`, and every
  point kept in a body's own frame has its x negated, with polygons put back in their winding order.
- Shapes that are mirror-symmetric only change their angle: circle, rectangle, square, the regular polygons and
  the star (`angle' = 2α − angle`, α being the shape's axis of symmetry). Strokes, hulls and worn or cut pieces
  are given new outlines in place with `Body.setParts` / `Body.setVertices`. `compat.js` then rebuilds the Box2D
  body, the same way acid etching (`etch-shape.js`) reshapes bodies.
- Data in the body's own frame to flip: `localPoints`, `hull`, `rough`, acid's `pits`, `etchRough` and
  `cutOutline`, char's `faceChar`, and the cell grid (flip its columns; to begin with, it could be made uniform
  again, keeping its mean heat).
- Joints: their anchors in each body's frame have x negated, and the joint is rebuilt. Thrusters: `localPos.x`
  and `localDir.x` negated. Holes riding on a body: `anchorX` negated, `jetAngle → 180° − jetAngle`.
- Cars: `carLook.facing` already says which way a car points (`js/tools/car.js`, `js/render/cars.js`), so
  flipping a car flips `facing`, `motorSpeed` on an automatic drive, and its exhaust thruster's direction.
- Undo: a mirror undoes itself, so the entry is `{ mirror: { bodies, pivot, vertical } }`, and undo applies the
  same flip again.
- Fallback for any kind that proves too fiddly in place: rebuild it through `serializeParts` → flip the record →
  `addParts`, and swap the new bodies for the old. Undo for that is `{ bodies: new, deleted: old }`, which
  `editing.js` already handles. The cost is that the rebuilt body loses its fire and heat.

## Suggestions beyond the ask

In the order I'd do them:

1. **Undoable moves** (stage 0). It is a bug more than a feature.
2. **Arrow-key nudge**: 1 px, or 10 px with Shift. The arrows drive cars, so they nudge only while the Select tool
   has something selected.
3. **Stamps**: save the selection under a name and place it again from a small library. It is the clipboard
   format with a name, kept in localStorage, and it gives the level editor reusable contraptions.
4. **Align and distribute** (left, centre, top; even spacing), mostly for the level editor.
5. **Group**: selected objects that select together afterwards, as a jelly does. It is a select-time grouping
   only, not a weld (the Welder already joins things).
6. **Lasso select** next to the box, for picking things out of a heap.
7. **Select similar**: everything of the selected object's material or kind ("all the TNT").
8. **Touch**: a long press on the selection opens a small menu (copy, paste, duplicate, rotate, flip, delete),
   and two fingers turn it.

## Rules for levels

- Challenge mode: paste and duplicate make pieces, which levels count. The proposal is that paste and duplicate
  are off in a level, while rotate and mirror work on the player's own pieces (never on `levelLocked` ones).
- The level editor: all of it works there. The ball, goal and stars aren't bodies and are left out of copies.

## Testing

- After stage 0, `holelab.check()` and `checkLevels()` give `[]` (loading goes through `addParts` now), and
  `firelab.check()` gives `[]`.
- A small `js/dev/editlab.js` would check the round trips. Copying and pasting at the same place gives the same
  records as the original. Mirroring twice and turning four times by 90° each give the original back, within
  rounding.
- By hand, since none of this is in the lab scenes: copy and paste a rope, a car, a jelly, a rocket, a terrain
  stroke, a burnt piece and a hole, each with undo and redo. Turn a pinned pendulum with the handle, with and
  without Shift. Scale a rope bridge, a jelly and a car up and down, and undo. Mirror a car and drive it.
  Mirror a burning wood block. Paste in the level editor and after a reload.

## Order

Stage 0, then 1, 2, 3 and 4, one commit each. Rotate and resize share the selection box and its handles, so
those are built in stage 2 and stage 3 adds the corner handles. Mirror is the largest, because of all the data
kept in the body's own frame. Stamps (suggestion 3) are a good next step after that.

## Open questions

1. Should a copy be fresh (as a save keeps it: no fire, heat or wet), or as the object is now, burning and all?
   The proposal is fresh.
2. Should paste be off in levels, or should each pasted object cost a piece? The proposal is off.
3. Keys: Ctrl+C/X/V/D, Q/E to rotate, F and Shift+F to flip. None of these are taken now.
   (Taken as proposed, with the plan, on 2026-12-14; the same goes for questions 1, 2 and 4.)
4. Should a paste drop at the pointer and be selected, or float with the pointer until a click? The proposal is to
   drop it at the pointer; floating would be a later addition.

# Material grid: cells inside every body

Status: design agreed 2026-12-13 (answers below); stages 0 and 1 in progress.

## Why

Today a body holds one value of each material quantity: one `heat`, one `burnLeft`, one `wet`, one `melt`, one size
(`shrunk`). So a body heats, lights, chars, soaks and shrinks as a whole. An 830x445 block under lava took 50 s to
light because the lava had to heat all of it; water poured on a hot coal bed boiled off the stones on top. A string
of stopgaps fakes what a finer model would do by itself:

- the thick-body skin (`heat.js` THICK_FROM, SKIN) and burn-back (`burning.js` sizeFor, stepFor);
- corners burning first (chipCorner) and char-crack breaks (fracture.js `checks`);
- the fire front on long things (frontCut, `cutFrom`, burnPin joints);
- ghost logs (`ghost`), crumble thresholds, `selfThick` and FEED_AREA;
- acid wear bins (etch-shape's 8 px `BIN`) and pits (etch.js), kept beside the body's one `melt`.

## Decisions (2026-12-13)

- One rigid body per object for motion, as now (Box2D), with a **grid of material cells** in the body's local frame
  for everything material. Not many small glued bodies: too slow and wobbly for stacks.
- **Every body has a grid**: solids, strokes, static bodies, terrain, drops and grains. Small things have grids of a
  few cells, a drop a grid of one.
- **Every interaction** moves onto cells: fire, heat, water, lava, acid, sand and ash, ice, glass, rubber, fuels,
  TNT and fuses, sparks, blasts, black-hole heat.
- Reactions become **data**: a rule table (the material framework), with code hooks for what is not a simple rule.
- Speed is measured on the user's machine for now (figures below), to be revisited for slower ones.

## The grid

**Cells.** 8 px squares in the body's local frame (unrotated, about its centre of mass, as `rough` and `pits` are
kept now). A cell is in the body if its centre is inside the outline (the mask). Per cell, in typed arrays:

| Field | Type | Meaning |
|---|---|---|
| `mat` | u8 | material index (a body is one material now; per-cell allows mixed bodies later) |
| `state` | u8 | solid, burning, char, ash, gone (and per material: melting, soft, eaten...) |
| `heat` | f32 | as today: 0 room, 1 about 1000 °C |
| `fuel` | f32 | what is left to burn, 1 fresh to 0 spent (replaces burnLeft/burnTotal) |
| `char` | f32 | how charred, 0..1 (drives look and strength) |
| `wet` | f32 | 0 dry, 1 soaked |
| `eaten` | f32 | acid wear, 0..1 (replaces melt, pits, etchShape bins) |
| `cook` | f32 | heat soaked in past the lighting point (per cell, as `cook` now) |
| `strength` | f32 | derived when needed from material, char, wet, heat, eaten |

**Uniform grids cost nothing.** A grid starts *uniform*: one value per field for all its cells, with no arrays. It
splits into **tiles** of 8x8 cells, allocated only where something uneven happens: a contact hotter than the body, a
drop landing, a spark. A tile whose cells even out again (cooled to the body's value, dried) folds back. A cold
scene allocates no tiles, so scenes with no heat should run as fast as now, and give the same motion to the last bit.

**Size cap.** A body over 4,096 cells (about 512x512 px) gets 16 px cells. Terrain gets tiles only along its surface,
where things touch it.

**Body values stay, derived.** `meta.heat`, `burning`, `wet` and so on become aggregates of the cells (heat: the mean,
plus `hottest`; burning: any cell burning). Code not yet moved to cells keeps working on them during the port, and
firelab's fingerprint uses them.

## Each tick

The materials tick (every 2 physics steps, as now) becomes:

1. **Contacts.** For each contacting body pair, deduplicated per pair (a 28-part stroke gives up to 28 shape
   contacts today), take Box2D's manifold points, map each to a cell in each body, and run the contact rules for
   that pair of cells: heat flows between them, water wets or boils, lava heats, acid eats, sand smothers. Points are
   fetched only for pairs where something can happen (a temperature gap, a reactive pair), which keeps the cost of
   the Box2D call down.
2. **Air.** Surface cells (a neighbour outside the mask) touch air unless a contact covers them. They cool, dry and,
   if burning, draw air. Radiant heat from fires lands on the surface cells facing the fire, not on the whole body.
3. **Inside.** Heat spreads cell to cell by the material's `conduct`, only in active tiles, with substeps where the
   material conducts fast (metal). Water soaks in slowly the same way.
4. **Rules.** Each active cell runs its material's rules (below): cook and light, burn and char, melt, dry, set.
5. **Shape.** Cells that are gone (burnt to ash, eaten, melted) are collected. When a body has lost enough (about
   2 cells' area, or every 0.5 s), its outline is rebuilt from the mask (marching squares, simplified, made convex
   with the code bodyFromPolys uses) and the body reshaped in place. Parts no longer joined become new bodies, each
   taking its slice of the grid: crumbling, breaking along burnt-through char and burning back all come from this.
6. **Remains.** What a burnt or eaten cell leaves (ash grains, cinders, slag, steam, smoke, drips of tar or molten
   glass) is spawned from that cell's place, under today's caps.

## The material framework

Reactions move from code branches into a table. A rule says, for a cell of a material:

- **when:** conditions on its own fields and neighbours (heat ≥ ignite and touching air; fuel ≤ 0; wet ≥ 1), or a
  contact with another kind (water, lava, acid, sand, a spark, a blast);
- **does:** changes to its fields (state, heat, fuel, char, wet), a rate, and what it makes (steam, smoke, ash, a
  cinder, a drop of tar);
- **or calls** a hook for what isn't a simple rule: an explosion, a fuse, a balloon popping, glass blowing.

Examples:

| Material | When | Does |
|---|---|---|
| wood | heat ≥ 0.3 and cooked | burning |
| wood, burning | touching air | fuel down, heat up, char up; smoke |
| wood, burning | fuel = 0 | char state: the cell is charcoal |
| charcoal | hot, touching air | glows, fuel down; at 0, ash and gone |
| coal or charcoal, hot | water lands | heat down, wet up, steam; a big step from its neighbours' heat makes stress and cracks |
| ice | heat > 0 | melts: the cell becomes water drops and is gone |
| glass | heat ≥ soft | soft; at melt, molten glass drops |
| any | acid lands | eaten up, acid spent; at 1, gone (slag) |
| rubber, hot | | soft; burning drips tar |
| TNT | a hot cell | fuse lit (hook) |

Drops take part as one-cell bodies under the same rules. Liquids keep their own motion and look: this changes what
they do to bodies, not how they flow.

## Breaking

Each cell has a strength from its material and state (char weakens wood, wet weakens paper, heat softens glass and
metal, acid weakens anything). Where a body breaks (an impact, a load, a stress from quenching), the break runs along
the weakest cells between the edges instead of a drawn pattern. Joints hold through the cell under their anchor: when
that cell burns, melts or is eaten away, the joint lets go.

## Drawing

- **Each body gets a picture of its cells:** heat glow, char, wet darkening, acid wear, frost. It is drawn in the
  body's own frame, kept between frames, and redrawn only where tiles changed. A uniform body draws as now.
- **Flames:** fire.js lays only the burning surface cells into its own grid, not whole bodies.
- **Char cracks:** char.js draws cracks where cells are charred, not over the whole body.
- **Acid:** the etch look reads the `eaten` field.
- **Smoothing:** cells are smoothed when drawn, so the 8 px squares don't show.

## Saving, Rewind, Retry

- **Saves:** uniform grids save their few values. Tiles save quantised and compressed, only when uneven, so saves
  of cold scenes don't grow. Old saves load as uniform grids made from the old body values.
- **Rewind:** snapshots copy only the tiles changed since the last one; unchanged tiles are shared between
  snapshots. Memory is capped (about 64 MB), and the oldest snapshots are dropped first.
- **Retry:** resets every grid to uniform.

## Speed baseline (the user's machine, 2026-12-13)

| Scene | Bodies | ms a step |
|---|---|---|
| bench `pool` / `deepPool` / `threeKinds` | 355 / 1,005 / 909 | 0.38 / 1.15 / 0.96 |
| bench `pour` / `pile` / `terrain` / `holeGround` | 323 / 405 / 257 / 150 | 0.29 / 0.58 / 0.31 / 0.42 |
| firelab `pile-lava` (60 s) | up to 968 | 2.56 |
| firelab `tower` / `campfire` / `size-burn` / `stack` | up to 127 / 60 / 20 / 15 | 0.145 / 0.118 / 0.055 / 0.035 |

**Targets:**
- Scenes with no heat: no measurable change (within 3%).
- Fire scenes: at most 1.5x today's time per step while stages 1-3 land, back to about today's by the end.
- Grid work: under 1 ms a step for the big-block scene (`dev/lab/bigwood.json`).

## Testing

- **Holelab** (motion): scenes with no heat, water or acid must not change at all, from stage 0 on. Every other
  scene gets a new baseline at the stage that changes it, with the reason in the commit.
- **Firelab:** a new baseline per stage. Its fingerprint uses the body aggregates.
- **New lab scenes:**
  - the big block under lava;
  - a beam with one end in a fire;
  - water poured on a glowing coal bed;
  - acid on a big block;
  - ice beside lava;
  - a stroke lit at one end.
  
  Each has an expected outcome written down, like the fire lab's.
- **Debug overlay:** a key (F3) shows each body's cells, coloured by any field.

## Stages

Each stage ends with the checks above, its numbers in this file, and a commit. Nothing is pushed unasked.

0. **Grid with no behaviour change.** Every body gets a uniform grid and mask. Body values are mirrored into it;
   saving, Rewind and Retry carry grids; the debug overlay works. Holelab and firelab must both be `[]`.
1. **Heat in cells.** Contacts, lava, flames, radiant heat and sparks heat the cells they reach; heat spreads inside
   and cools at the surface. Cooking and lighting go per cell: a body lights where it's touched. Heat glow is drawn
   from cells. Removed: the thick-body skin. Done when the big block lights within a few seconds where the lava is,
   and the fire spreads across it.
2. **Burning in cells.** Fuel, char and ash per cell; only cells touching air burn. Flames come from burning
   cells, char from charred ones. Shapes are rebuilt and split. Embers, cinders and ash come from burnt cells.
   Removed: burn-back, shrinkBurning, chipCorner, frontCut and `cutFrom`, the ghost flag, crumble thresholds,
   `selfThick`/FEED_AREA.
3. **Strength.** Breaks follow weak cells, a load snaps charred wood where it's charred, quenching cracks from heat
   steps between cells, and joints let go when their cell goes. Removed: the char-crack pattern and charBlow.
4. **Rule table.** The material framework: contact and cell reactions move into data with hooks, for every
   material and drop kind. The code paths they replace are deleted.
5. **The rest onto cells:**
   - acid (`eaten` replaces melt, pits and etch-shape bins);
   - ice melting;
   - glass softening and melting;
   - rubber softening and tar;
   - wet per cell;
   - TNT lit at a hot spot;
   - metal glowing where it's hot;
   - black-hole heat.
6. **Speed pass and cleanup.** Meet the targets, revisit slower machines, update README and
   fire-and-materials.md.

## Answers (2026-12-13)

1. **Cell size:** start at 8 px, but make it a setting (`setCellSize`), and test every stage at 4, 8 and 16 px:
   how it looks, how fast it is, and whether the outcome changes.
2. **Edges:** rough.
3. **Mixed-material bodies:** yes (suggestions below).
4. **Terrain:** burns, melts and is eaten away like anything else.
5. **Stages 0 and 1:** land together.

### Mixed-material bodies: suggestions

The grid has a material per cell, so one body can be made of several, and each part behaves as its own material.

- **Painting onto a body:** a material brush over an existing body paints its cells. Examples: a stone core inside a
  wooden shell, metal studs, a gunpowder strip along a plank as a built-in fuse.
- **Changing material mid-stroke:** switching material while drawing gives one body with segments of each, such as
  a wooden pole with a metal tip.
- **Mass from the cells:** a body's mass, centre and spin come from its cells' densities. A log with a stone at one
  end tips that way, and as the wood burns away the centre shifts, so a burning body can roll or topple.
- **Shapes that reveal what's inside:**
  - a log with a stone inside: the fire burns the wood off and the stone drops out;
  - ice with a ball frozen in it: the ice melts away;
  - a wooden crate with TNT inside: the fire reaches the core, then it goes off;
  - a glass window set in a wooden frame;
  - a metal-cored beam that survives the fire as a bare bar.
- **Welding:** a joint option that merges two touching bodies into one mixed body.
- **Presets and levels** built on these: "get the stone out" (burn it out, or eat it out with acid), or "the crate
  with a core" (light it from a distance).

## Open questions (answered above)

1. **Cell size:** 8 px, with 16 px for very big bodies. Finer looks better and costs more.
2. **Outlines:** should burnt-away edges look rough (as `rough` does now) or smoothed? The proposal is rough
   but simplified.
3. **Mixed-material bodies:** one body drawn half wood, half stone becomes possible. Is that wanted, as a tool?
4. **Static terrain:** should it burn, melt or be eaten away? It gets heat today but never changes shape except
   by digging.
5. **Stage 0:** it is pure plumbing with nothing to see. Should it land alone or together with stage 1?

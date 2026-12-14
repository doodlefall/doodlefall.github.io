# Material grid: cells inside every body

Status: design agreed 2026-12-13 (answers below); stages 0 to 5 done, stage 6 in part (see Progress).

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
- **Burning in cells** (render/burn-look.js, 2026-12-13): wood browns where it is hot; where it burns it blackens into
  char checked into blocks (longer along the grain), its faces glowing red and its cracks orange, flickering out of
  step; burnt out, only the cracks glow, pulsing as they cool. Coal and charcoal glow in patches under a film of ash
  (their own fissures come from char.js). Each frame works out one value a cell for the cells a piece takes up, and
  the graphics card stretches them over the body and cuts them by crack pictures: tiles that repeat (8 by 10 blocks),
  made once per zoom at about a pixel of the screen a texel, with hairline cracks inside the blocks, anchored to the
  corner of the cells (pieces remade from a body keep its cracks). Wood burning in its cells doesn't also get the
  whole-body char's crack pattern (it glowed over the unburnt wood as a red brick pattern). A body of several parts is
  outlined round its outside only, not along the seams between its parts.
- **Rough outline** (render/cell-outline.js, 2026-12-13): a piece remade from its cells (`cellShape`) is drawn, filled,
  clipped and outlined by a rough edge round its cells instead of its rectangles: traced through the middles of the
  cells' sides (marching squares), its corners cut once, then broken into 2 px steps pushed in (up to about half a cell)
  and out by noise fixed to the layout of cells, plus crumbs of about a px. Cells burnt away (GONE) leave it at once,
  before it is remade. Its shape in the world is still the rectangles. Low graphics keeps the rectangles.
- **Falling away unevenly** (2026-12-13): a big block lost its burnt outline a whole row at once, and its char fell as
  a row of like squares. Now each cell burns and smoulders at its own pace (0.55 to 1.45 times the rest, fixed by where
  it is in its layout, grid.js `paceOf`), it is remade every 500 px² of cells gone rather than 3% of them, and its char
  falls as flakes of different sizes (half to one and a half times EMBER_SIZE), lying flat along the side they came off,
  from somewhere on the char rather than its middle. Wood also burns twice as fast (burnTime 0.6, was 1.2) and smoulders
  2 s, not 4: a 30 px log is down to half in about 24 s (was 34), the big block's char first falls at 13 s (was 37).
  The big block's first 30 s step in 0.52-0.56 ms (0.75 before); remaking every 250 px² instead made it 1.06.
- **Its own ash put it out** (2026-12-13): a thing was smothered by 30 grains of sand (60 of ash) wherever they lay,
  so the big block's fire, burning faster, went out under its own ash at 40 s and lit again over and over. One burning
  in its cells now takes a grain for each 6 px of the edge that burns (materials.js `grainsToSmother`).
- **Erased while burning** (2026-12-13): a thing erased (or undone, or cleared) while it burned stayed on the fire
  list, its glow drawn where it was for ever: the fires' tick took it for one made that tick. Now only one still in
  the world is let be, and the fire drawing (render/fire.js) leaves out what is no longer in the world, so it goes at
  once, even while the world is paused.
- Note: the big block (firelab `bigwood`) is 832 x 448 px, so the 4096-cell cap gives it 16 px cells at 8 and 4.
- **A block of paper burns in its cells** (2026-12-14): a big paper block burnt as a whole, shrinking all over and
  flaming all round at once, for minutes. Now paper 24 px thick or more (heat.js `thicknessOf`, not a stroke: a
  stack, a book) burns in its cells as wood does (materials.js `paperBlock`; a sheet or a stroke still burns as a whole
  and tears into scraps). Its rules (cell-rules.js FLAKES): its flames lick fast (90 px a second up, 30 along, 10 down),
  a cell burns through in burnTime x size x 0.6 (about 3 s at 16 px) and chars to a film that flakes away in 0.6 s,
  into ash: it leaves no embers. It lights by its skin, as what chars does (cookShare caps its thickness at
  THICK_FROM). The firelab scene `bigpaper` (the big block made of paper) burns away in about 60 s; its frames
  take 0.7-0.9 ms. Its look (burn-look.js LOOKS.paper): it scorches brown ahead of its fire, chars grey-black in
  sheets (wavy lines along its long side, broken here and there, with a few cracks across, `layerTile`), and glows
  only where it has just caught, dimming to black as its fuel goes, so its fire is a bright front ahead of black char.
- **Coal and rubber, the same way** (2026-12-14): a big lump of coal (firelab `bigcoal`) was drawn with long straight
  fissures across all of it (char.js) and a flat pale glow round its edge, and in 2 minutes hardly a cell burnt away;
  a big slab of rubber (`bigrubber`) had red squiggles all over it and a smooth orange blur for a burning edge. Now
  neither gets the whole-body char drawing while it burns in its cells (materials.js: wood, paper, coal and rubber;
  charcoal keeps its fissures). Coal (burn-look.js LOOKS.coal) checks into angular lumps, black, greying under ash as
  each cell burns down (drawn over the char, under the glow), glowing orange-red in its cracks (`hot` caps the glow's
  colour); rubber (LOOKS.rubber) darkens as it softens, then burns black and blistered with dim molten orange lines
  between the bubbles (`crackShow`). Coal's cells burn about three times as fast as its whole-body burnTime says
  (cell-rules.js GLOWS, eat 0.6, was 2), and what burns off falls as small lumps of burning coal (burning.js
  embersFromCells, half the size of wood's char flakes, rounder, turned any way) as well as ash; a heap of coal in
  cells glows for less long than it did.
- **The other materials in that scene** (2026-12-14): metal and stone only heat (fine), TNT goes off and a balloon
  pops. Glass and ice melting under the lava were drawn with the burnt, crumbly edge all round: what melts (glass,
  ice) now gets a smooth one (cell-outline.js SMOOTH: pushed out to its cells' outer sides, rounded, a gentle wave).
  A big charcoal block had the whole-body fissures and a flat glowing rim: it now checks into small blocks under a
  pale film of ash, glowing hot (LOOKS.charcoal; its embers too). Coal's and charcoal's ash is drawn over their glow,
  which shows dimmed through it (under it, grey plus orange came out gold). Charcoal still burns as slowly as it did
  (a big block hardly shrinks in a minute): embers rely on it.
- **Heat reaches a stroke's ends** (2026-12-14): a hot drawn stroke (a stone or metal plank) glowed only over its
  physics parts, which end square at its end points: its round ends and bends stayed cold grey. The glow is clipped to
  those too now (render/materials.js traceRounds), and its picture runs two cells past the grid as its edge cells
  (render/cells.js), so the last cells don't fade out.
- **Big blocks under acid** (2026-12-14), the same test with acid: acid eating a block by its cells sets its g.burnt
  (its cells now matter), and the drawing took that for fire. The block got the burnt, crumbly edge all round, and
  wood and paper blackened all over (paper went grey) from a bite at the top. Now the rough edge is for a body fire
  has been in (a cell burning or burnt out, cell-outline.js fired): anything else remade from its cells (eaten, melted)
  gets the smooth one. Wood and paper blacken round where acid ate (render/cells.js drawEatenDark: by a distance from
  the eaten cells, which a piece remade from its cells now keeps the marks of: grid.js adoptCells). Coal, charcoal and
  rubber resist acid (it barely bites them), metal is etched, ice melts, stone and glass are untouched, TNT is eaten
  without going off, a balloon pops. Presets for both tests: Big blocks in lava, Big blocks in acid.
  Lab: firelab draws the fire picture only as frames are drawn, so stepping many seconds between two frames leaves the
  flames of the frame before in the picture: draw the last few steps before looking.
- **Small burnt pieces and a burning block's face** (2026-12-14): a piece cut from a body's cells too small for cells
  of its own was drawn as the rectangles its parts are; its outline is now traced round the cells they cover
  (cell-outline.js layoutOf, from meta.cellSize and cellsArea). A big burning wood block read as two layers, a
  bright frame of burning cells round fresh wood, as the heat gets only a few cells in. Its wood now chars a little
  ahead of the fire (LOOKS.wood charIn), and its whole face browns, then blackens into blocks with faintly glowing
  cracks, the longer it burns (meta.faceChar, 40 s to black, kept by its pieces; only drawn), as its face would in
  the round.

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

## Progress

### Stages 0 and 1: heat in cells (2026-12-13)

Built: `js/physics/grid.js` (the grids), `js/render/cells.js` (drawing them, and F3), hooks in `materials.js`.

**How it came out, against the plan above:**
- **No tiles.** A body either holds no cells (uniform: its `meta.heat` is every cell's heat) or a whole grid. It takes
  a grid when heat goes in at a point (`addHeatAt`) and drops it once its cells are within 0.004 of each other. It
  keeps its cells' layout (`_cells`) while its shape stays, so taking cells again costs a fill.
- **Small things hold no cells:** under 1,152 px² (about 34x34), a body fits inside the spot that heat goes into and
  gains nothing from cells. Drops and grains are whole too, and so is terrain (for now).
- **The heated spot is 12 px round the point, whatever the cell size,** and a body that is hot in a spot cooks to
  light by a 24 px piece's share. So the outcome doesn't depend on the cell size (below).
- **Where heat goes in at a point:**
  - contacts: at their manifold point, read only when one side holds cells or the two differ in heat;
  - lava, at the drop;
  - radiant heat, on the side facing the fire;
  - sparks, where they land.
  
  Everything else still heats or cools a body as a whole, spread over its cells (`syncGrid`).
- **Air cools the surface cells only,** by as much in all as the whole body would lose at its mean, so a hot spot on
  the surface cools fast and the heat inside stays.
- **Burning bodies are uniform:** a fire is one fire until stage 2. So the skin (THICK_FROM) still sets how much heat
  a thick piece holds while it burns.
- **Saves carry no grids,** as they carry no heat. Rewind copies the cells of every body that holds them, and
  restores them exactly. Retry and Clear drop every grid.
- **Drawing:** a body with cells glows from a picture of its cells, one pixel a cell, drawn stretched with smoothing.
- **Lab tools:**
  - `setCellSize(px, most)`;
  - `gridStats()`;
  - `gridCount` (builds, contact points read, spots heated, cells stepped);
  - F3;
  - firelab scene `bigwood` (from `dev/lab/bigwood.json`).

**The big block** (`bigwood`: an 829x445 wood block, lava on top):

| | lights at | cells | scene ms a step |
|---|---|---|---|
| before the stopgaps | about 50 s | - | - |
| skin stopgap (ac776e1) | 5.15 s | - | 0.36 |
| 4 px cells (no cap) | 2.58 s | 23,292 | 0.52 |
| 8 px cells (no cap) | 2.58 s | 5,824 | 0.39 |
| 16 px cells (the 4,096 cap's choice) | 2.68 s | 1,456 | 0.36 |

**Heat along a metal bar** (300x16, its left end held at 1,000 °C; heat at 5 points from the hot end):

| cells | 15 s | 30 s |
|---|---|---|
| 4 px | 1.0, 0.57, 0.34, 0.22, 0.18 | 1.0, 0.66, 0.51, 0.44, 0.41 |
| 8 px | 1.0, 0.57, 0.34, 0.22, 0.18 | 1.0, 0.66, 0.50, 0.44, 0.41 |
| 16 px | 1.0, 0.56, 0.33, 0.21, 0.18 | 0.94, 0.65, 0.49, 0.42, 0.40 |

(Measured before surface cooling went in. Surface cooling then held a metal bar's heat to about 150 px from its hot
end, and a beam could no longer carry a lava tray's heat to a wooden post: Hot Plate. Since 2026-12-14 metal spreads
heat inside it at 3 (`spreads`, six times its contact conduct) and loses half as much to the air (`airCools`), and
cells that meet only at a corner are joined (`layout`): a bent stroke's outer bends left no cell, so a tray's bottom,
sides and top were four strips that heat couldn't cross. A 420 px beam from Hot Plate's tray now lights the post in
about 22 s.)

**Cost, from the same state with grids off and then on** (best of 4 runs of 30 steps):

| scene | grids off | grids on |
|---|---|---|
| campfire | 0.09 ms | 0.10 ms |
| tower | 0.037 ms | 0.047 ms |
| pile-lava | 2.98 ms | 3.08 ms (its pieces are too small for cells) |

A first try rebuilt small pieces' grids about 470 times a tick, which made pile-lava 2 ms slower. The size floor and
kept layouts fixed that.

**Checks:**
- holelab: only the fire presets (bonfire, fireAndIce, embers) move differently; every level matches.
  `shredder` and `holeZoo` changed too until small bodies stopped taking cells.
- New code with grids turned off matches the old code exactly, so every change in the fire lab comes from the grids.

**What changed in the fire lab** (each scene run 60 s with grids on and with them off; 47 of 67 scenes come out the
same):

- **Logs light where the fire touches them, so stacks catch much sooner.**
  - The stack's bottom, second and top logs light at 11, 16 and 19 s (before: 20, 30 and 39 s).
  - The whole stack is gone by 42 s.
- **The lone log now burns away instead of going out.**
  - It lights at 4.3 s (before: 14.9 s) and is gone at 28.6 s (before: it went out at 37 s).
  - Lit where it was hot, it keeps that heat inside (`core` starts at its hottest cell's heat). A lone log going out
    is worth looking at again in stage 2, when its fire is per cell.
- **Rubber lights sooner.** A tyre by a fire lights at 6.5 s (before: 13.5 s); in tyre-tar, at 11 s (before: 20 s).
- **Ice cools only where it sits.** The pan's plate heats over the fire beside the ice cubes, so it ends at 0.66, not
  0.14.
- **The rest move by a few percent:** campfire, tower, bridge, planks, shelf, fixed floor, hot beam, paper fuse,
  oil slick, sparks.
- **Glass, ice, TNT and balloons stay whole until stage 5.** They melt, go off or pop by their heat as a whole; with
  cells, glass under lava stopped melting.
- **The skin is not removed yet.** It still sets how much heat a thick piece holds while it burns.
- **New baselines** were taken in `dev/lab/` (holelab `simbaseline.json`, firelab `firebaseline.json`, which now has
  `bigwood`).

### Stage 2: plan (2026-12-13)

Stage 2 lands in three parts, each with its checks. They are committed but not pushed one by one: 2a alone leaves
thick logs that burn without shrinking.

**2a: cells burn.**
- A body that holds cells and lights keeps its cells. Only the cells where it lit burn.
- Each cell has its own fuel (1 fresh, 0 spent). A burning cell spends it in `burnTime x cell` seconds: the fire eats
  in about 1 px every `burnTime` seconds, as the whole-body model has it, at any cell size.
- A cell burns only while it is open to the air: at the outline, or next to a spent cell.
- Fire spreads cell to cell. A cell next to a burning one catches once it is past its lighting point. Flames lick
  upward, so the cell above a burning one heats fast and the one below slowly.
- Spent cells are char. The body is burning while any cell burns.
- Fire size and burn left: the body's `fireSize` is its burning cells' area times its strength, and `burnLeft` is its
  fuel left.
- Drawing: flames rise only from burning cells (render/fire.js lays those cells, not the outline), and char darkens
  only spent cells.
- The body's shape doesn't change yet.

**2b: the shape follows the cells.**
- Cells that are spent and have smouldered out are gone.
- The outline is rebuilt from the cells left: traced, simplified and made into convex parts, then reshaped in place
  as bodyFromPolys does. Rough, as asked.
- Parts that come apart become separate bodies, each with its slice of the grid and joints on its part.
- burn-back, shrinkBurning, chipCorner and frontCut/`cutFrom` go, for bodies that hold cells.

**2c: what is left.**
- Spent cells leave charcoal embers when they are gone (the bodies left at the end are those), cinders, and ash by
  the area burnt.
- The ghost flag, crumble thresholds and `selfThick`/FEED_AREA go.
- Small bodies (no cells) keep today's whole-body model.

### Stage 2, parts a and b: built (2026-12-13)

Built as planned, with these differences:
- **Which things burn in cells:** only those that char (wood, coal, charcoal: heat.js `chars`). Rubber, paper and tar
  keep the whole-body fire: rubber melts as it burns (fuels.js), and paper is too thin to hold cells.
- **Smouldering:** a spent cell smoulders for 2 s (4 s until 2026-12-13) at 0.8 of the fire's heat before it is gone. It still passes the
  fire on and still counts as alight, so a thing whose burning cells have all gone out at once doesn't die down while
  its char is still hot.
- **Catching:** a cell past its lighting point catches from a burning or smouldering neighbour. A cell 0.5 past its
  lighting point catches by itself (lava on another part of the same thing).
- **The outline** is the cells left as rectangles (runs along each row, merged downward; at most 48, the smallest
  dropped), not a traced outline. It is rough at the cell size, which is what was asked for.
- **When it is remade:** once 500 px² of its cells are gone (or all of them), at any cell size. Until 2026-12-13 it
  was 3% of its cells, which on a big block was a whole row: the row went at once. Bits of fewer than 3 cells fall as ash. A piece
  that holds burning or smouldering cells is lit, and the rest are not.
- **Rebuild:** the new body is built unturned about the old middle and then turned, so its cells line up with the old
  ones. The cells are handed over in `adoptCells`. Joints go over to the piece they sit in (`swapIn`).
- **The flame raster:** render/fire.js lays a cell-burning body's burning cells as fire and its other cells as solid,
  so flames don't pass through the inside.
- **Snapshots:** fuel and state go into Rewind snapshots with the heat, for bodies touched by fire. Rewind is exact,
  across a rebuild too.

The plan's 2b items "remove shrinkBurning, chipCorner, frontCut" stand: they are skipped for bodies that hold cells.

How fast wood burns away, as the time until 75%, 50%, 25% and 10% of the wood's area is gone (lone log: one 29 px log
lit by lava; stack: three logs):

| scene | 4 px | 8 px | 16 px | grids off |
|---|---|---|---|---|
| lone log | 22, 34, 46, 67 s | 31, 33, 52, 52 s | 50, 50, 50, 50 s | goes out at 37 s, 86% left |
| stack | 38, 51, 63 s; 18% left at 70 s | 45, 48, 64, 70 s | 60, 61, 64, 65 s | |

- At 4 and 8 px, half the wood is gone at the same time. At 16 px a 29 px log is only two cells thick, so all its
  cells are on the outline and it burns as one, like the whole-body model.
- The big block (bigwood, 16 px cells) burns from its outline inwards: 30,000 px² gone from 45 s to 75 s, against
  none at all before.
- firelab's `gone` time is when the first body is replaced: since 2b that is the first rebuild, not burning away.
  Measure the material's area over time instead.

Against stage 1, with the same scenes (dev/lab/old):
- The stack's logs light at 11, 16 and 20 s (were 11, 16 and 19 s), and they are replaced at 40, 44 and 45 s (were
  39, 43 and 42 s).
- The lone log, plank-front, stroke-front, fixed-plank and fixed-floor now burn through. They used to go out.
- Less charcoal is left (stack: 6 pieces at most, against 26), because the embers come from the last small piece.
  Part 2c makes them from the cells.
- Same as before: bridge, size-store, paper-candle; anything without wood or coal.
- Speed: within noise, except campfire 0.11 to 0.13 ms and tower 0.15 to 0.17 ms a step, and pile-lava 2.52 to
  2.61 ms a step.

Checks: holelab: only bonfire, acidLab (its wooden shelf burns) and embers differ; levels `[]`. New baselines saved
(holelab, firelab).

### Stage 2, part c: what is left (2026-12-13)

- **Embers come from the char that falls off.** When a body is remade, the cells that burnt away (and bits of fewer
  than 3 cells) fall off. Wood owes `shrinksTo x EMBER_SHARE` of their area as charcoal (`charDue`): 0.42, what the
  whole-body model left at the end. Each EMBER_SIZE (300 px²) of that falls as one rough, glowing charcoal ember, and
  the rest of the area is ash.
  - Embers are squares of a fixed size, not the shape of the cells. Made from the cells, they came out one cell thick
    and so depended on the cell size: at most 5% of the wood lay as charcoal at 4 px, 38% at 16 px.
  - An ember is placed where the char was, pushed out of what is left of the body along the outward direction there
    (the side its cells' neighbours are air), so it doesn't start inside the body.
  - What is still owed goes on with the biggest piece. When nothing is left, it falls as one last smaller ember.
  - `charDue` goes into Rewind snapshots and saves like `ashDue`.
- **The end:** a body burning in cells is done when all its cells have burnt away, not when its fuel is spent. Its
  char smoulders on until then, and the last remake leaves the last embers. `burnOut` and `makeEmbers` only run for
  bodies without cells.
- **Ghost logs** don't happen to a body burning in cells: it never reaches makeEmbers. A burnt-out log leaves its
  embers where its char was, which comes to much the same.
- **Crumble thresholds** (coal cracking at 88%, 60% and 30% burnt) are skipped for bodies burning in cells.
- **selfThick / FEED_AREA stay.** They don't depend on the whole-body model. They decide how strongly a thick piece
  burns on its own, and without them a lone log would burn as hard as a stack. Changing that is a separate decision.
- **Small bodies** (no cells: embers, sticks, coal lumps under 1,152 px²) keep the whole-body model.

The most charcoal lying at once, as a share of the wood's area, and in pieces:

| scene | 4 px | 8 px | 16 px |
|---|---|---|---|
| lone log | 30%, 12 | 41%, 11 | 38%, 13 |
| stack | 28%, 22 | 33%, 39 | 33%, 40 |

How fast the wood burns away is unchanged from 2a-b.

Against 2a-b (dev/lab/old):
- Charcoal pieces at most: stack 6 to 18 (stage 1: 26), lone log 7 to 11, size-burn 2 to 20, campfire 3 to 6.
- The big block drops embers as it burns (17 by 60 s), with ash.
- Unchanged: bridge, tyre, size-store, paper-candle; the scenes without wood change only by run-to-run noise.
- Speed: within 0.03 ms a step in every scene.

### Stage 3: strength (2026-12-13)

For bodies burning in cells. Small bodies, and bodies fire hasn't touched, keep today's rules.

- **Cell strength** (grid.js `cellStrength`): fresh 1, char 0.05, a burning cell in between by the fuel it has left
  (char forms as it burns), gone 0.
- **The weakest way across** (`weakestCut`): straight lines through a point at several angles, each taking the cells
  it passes through (8-connected, so taking them away parts the two sides). The line whose cells add up to the least
  fresh wood wins. It reports `sound` (px of fresh wood the cut amounts to) and `across` (px it crosses). With
  `stress`, a heat step between a cell and its neighbours weakens it too, for a quench.
- **Breaking** (burning.js `breakInCells`): the cut's cells crack through (`crackCells`) and the body is remade from
  what is left (reshapeFromCells), which parts it. The pieces fly apart from the break, with sparks if hot, dust and
  a sound. The cut's cells go as the burnt-away ones do: char owed and ash.
- **Impacts:** `charBlow(b, at)` takes the cut through the hit point. The body is brittle when the cut is less than
  70% fresh wood, as the whole-body char share was (CHAR_FROM). The blow it takes scales with the sound share squared
  and with how far the cut crosses, by the old formula. `shatter` breaks it along that cut, not the char-crack
  pattern.
- **Quenching:** coal or charcoal doused red-hot cracks along its cut with `stress`. Water still cools a body as a
  whole until stage 5, so there are no heat steps from water yet, and the crack follows the weak cells through the
  douse point.
- **Loads** (`snapInCells`): a beam snaps at the weakest cut near the load, within 1.2 rad either way of straight
  across and up to 2 cells either side. It snaps when the load is more than `4 x SNAP_STRENGTH x sound² / length`,
  the old rule with the cut's fresh wood as the thickness, and only once the cut is under 70% fresh (SNAP_CHAR).
  Strokes snap as before.
- **Joints** hold by the cell under their anchor: they let go when it holds less than half (LETS_GO). Joints whose
  cell burns away already went when the body was remade (swapIn).

New firelab scenes: `cell-shelf` (a 240x36 shelf on two ropes over a fire) and `cell-snap` (a 300x34 beam on two
posts, a 60x60 stone on it, a fire under it).

| scene | 4 px | 8 px | 16 px |
|---|---|---|---|
| cell-shelf: left rope lets go, then the right | 41.0, 44.8 s | 35.3, 39.0 s | 44.8, 48.8 s |
| cell-snap: snaps under the stone | 60.8 s | 63.8 s | 73.0 s |

Against stage 2: 46 of the firelab scenes are the same. The rest have wood that now breaks in cells (more cinders in
campfire and shelf) or are run-to-run noise. holelab and the levels are unchanged.

### Stage 4: plan (2026-12-13)

Stage 4 moves reactions into data, a piece at a time. Each part must leave holelab and firelab exactly as they were
(`[]`), so the move itself changes nothing. Changes to what happens come after, as rules.

- **4a: contact rules.** The if-chain in `touchPair` becomes a table, `CONTACT_RULES` in materials.js: one row per
  pair of kinds that do something when they touch, with the function that does it. A kind is a drop's kind (lava,
  water, acid, sand, ash, moltenGlass, ...), `solid` for a body of a material, or `thing` for one without. Drops of
  fuel keep their own rules in fuels.js. Two drops with no row go to glassFluids, as before.
- **4b: simple rules as data.** Rows whose effect is only a change to a field get no function, just
  `{ field, add | set | max }`: ash smothering, sand covering, water wetting. The functions stay for what isn't simple:
  heat flow, quenching, lava's heat, fire.
- **4c: cell rules.** Each material's per-cell behaviour becomes rows of when/does over cell fields: wood chars and
  burns, charcoal glows to ash, and later stage 5's ice, glass, acid and wet. The burn code in grid.js reads its rates
  from those rows.
- **4d: delete** what the rows replace, and document the table in fire-and-materials.md.

### Stage 4a: contact rules (2026-12-13)

Built as planned. `touchPair` looks up the pair's kinds in a map made from `CONTACT_RULES` on first use, both ways
round, and calls the row's function with the two in the order the row names them. A drop never carries a material,
so a body's kind is its drop kind, else `solid` or `thing`. Every case of the old chain maps to the same call.
holelab, the levels and firelab: `[]`.

### Stage 4b: simple rules as data (2026-12-13)

A row's rule may be data instead of a function: `{ to: 0 or 1, add, set, max, also }`, a change to fields of one of
the two, then an optional function. `ruleOf` turns it into a function when the map is made. Ash and sand are data now
(smother +0.5 and +1), with sand's melting on a thing hotter than lava as its `also`, and `touchSand` is gone. Water's
wetting stays inside `touchWater`: it is bound up with quenching, steam and soaking, and moves with wet per cell in
stage 5. holelab, the levels and firelab: `[]`.

### Stage 4c: cell rules as data (2026-12-13)

The numbers that decide how a material's cells behave moved out of grid.js into `js/physics/cell-rules.js`, one entry
per material, by the state a cell is in:

| state | rule | wood, coal, charcoal |
|---|---|---|
| unlit | `catchesAlone`: past its lighting point by this, a cell catches without a fire beside it | 0.5 |
| burning | `eat`: a cell lasts burnTime x its size x this | 2 |
| burning | `lick`: px a second the flames' heat reaches the cells up, along and down | 40, 12, 4 |
| spent | `seconds` it smoulders, `heat` (share of the fire's), `holds` (strength as char) | 2 s, 0.8, 0.05 |
| | `stress`: how much a heat step weakens a cell (quench) | 4 |

A material without an entry takes the charring one. grid.js reads them in burnCells, cellStrength, strengthAt and
weakestCut. The rows hold numbers, not when/does conditions: the behaviour of each state (catch, burn, smoulder, fall
away) stays code in grid.js. That is the same for every material that chars, and stage 5 adds the states other
materials need (melting, eaten, wet) with their own rows. holelab, the levels and firelab: `[]`.

### Stage 4d: cleanup (2026-12-13)

- Deleted `eachCell` (grid.js), which `eachCellState` replaced. A search for functions and constants nothing uses
  found nothing else: the whole-body paths stages 2 and 3 skip for bodies with cells (shrinkBurning, chipCorner,
  frontCut, ghost logs, crumble thresholds, the char-crack pattern) still run for small bodies. `cellSize`,
  `setCellSize` and `setCellOverlay` stay as console helpers (README "Measuring speed").
- fire-and-materials.md has a "Rules as data" section with both tables, and its notes point to the cell model.
- holelab, the levels and firelab: `[]`.

### Stage 5: plan (2026-12-13)

The rest of the materials move onto cells, one part at a time. Each part: its rows in cell-rules.js (new states as
needed), its contact rows, checks at 4, 8 and 16 px, holelab and firelab (fire and material scenes may change, for
the better; motion-only scenes must stay `[]`), its numbers here, a commit. Pushed only when asked.

- **5a: TNT and metal.** TNT lights its fuse when any cell is past its lighting point (meta.hottest), not the mean,
  so lava on one end sets it off. Metal already glows cell by cell (stage 1). Check that and record it.
- **5b: wet per cell.** Water wets and cools the cells where it lands (addHeatAt-style, a `wet` array per cell).
  Wet cells don't light or burn, and dry by heat, surface first. A quench then makes real heat steps, so stage 3's
  `stress` cracks follow them. Paper's wet strength becomes per cell.
- **5c: ice.** Ice leaves the WHOLE set. A cell past melting melts, leaves water drops from its place, and is gone, so
  ice melts where the heat is and the shape follows (reshapeFromCells, without embers).
- **5d: acid.** Acid eats the cells it lands on (`eaten` per cell, gone at 1, slag from them). It replaces melt, pits
  and the etch-shape bins for bodies with cells; small bodies keep the current etching.
- **5e: glass and rubber.** Glass leaves the WHOLE set: cells soften past its soft point and drip molten glass past
  its melting point. Rubber softens per cell, and its burning cells drip tar.
- **5f: black-hole heat** goes into the cells nearest the hole, and balloons stay whole.

### Stage 5a: TNT and metal (2026-12-13)

- TNT left the WHOLE set, so a block of it (36x36 and up) holds cells, and its fuse lights once its hottest cell is
  past its lighting point instead of its mean. In `paper-fuse` (a paper fuse burning up to a crate of TNT) the crate
  goes off at 7 s instead of 8: the end the fuse burns against heats first. Lava touching TNT lit it at once before
  and still does: the new `tnt-end` scene (lava on one end of a 200x40 bar) goes off at 3 s at 4, 8 and 16 px.
- Metal already glows cell by cell since stage 1 (it holds cells, and cells.js draws each cell's heat); nothing to do.
- holelab and the levels: `[]`. firelab: `paper-fuse` changed as above; baseline retaken (72 scenes).

### Stage 5b, part 1: water cools where it lands (2026-12-13)

A drop on a hot thing with cells boils off by the heat where it lands (heatAtPoint) and takes its heat from the
cells there (addHeatAt), not from the whole thing evenly. So a quench leaves a cold patch on a hot thing, and stage
3's `stress` breaks follow the step. Changed: `stone-quench` (still cracks at 3 s, 4 pieces; 4 px: 5), `pan` and
`oil-water` (a little more water boils off the spot it keeps hitting: 35 drops left, was 42), holelab's
`fireAndIce` and `shredder` presets. The same at 4, 8 and 16 px within a piece or a few drops. Baselines retaken.
Wet per cell (part 2) is not done yet.

### Stage 5b, part 2: wet per cell (2026-12-13)

A grid that burns holds a `wet` array once water lands on it (null otherwise, and again once all of it is dry). A
drop on a body burning in cells (grid.js `wetCellsAt`) soaks the cells within SPOT of where it lands (wet.drop 1) and
cools them to 0.2, and the burning ones there go out. A cell wetter than wet.blocks (0.15) doesn't catch, burn or
smoulder, and a wet smouldering cell doesn't light its neighbours (afire). Wet cells dry in the air (0.045 a second),
by their heat (0.45 a second for each unit of it, cooling 4 x what boils off), and next to a burning cell as if eaten
at wet.fireDries (3 px a second: a fire's lick dries a wet cell before it heats it), so a doused stretch takes as long
to dry out at any cell size. The numbers are the whole-body model's, per second, in cell-rules.js `wet`.

The whole-body wetting stays as well: every drop adds 1/dropsToDouse to meta.wet, and at 1 the fire goes out as before.
Drops land on top, and the bottom row of a log on the floor counts as open to the air (stage 2), so without it a log
on the floor could never be put out. A fire whose cells are all out goes out too.

Measured with the new firelab scene `cell-douse` (a 240x40 log burning along its length, 8 drops on its left end at
10 s, fewer than the 14 that douse it whole): burning area in its left third, before / 1 s after / 4 s after / 8 s
after: 4 px 768/416/560/688 px², 8 px 1280/640/832/1280, 16 px 2816/1536/2048/2816. That is about half of it out at
every size (the top two rows; the end face and the bottom burn on), back within 8 s. 26 drops along all of it put it
out. Rewind restores the wet cells (the snapshot stride is 6). holelab, the levels and firelab: `[]`, as no existing
scene pours water on a fire burning in cells; fire baseline retaken with `cell-douse` (73 scenes).

### Stage 5c: ice melts by its cells (2026-12-13)

- Ice left the WHOLE set. A grid's `fuel` is the ice left in a cell: `meltCells` (each materials tick) melts a cell past
  its melting point by how far over it is (ICE_LATENT, as the whole-body model) and keeps it at its melting point; a
  cell melted through is gone. Lava on ice melts the cells under the drop (`meltAt`); what a cell can't take goes to the
  next ones in. Acid still melts ice as a whole (stage 5d).
- At each rebuild (reshapeDue, or all gone) the meltwater, a drop per 40 px² of the gone cells, goes where they were,
  each drop moved clear of the ice that stays (`meltSpots`). Made beside the ice or inside it, the drops shoved it away.
- Two fixes to every rebuild (stage 2 code): a grid now has as many cells across as fit best (Math.round, was
  Math.ceil). An 80.3 px box took 11 cells of 8 px, the outer ones' middles fell on its rough edge, it kept 9, and its
  first rebuild cut it to 72 px (76, 72 and 64 px at 4, 8 and 16 px cells). And the rebuilt rectangles are clipped to
  the body's own bounds (grid `box`), so a whole cell at its edge doesn't reach into the floor.
- New firelab scenes. `ice-lava` (12 lava drops on one end of a 160x60 block) melts about 1,100 px² at 4, 8 and 16 px
  alike (before: 23% of it melted inside, nothing visible). `ice-fire` (an 80x80 block 25 px from a burning log, both on
  pedestals) melts on its fire side. Its meltwater falls against the nearly frictionless block and slides it out of
  the fire's reach, so how much melts varies with cell size (the whole block melted in 5 s before). With no pedestals,
  the meltwater runs into the log and puts it out within a second (the old douse rule: about 10 drops for that log).
- Changed: every firelab scene with a body big enough for cells (burn times and charcoal about the same; at the end
  more pieces burn at once, as they no longer shrink at their first rebuild: tower 99 against 37, cell-shelf 48 against
  18; a step about 20% slower in those, frames the same), holelab `fireAndIce` and `shredder`. Baselines retaken.

### Stage 5d: acid eats cells (2026-12-13)

- What holds cells is eaten where the acid is (`meltAt`, as lava melts ice): each bite takes its share of the whole,
  from the cell nearest the drop out. What is eaten is owed by the body as a whole (grid `owed`) and taken in whole
  cells once more than half of one is owed, so what shows stays within half a cell of what was eaten, at any cell
  size and however many drops bite in how many places. (Eating each cell down to nothing, every drop left a cell part
  eaten that looked whole: at 16 px half of what was eaten didn't show.) Eaten cells are marked (`eaten`) and leave
  no embers or ash at a rebuild; acid ice melts the same way now (stage 5c had it whole).
- The body is remade from its cells (acid.js flushAcid) once 150 px² of them are gone (`eatenDue`: one cell at
  16 px), not shrunk all over. A piece too small for cells shrinks the old way, from the size it is. Eaten through,
  it dissolves as before (acidGone: the last fumes and slag). Fixed pieces too: acid now cuts a wooden gate in two,
  and the pieces either side stay fixed. Acid's pace is still by the size the thing was at its first bite
  (`wholeArea`), not by what is left of it. Metal keeps etch.js (its pits and worn shape already go spot by spot);
  the ground, a car's parts, jelly and the golden ball keep their size.
- A remade body is many rectangles, and a drop touching two of them bit twice. A drop now bites a thing once a soak
  pass (fluids.js soakStep) and splashes it once a step (collisions.js), however many of its parts it touches.
- Rewind: a grid's gone cells are counted again on restore (they weren't: a rewound grid could be remade at once),
  and the pieces a rebuild cuts a fixed thing into are marked `cutFrom`, so Rewind takes them away again (a fire's
  rebuilds of fixed things had the same fault).
- New firelab scenes `acid-wood` (24 drops on one end of a 160x60 block: about 1,300 px² gone, 77–86% of what
  was eaten, at 4, 8 and 16 px; the rest is cells past the block's edge and the last few, not yet remade),
  `acid-through` (64 drops on a 40x40 block), `acid-gate` (30 drops on a fixed plank: cut in two at all three
  sizes) and `acid-stroke` (30 drops on one end of a drawn stroke with no material: that end goes, and the acid
  that runs off it onto the floor stops eating; before, the whole stroke shrank and went in 10 s). Lava on ice
  (`ice-lava`) melts 600–860 px², the same at the three sizes (5c: 1,100–1,800).
- Changed: firelab `acid`, `ice-lava`, `gas-acid` (its ice melts only where the acid is: 9 water drops, were 42),
  `gas-pop` (a little less hydrogen: the flash is the same) and the six `etch-*` scenes (one bite a pass: hydrogen
  up in some, down in others). holelab and the levels unchanged. Fire baseline retaken.

### Stage 5e, part 1: glass by its cells, rubber soft by its surface (2026-12-13)

- Glass left the WHOLE set (only balloons are in it now). A glass body that holds cells is soft by the heat of its
  cells open to the air (`surfaceHeat`: what touches things), and melts from those cells in, where they are past its
  melting point, at the speed the whole-body model used per side (1.2 px a second at 1,000 °C, `meltSurface`). A cell
  at its edge melts by as much glass as it covers, so an 8 px pane in 16 px cells takes the time 8 px takes. Once
  150 px² is gone the body is remade from its cells and molten drops come from where they were, a drop for each 55
  px². Hot glass cracks in water by the heat where the drop lands. Glass too small for cells melts as before.
- Glass melts much more slowly than before: only its hot side melts, and glass carries heat in slowly. A 160x8 pane
  dropped into the lava pool goes in 20–30 s (was 4 s), a 60x60 block has two thirds left after 60 s (was gone in
  12 s). New firelab scene `glass-end` (30 lava drops on one end of a 160x40 block): that end melts, a quarter of the
  block in 40 s; the whole block was gone in 20 s before.
  Kept slow on purpose (the user, 2026-12-13): it is the more real of the two.
- Rubber is soft by its surface heat too (fuels.js soften), so a tyre over a fire loses its bounce before its middle
  is warm. Rubber still burns as a whole body (it lets its cells go when it catches): tar from its burning cells
  needs it to burn in cells first, part 2.
- Changed: firelab `pane-lava`, `block-lava`; holelab and the levels unchanged. Fire baseline retaken.

### Stage 5e, part 2: rubber burns in its cells (2026-12-13)

- Rubber that holds cells burns in them as wood does (materials.js burnsByCells), by its own cell rules
  (cell-rules.js MELTS): its flames lick on faster, and a cell burnt out melts away in 0.3 s instead of smouldering as
  char. It drips burning tar by the fuel its cells burn (kept on its grid, so a piece remade from it starts afresh),
  from under its lowest burning cells (fuels.js dripFromCells). A piece too small for cells burns on as one body.
- The tyre scenes made no tar at all before (the whole-body drip had stopped working since rubber held cells); a
  68 px tyre now drips 26–31 drops of tar in 60 s at 4, 8 and 16 px, from its underside. It burns down a little more
  slowly: about 400 px² of it still burns at 60 s (it was gone, as a lump, by 45–60 s).
- Rewind brings a burning tyre's cells back exactly. Changed: firelab `tyre`, `tyre-tar`; holelab and the levels
  unchanged. Fire baseline retaken.

### Stage 5f: black-hole heat where it meets a thing (2026-12-13)

- A black hole's tidal heating (toys/wells.js), its disc (holes/life.js) and its jets (holes/jets.js) heat the
  cells of a thing nearest the hole, or where the jet meets it (materials.js heatBodyFrom, by grid.js addHeatAt), not
  the whole of it: the side facing the hole warms first, and lights there. Heated so, a log's end facing the point
  reaches 1.5 while the log as a whole is at 0.2–0.3, at 4, 8 and 16 px alike. A thing too small for cells warms
  whole, as before. Balloons stay whole (they pop near the core).
- Changed: holelab `shredder`, `holeZoo` (hole baseline retaken); firelab and the levels unchanged. Shredder takes
  2–3 ms a frame with it (5 ms in the run without: the runs vary that much).

### Stage 6, part 1: speed (2026-12-13)

Measured against the code before stage 0 (b7494fe, copied under `dev/lab/pre`), in the same tab, in turn, in the
hidden pane (slower than the table above, and varying ±10% between runs). ms a step:

| Scene | before the grid | stage 5 | now |
|---|---|---|---|
| bench pool / deepPool / threeKinds | 0.74 / 2.21 / 1.87 | 0.89 / 2.59 / 2.17 | 0.78 / 2.32 / 1.98 |
| bench pour / pile / terrain / holeGround | 0.61 / 0.99 / 0.57 / 0.63 | 0.69 / 1.15 / 0.64 / 0.71 | 0.62 / 1.04 / 0.58 / 0.65 |
| firelab stack / size-burn / campfire / tower (30 s) | 0.07 / 0.12 / 0.16 / 0.10 | 0.12 / 0.15 / 0.25 / 0.19 | 0.13 / 0.15 / 0.23 / 0.18 |
| firelab bigwood (30 s) | - | 1.17 | 0.75 |
| firelab pile-lava (30 s) | 3.38 | - | 4.41 |

- Scenes with no heat were 10-25% slower, all of it in stepMaterials' contact pass: stage 4's rule table built a
  string key (`kind|kind`) for every contact. Rules are now maps of maps (materials.js contactRules), and those scenes
  are 2-4% slower than before the grid, about the 3% target.
- A contact between two things cold all through no longer asks Box2D where they touch (materials.js conduct).
- Fire scenes stay 1.3-1.9x: their contact pass reads where two warm things touch from Box2D (several WASM calls a
  contact, `box2d/contacts.js` readManifold; this build has no cheaper call) so heat goes in there, and radiant heat
  goes into cells. In milliseconds that is 0.04-0.08 ms a step for the small scenes and 1 ms for pile-lava.
- The big block's whole step is 0.75 ms, under the 1 ms set for its grid work.
- Nothing moves differently: holelab, levels and firelab `[]`.
- Cleanup: the unused exports left are lab helpers (etchShapeOf, pitsOf, fireSparks, ...). The whole-body paths the
  stage list meant to remove (shrinkBurning, frontCut, the thick skin, char cracks) stay: they are how a piece too
  small for cells burns. README and fire-and-materials.md now describe stage 5.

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

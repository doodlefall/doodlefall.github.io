# Level AI: a solver and level generator for Gravity Sketch

A plan, not yet started (written 2026-12-15). The aim is a narrow tool that knows this one game. It proves that a level
can be solved by finding a solution that works and saving it. It then uses that proof to generate new levels. Neural
networks come in late, as a way to make the search faster and to judge levels, never as the proof itself.

## Status (2026-12-15)

Stages 0 to 2 are built, for walls, shapes and ink, in `js/dev/levelai/` (`harness.js`, `actions.js`,
`solution.js`, `solver.js`). The README's "Level AI" section shows how to run them.

- **Speed (stage 0):** all 110 levels with no pieces, early stops on: median 7 ms per run, slowest 160 ms
  (hot-crossing, hourglass, round-and-round, acid-crossing, raft). The whole table takes 5 s. This is one page,
  timed in a hidden pane; no Worker yet.
- **Solve themselves:** seesaw (in 5 s), retro-rocket (2 s) and round-and-round (15.5 s) are solved with no
  pieces at all, by waiting after Go.
- **Action API (stage 1):** the tools are played through `playPointer` in `js/input/pointer.js`, the mouse's own
  handlers given world coordinates, rather than through a refactor of the body-making code. holelab stays `[]`.
- **Runs that end at the right time:** a run stops early once the ball and the large loose bodies are still and
  nothing burns, no fuse is lit, no ice melts, no wooden rope is alight and no blast spreads (`reactionsRunning` in
  `js/physics/materials.js`, `blastsRunning` in `js/physics/blast.js`). Past 900 steps it goes on, up to 1800,
  while any of that still happens. In levels with a jet-firing hole there is no early stop at all, since a fed
  hole fires long after the last thing moved. Without this, short-fuse (solved at step 1199) and dinner-bell
  (1014) could not be solved.
- **Scoring a chain reaction:** besides how close the ball came to the goal around fixed bodies, a candidate
  scores for each of the level's own bodies burnt, blown up or eaten (liquid and jelly not counted), and for each
  chime rung.
- **Solver (stage 2), benchmark of the 26 levels whose tools are only wall, shape and freehand, 3000 simulations
  each at most:** all 26 solved, 25 at par or under. Median 592 simulations to solve; 14 minutes for all 26 in a
  hidden pane. `checkSolutions()` replays all 26 saved solutions: `[]`.
  - After its first solve, the solver searches 150 more simulations (400 while pickups are missing), keeps every
    different solution, and saves the one that survives nudging best among those with the fewest pieces and the
    most pickups. A solution file is replaced only by one with fewer pieces, more pickups, or more robustness.
  - Over par: **hot-plate** took 2 pieces, par 1.
  - Under par by far: **dominoes** (1 piece, par 3) and **short-fuse** (1 piece, par 2): worth a look as levels.
  - Still low robustness (under 0.2; a player would struggle to repeat them): raft 0.03, doodle-bridge 0.13.
  - Pickups missed in 5 solved levels (detour, bounce-house, hot-plate, sled, flip-flop).
- **Stage 3, every placement tool:** `actions.js` plays all of them by the shape of their arguments: two ends
  (wall, note, joint), a box (shape), a path (ink, liquid, spray, rope, jelly), a point (black hole, magnet, bomb,
  which also turns gravity on), a fan's place and direction, and a portal's two clicks. The solver samples a
  portal's blue end near the goal half the time, and a joint's ends on the level's loose bodies (a pin goes where
  the pointer lets go). The recorder knows portals too. That covers 82 of the 110 levels.
  - Benchmark of the 56 newly covered levels, 2000 simulations each at most: **45 solved, all at par or under**;
    median 257 simulations; 94 minutes in all, most of it in liquid and fire levels (grease-fire alone 18 min,
    hot-crossing 18 min, tunnel-boring 5 min). `checkSolutions()` replays all 70 solutions: `[]`.
  - Not solved: up-up-and-away (shape + joint), rising-tide, counterweight (liquid), rope-bridge (rope),
    acid-crossing, trampoline-act (jelly), drum-roll, do-re-mi (chimes: reached the goal but not rung, or not in
    order), bucket-line (liquid + rope), tailwind (fan + liquid), hot-crossing (jelly + fan).
  - Far under par, worth a look as levels: grand-finale (1 piece, par 3), staircase (1, par 3), rube (2, par 4),
    and many at 1 piece with par 2: over-the-wall, push-off, melt-the-gate, trapdoor, vault-heist, kit-car,
    ceiling-run, fire-escape.
  - Robustness near 0: confetti (spray's puffs are random, so a nudged drag lands differently), push-off and
    sandbag (0.03).
- **Watching a solution:** `show(id, { go: true })` in `solution.js` opens the level on the play screen (a
  locked level as a shared level, `#playlevel=`), places the solution's pieces and presses Go. A live run isn't
  seeded, so it may differ a little: dinner-bell (robustness 0.87) solves at step 1018 instead of 1014, and
  confetti (robustness 0) misses.
- **For players (a first part of stage 8):** the lightbulb in the level bar (`js/challenges/solutions.js`)
  shows in campaign levels with a saved solution and puts its pieces in before Go; a solve with it earns no stars
  and saves nothing. How an action is played lives in that module now; `js/dev/levelai/actions.js` uses it.
- **A second try at the 11 unsolved levels** (chimes scored twice as much, reaching the goal worth less while
  chimes are left; 6000 simulations, another seed): rising-tide, counterweight, acid-crossing and hot-crossing
  solved (two over par). Still unsolved: up-up-and-away, rope-bridge, trampoline-act, drum-roll, do-re-mi,
  bucket-line, tailwind.
- **Stage 4, metrics (`metrics.js`):** for the 74 levels with a solver solution: how often the solver's random
  first guesses solve it, the simulations it needed, how fiddly the solution is, its pieces and its seconds; a
  ridge regression from those to the card's stars. **Result: they barely track the stars.** Correlations with
  difficulty are all under 0.25 (fiddly -0.24, pieces 0.15, the rest about 0), and the model is within one star
  for 64% of levels, about what always guessing the average would give. What makes a level hard for a player
  (seeing the idea) is not what makes it hard for a search that tries thousands of placements. The stage's other
  measures (solution families, novelty) are not built. Better difficulty needs other signals: human data (your
  ratings, Stage 5's curation page) or measures of the idea, such as how far the solution's pieces are from the
  ball's natural path. dev/lab/levelai-metrics.json has the numbers.
- **Stage 5, first part:** `generate.js` proposes levels two ways and keeps one only if it doesn't solve itself,
  the solver solves it, the solution survives nudges and (for a changed campaign level) the source's own solution
  doesn't solve it. **Mutation** moves a campaign level's bodies, ball, goal and pickups; fixed bodies around the
  goal move with it (an early version moved the cup apart from its goal, which made broken levels). **Templates**
  (`templates.js`) build levels from scratch: gap, drop, wall, high and nudge, each with random sizes and a tool set
  that fits (a template may also fix the tools' settings: nudge hands out a water or sand dispenser).
  The curation page (`dev/levelai.html`) plays a candidate, shows the solver's solution in a frame, takes 1 to 5
  stars and tags (great, boring, unfair, too fiddly, broken, too easy, too hard) into
  `dev/lab/levelai-ratings.json`, and Accept writes it to `levels/`. Not built yet: the variety archive, novelty,
  static checks, thumbnails, and running solvers in parallel.
- **Where it stands (2026-12-15, end of day):** 10 candidates on the curation page (6 from templates, 4 from
  mutation), 2 accepted (gen-dominoes-546082, gen-quench-127210: in `levels/` but not in the campaign list), none
  rated yet. Template batches lean on the portal (4 of 6 kept), whose one move skips most layouts, and no solution
  took a template's star pickup. **Next:** rate this batch; keep portals out of templates or build layouts a portal
  can't skip; make pickups reachable; then solvers in parallel, novelty and the variety archive.
- **Dispensers (2026-12-18):** played like a fan, `[x, y, angle]` (`FAMILY.dispenser = 'fan'`), and the recorder
  knows fans, dispensers and magnets (it took them for Shape-tool rectangles before). The gap and drop templates
  with only a dispenser went unsolved in 150 simulations each, so the nudge template was made for it: the ball rests
  in a dip on a shelf behind a low lip, with a ramp past the lip down to the goal. Four nudge levels with a
  dispenser, 200 simulations each at most: all four solved with one dispenser (224 to 245 simulations, robustness
  1), none solving itself, and the solution replays in the game.
- **Left for later in these stages:** human solutions for the levels the solver can't play yet (`record()` is
  there, untested by hand); a Worker or several pages to run in parallel; a solver that aims for robustness
  directly, not only chooses among what it found.

## Decisions taken

- **Who it is for:** both. First an offline dev tool that drafts levels for the campaign, which are then curated and
  polished in the level editor. Later a lighter version for players.
- **First mechanics:** the placement tools, meaning everything a player puts down before Go: walls, ink, shapes,
  liquids, spray, ropes, jelly, joints, and toys placed before Go (black holes, portals, bombs, magnets, fans, notes).
  Tools that are used after Go (driving cars, rockets on W, the laser, the hole gun, the blowtorch and the welder in
  play) come in a later stage. A laser shot fired before Go is a placement like a wall, though: it fires on release
  and is recorded as its two ends (`{ tool: 'laser', args: [x1, y1, x2, y2] }`, from 2026-12-19, for Heavy Lifting's
  Cut Loose).
- **Stack:** search first. The solver and generator are browser JS modules that use the game's own physics. A small
  network is trained later in Python/PyTorch on what the solver produced, exported to ONNX and run in the browser
  with onnxruntime-web, vendored like `vendor/box2d3-wasm/` (no package manager).

## The core idea

A level counts as solvable when the tool holds a **solution**: a list of the player's actions that, replayed on the
level, gets the ball to stay in the goal for 45 steps (`checkChallengeGoal` in `js/challenges/challenge.js`). The
physics gives the same result on every run once random numbers and body ids are seeded (holelab and levelcheck
already do this), so a solution saved once can be checked again at any time.

Generating levels means proposing layouts, throwing away the ones that are broken or trivial, solving the rest, and
keeping the ones whose solutions are neither too easy, too fiddly nor copies of each other.

## What already exists to build on

- Levels are data: `levels/<id>.json`, scene format v4, listed in order in `js/challenges/levels.js`. 110 levels in 22
  packs. The world is 1600 × 900 (`WORLD` in `js/core/view.js`).
- `js/dev/levelcheck.js` loads every level as the level select does, seeds random numbers and body ids, and steps it
  without frames. `runLevel(index, steps, setup)` already takes a hook that changes the level before it runs, which is
  the solver's entry point.
- `physicsStep()` in `js/loop.js` is one fixed step of the whole game (holes, fans, materials, acid, goal check), so a
  simulation run by the solver is the game, not a copy of it.
- Tools as the levels allow them today: wall 24, fluid 20, car 17, blackhole 13, shape 9, portal 9, jelly 7, bomb 6,
  thruster 5, freehand 5, chain 5, note 4, magnet 3, joint 3, blowtorch 3, welder 2, fan 2, spray 1, laser 1,
  holegun 1, drill 1. The placement tools in scope for v1 cover most levels; cars are the largest group left for
  later.
- `dev/serve.py` can already write files from the page (the level editor writes `levels/<id>.json` through it). The
  solver's output can use the same route.
- Known limits: `requestAnimationFrame` does not fire in the Browser pane, so everything here steps the physics
  synchronously. Runs timed in a hidden pane vary by ±50%.

## Architecture

```
            ┌──────────── js/dev/levelai/ (browser, no DOM needed) ────────────┐
level JSON →│ harness  →  action API  →  solver  →  metrics  →  generator     │→ candidates + solutions
            │ (seeded,     (the player's    (search    (difficulty,  (templates,  │   dev/lab/levelai/…
            │  early stop)  tools as code)   over       robustness,   mutation,   │
            │                                actions)   novelty)      archive)    │
            └──────────────────────────────────────────────────────────────────────┘
                     ↑ later: proposer network (ONNX) suggests placements to the solver
curation page (localhost) ← candidates; accept → opens in the level editor → levels/<id>.json
```

Modules, all under `js/dev/levelai/` and loaded only from the console or the curation page, never by the game
(following the "no side effects on import" rule):

| Module | Job |
|---|---|
| `harness.js` | Load a level from a definition, seed it, apply actions, step with early stops, report the outcome. |
| `actions.js` | The action API: each placement tool as a function that obeys the level's rules. |
| `solution.js` | Read, write, replay and check solution files. |
| `solver.js` | Search for actions that solve a level within a budget. |
| `metrics.js` | Difficulty, robustness, solution families and novelty for a solved level. |
| `generate.js` | Propose layouts, filter them, solve them, keep an archive. |
| `batch.js` | Run many levels or candidates in a row and save results through `dev/serve.py`. |
| `proposer.js` | Later: run the ONNX network that suggests placements. |

## Stages

Each stage ends in something usable on its own. Stages 0 to 2 are worth doing even if the generator never ships,
because they give every campaign level a saved solution and a check that physics changes left them solvable.

### Stage 0: harness and speed

- `harness.js`: `runLevel(def, actions, opts)` returns `{ solved, steps, popped, minGoalDistance, pickups, chimes,
  fed, ballPath }`. It builds on what `levelcheck.js` and `loadCustomLevel` already do: same seeding, same loading.
- **Early stops**, which matter most for speed: the ball popped or eaten; the ball outside the world; everything
  resting (ball speed under a threshold for 60 steps) away from the goal; a step limit (900 steps = 15 s by default,
  settable per level).
- **No drawing.** Physics only, nothing rendered, no sound, toasts and sparks muted. Check that `challengeSolved()`
  side effects (sound, sparks, saved progress) are skipped or stubbed for harness runs, so the solver never writes to
  the player's saved progress.
- **Measure** simulations per second for every campaign level with no pieces, in the visible pane and in headless
  Chromium. This sets the solver's budgets.
- **Parallel runs.** Find out whether the physics modules can run in a Web Worker (no DOM, canvas or Tone at import
  or during steps). If they can, run one worker per core inside one page. If not, use several headless Chromium pages
  driven by a small Playwright script under `dev/`. Either way, respect this machine's limits: cap the workers at a
  setting, and run big batches through the heavy-work gate in the background.
- Done when: a no-pieces run of every level gives the same outcome as `levelcheck`, and the speed table is in
  `dev/lab/levelai/speed.json`.

### Stage 1: action API, solution files, replay check

- `actions.js`, one function per placement tool, taking world coordinates:
  - wall: `wall(x1, y1, x2, y2)`
  - ink: `freehand(points)` (the solver gives 3 to 5 control points; the API turns them into a stroke as the pointer
    would)
  - shape: `shape(kind, x, y, size, angle)`
  - liquid: `pour(x, y, amount)`
  - spray: `spray(x, y, radius, amount)`
  - rope: `rope(x1, y1, x2, y2)`, which ties on in levels where ropes tie on
  - jelly: `jelly(kind, x, y, size)`
  - joint: `joint(x, y)` on whatever is under the point
  - toys: `blackhole(x, y)`, `portal(ax, ay, bx, by)`, `bomb(x, y)`, `magnet(x, y)`, `fan(x, y, angle)`, `note(x, y)`
- **The API must take the same paths the player's input takes** (`js/input/pointer.js`, `createStrokeRigidBody` in
  `js/physics/factories.js`, `spawnFluidParticles`, `finishChallengeStroke`), not build bodies its own way. That keeps
  every rule the player meets: piece counting and the limit, the level's tool settings (materials, liquid kind, hole
  strength), drawing staying inside the world, and level pieces that can't be erased. The likely work is pulling
  the body-making code out of `pointer.js` into functions that both the pointer and the API call, without changing
  what the pointer does (holelab stays `[]`).
- Solution file: `levels/solutions/<id>.json`, kept apart from the level so the editor still saves levels byte for
  byte:
  ```json
  {
    "level": "bank-shot",
    "levelHash": "sha1 of the level file it was found on",
    "found": "solver|human",
    "actions": [ { "tool": "wall", "at": "beforeGo", "args": [520, 610, 700, 560] } ],
    "pieces": 1,
    "pickups": 1,
    "steps": 312,
    "robustness": 0.82
  }
  ```
  `at` is `"beforeGo"` in v1. Stage 6 adds step numbers.
- **Recorder:** an option, on localhost, that records your own play in a level as actions (going through the same
  API) and saves it as a solution with `found: "human"`. That gives the campaign solutions before the solver exists,
  and later a check on the solver.
- **Replay check:** `checkSolutions()` replays every solution and lists the levels where it no longer solves, like
  `holelab.check()` (`[]` is right). A changed `levelHash` is reported on its own ("level edited since").
- Done when: every level in scope has a human or solver solution and `checkSolutions()` returns `[]`. Add it to the
  Testing section of `CLAUDE.md` next to holelab.

### Stage 2: solver v1 (walls, shapes, ink)

- **Encoding.** A candidate is a fixed-length vector of numbers per piece (wall: 4; shape: kind plus 4; ink: 6 to
  10), with the number of pieces fixed per search. Coordinates are kept inside the world and outside places a piece
  can't go.
- **Smart sampling instead of uniform.** Run the level once with no pieces and record the ball's path. Most
  solutions put a piece across or near that path, or near what the ball must hit. Sample half the first candidates
  near the path and the goal, and half anywhere.
- **Fitness**, where higher is better:
  - solved: 10 000, minus 500 per piece, plus 300 per pickup, minus a little per step taken;
  - not solved: minus the shortest distance the ball reached to the goal, measured along a **distance field** over
    the static geometry (breadth-first search on a 10 px grid), so a ball behind a wall isn't scored as close;
    popped: a fixed penalty.
- **Search.** Random candidates first (for example 200), then the cross-entropy method or CMA-ES around the best ones
  until solved or out of budget. Start with the fewest pieces and add one at a time up to the level's limit: this
  finds par as well as solvability.
- **After a solve:** shrink the solution (drop pieces that don't matter, shorten walls) and measure robustness (see
  Metrics).
- **Benchmark:** every campaign level whose tools are only wall, shape and freehand. Report the share solved and the
  simulations needed. A level the solver can't solve but a human can is a solver bug to study, not a level bug.
- Done when: the solver solves most of those levels within its budget, and solutions it finds pass the replay check.

### Stage 3: solver v2 (the other placement tools and the level rules)

- Add liquids, spray, ropes, jelly, joints and the toys to the encoding. Liquids and spray add an amount; toys add
  their position and any setting the level leaves to the player.
- Fitness learns the level rules: chimes (count rung, in order where the level asks), black-hole feeding (feeding
  meter within the limits), gravity pointing up, off or flipping, and pickups.
- Some levels need several things to happen in a row (a fuse burns, a hatch opens, then the ball rolls). Add
  **progress signals** to the fitness that the harness can read: fuse length burnt, bodies destroyed, chimes rung,
  meter filled. Each is small next to solving, so the search climbs toward the solution.
- Done when: the benchmark covers every campaign level whose tools are all placement tools.

### Stage 4: metrics and difficulty

For a solved level, `metrics.js` measures:

- **Random solve rate:** the share of N uniform random candidates (with the par number of pieces) that solve. High
  means trivial.
- **Effort:** the simulations the solver needed to first solve it, the median of several seeded searches.
- **Robustness:** nudge each number of the solution (±6 px, ±3°, ±10% amount) and replay, 50 times. This is the
  share that still solves. Low robustness means a human won't find or repeat it; for players it must be high
  (for example ≥ 0.6).
- **Solution families:** run the solver several times with different seeds and cluster the solutions found. One
  family means a puzzle with one idea; many means it's open.
- **Pieces needed:** the smallest number of pieces that solves it (that is par).
- **Novelty:** distance to every campaign level and every kept candidate, from a feature vector (rasterized layout,
  tools, and the ball's path in the solution).
- **Calibration:** run all of this on the campaign and fit a small model (linear or a small tree) from metrics to the
  level's `difficulty` (1 to 5). That model gives generated levels their stars and is the first "learned" part,
  cheap and easy to inspect.
- Done when: the predicted difficulty matches the campaign's stars to within one star for most levels. Disagreements
  get looked at: either the level's stars or the metric is wrong.

### Stage 5: generator v1 and the curation page

- **Proposals**, from two sources:
  1. **Mutating campaign levels:** move, resize, rotate, add or remove bodies; move the ball, goal, pickups and
     spikes; swap a material. They start out looking like the game.
  2. **Templates**, one per kind of puzzle: drop and redirect, cross a gap, an obstacle in the way, a spiked floor,
     fill a pit, a seesaw, a cup to reach. Each is a small parametrized layout plus the tools that fit it.
- **Filters**, cheapest first:
  1. static checks: the ball not inside the goal or another body, everything inside the world, a goal the ball can
     fit in, pieces leaving room for the player's tools;
  2. with no pieces it must fail, across 3 seeds;
  3. the solver with a small budget (most candidates stop here);
  4. metrics: robustness above the floor, random solve rate below the ceiling, novelty above the floor.
- **Archive (MAP-Elites, quality-diversity).** Keep the best candidate in each cell of a grid over (predicted
  difficulty, tools, pieces needed, solution families). The generator then produces variety, not a thousand copies
  of the easiest idea. "Best" is a score built from robustness, novelty and how well it meets its cell's difficulty.
- **Writing levels:** a kept candidate becomes a normal level file in editor format v4, with a `generated` field
  (template or source level, seed, metrics), plus its solution file. They go in `dev/lab/levelai/candidates/`, not
  `levels/`, until accepted.
- **Curation page** (`dev/levelai.html`, localhost only): a grid of candidates with a thumbnail, metrics and predicted
  stars; play its solution; play it yourself; rate it (1 to 5, plus "boring", "unfair", "too fiddly", "great");
  **Accept** copies it into `levels/` and opens it in the level editor for polish, title and hint. Ratings are saved,
  because Stage 7 trains on them.
- Done when: a batch overnight gives you candidates you would actually polish and ship.

### Stage 6: tools used after Go

- Actions get a step number: `{ "tool": "laser", "at": 240, "args": [...] }`. Held inputs (driving, rockets on W)
  become segments: `{ "input": "right", "from": 60, "to": 300 }`.
- The search space grows a lot. Keep it manageable by encoding a few segments, not frame-by-frame input, and by
  searching placement first, then timing with the placement fixed.
- Cars: `driveLevel` in `levelcheck.js` already drops a car in START and drives it. Generalize it into the action
  API: the drop point, then throttle segments.
- Time-based levels also need a **timing tolerance** in robustness (an action nudged ±6 steps), since humans can't hit
  a frame.
- Done when: the benchmark covers Road Trip, Off-Road, Stunt Show, Liftoff and Workshop.

### Stage 7: learned models

Only once Stages 2 to 5 have produced data: thousands of solved levels with their solutions, and your ratings.

- **Dataset export:** `batch.js` writes JSONL, one level per line: the rasterized layout, tools, solutions found,
  failed candidates (sampled), metrics and ratings. Kept in `dev/lab/levelai/data/` (large; probably not committed).
- **Model A, the placement proposer.** Input: the level as an 80 × 45 grid (20 px cells) with channels for static
  solids, loose bodies (one channel per material group), hazards, goal, ball, pickups, liquids, the ball's no-piece
  path, gravity direction, and the allowed tools. Output, per tool: a heatmap of where a piece goes, plus a small head
  for its other numbers (angle and length bins for walls, size for shapes, amount for liquids). It's a small CNN, a
  few hundred thousand parameters, so it trains on a CPU. It learns from the solver's solutions and is used as the
  solver's sampler, mixed with uniform sampling (for example 70 / 30) so it never shuts the search off from new ideas.
  **Measure:** simulations to first solve, with and without it, on levels held out from training. It earns its place
  only if it cuts that clearly.
- **Model B, the judge.** Predicts difficulty and your rating from the metrics and the layout. It replaces the Stage
  4 calibration once it beats it on held-out levels, and becomes part of the archive's score.
- **Training and export:** Python with PyTorch under `dev/levelai-train/` (its own requirements file; install
  through the gate). Export to ONNX, check that the browser output matches PyTorch's on test inputs, and vendor
  onnxruntime-web under `vendor/` for `proposer.js`.
- **Not in scope:** a network that generates whole levels (a GAN or diffusion model). With a few thousand levels it
  would learn less than templates plus the archive, and it still needs the solver to prove its output.

### Stage 8: for players

Two steps, in this order:

1. **Shipped pool.** A few hundred generated levels, lightly curated, shipped as level files with their solutions: a
   "Daily Level" picked by date, or an endless mode. No solving happens in the player's browser. A "Show solution"
   button replays the saved solution, which also serves as a hint feature for the campaign.
2. **Live generation.** The generator and solver run in a Web Worker in the player's browser with a time budget (for
   example 10 s), using only templates that solve quickly and the proposer network to keep the budget small. A level
   is shown only once solved. A seed in the address makes a generated level shareable.

Needs from earlier stages: physics in a Worker (Stage 0), the action API inside the game rather than only in dev
(Stage 1), and fast templates (Stage 5).

## Risks

- **Speed.** Everything depends on how many simulations per second a level allows. Stage 0 measures this before
  anything else is built. Heavy levels (lots of liquid, fire, TNT) may need shorter runs, fewer samples, or exclusion
  from the generator.
- **Solutions a human can't do.** Pixel-perfect placements or frame-perfect timing are solutions, but bad puzzles.
  The robustness check and the minimum score for it handle this; keep it strict.
- **Exploits.** The solver will find physics glitches: tunnelling, stacking pieces into a launch, pinching the ball
  between bodies. Those are worth finding (they are bugs in the game), but generated levels whose only solution is a
  glitch must be thrown away. Track them in a list and add a check per glitch.
- **The action API drifting from the real tools.** If it builds bodies its own way, solutions stop matching play.
  Shared code with `pointer.js` and the human recorder (Stage 1) prevent that.
- **Same results only in Chromium.** WebAssembly is exact everywhere, but the game's JS maths (`Math.sin`, etc.) may
  differ slightly between browsers. Solutions are found and checked in Chromium; robustness makes small differences
  harmless.
- **Boring levels.** Solvable and novel doesn't mean fun. Your ratings on the curation page are the only real signal;
  plan to rate a few hundred.

## Open questions for later

- What makes a level good for you? Examples of campaign levels you consider the best and the worst would give the
  judge (Stage 7) its first targets.
- How many generated levels do you want in the end: a few new packs for the campaign, or an endless supply?
- Should generated campaign levels keep their `generated` field after polish, or drop it?
- Is a "Show solution" or hint button wanted in the campaign? It comes almost free after Stage 1.
- For live generation in players' browsers, what's the acceptable wait and the oldest phone to support?

## Notes for agents working on this

- Follow `CLAUDE.md`: build through the gate, one test run at a time, big batches in the background with a cap on
  workers, stop servers and headless browsers when done.
- Check usage before each stage and before starting agents; pause at 96% of the 5-hour or weekly limit, as the
  global instructions say, and put that rule in every agent's brief.
- holelab must stay `[]` through Stage 1's refactor of `pointer.js`. After that, `checkSolutions()` must stay `[]`
  through every later change.

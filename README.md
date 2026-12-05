# Gravity Sketch — 2D Physics Drawing Sandbox

A single-file physics toy: draw shapes, ramps, ropes, soft jelly, water and sand in zero-G, then turn on gravity and watch it all come alive. Built on [Matter.js](https://brm.io/matter-js/), with collision chimes from [Tone.js](https://tonejs.github.io/).

## Run it

Open `index.html` in a browser. Everything else (Matter.js, Tone.js, Tailwind, Lucide icons) loads from CDNs, so you need an internet connection.

## Controls

- Pick a tool on the left, draw on the canvas.
- **Space** toggles gravity; the arrows in the top bar flip it or switch to zero-G.
- Right-click drag moves any object; **W** / **↑** fires manual thrusters.
- **Ctrl+Z** undoes the last thing you drew.
- Hold **R** (or the rewind button) to run time backwards; the bar at the bottom scrubs the last 10 seconds, replays in slow motion, or resumes from any moment.
- Sound starts muted; the speaker button in the top bar turns it on.
- Scenes autosave in the browser; Save/Load export and import JSON, Share copies a link with the scene in it.

## Toys

- **Bomb**: click to blast everything nearby. Power has its own slider; Brush Size sets the radius.
- **Black hole / white hole**: a gravity well that swallows or repels. Shift-click places the opposite kind.
- **Portals**: click twice for a linked orange and blue pair. Things come out at the speed they went in.
- **Note blocks**: static bars that play a note when hit. Pitch follows the height on screen, or pick one.
- **Acid and lava**: fluids that melt anything that moves. Walls, jelly and the challenge ball are safe.

## Challenges

The preset menu has five puzzles: get the golden ball into the goal with a limited number of pieces.
Undo gives a piece back, Retry snaps everything back without losing your pieces, and solved levels get a tick.

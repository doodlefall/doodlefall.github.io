# Gravity Sketch — 2D Physics Drawing Sandbox

A single-file physics toy: draw shapes, ramps, ropes, soft jelly, water and sand in zero-G, then turn on gravity and watch it all come alive. Built on [Matter.js](https://brm.io/matter-js/), with collision chimes from [Tone.js](https://tonejs.github.io/).

## Run it

Open `index.html` in a browser. Everything else (Matter.js, Tone.js, Tailwind, Lucide icons) loads from CDNs, so you need an internet connection.

## Controls

- Pick a tool on the left, draw on the canvas.
- **Space** toggles gravity; the arrows in the top bar flip it or switch to zero-G.
- Right-click drag moves any object; **W** / **↑** fires manual thrusters.
- **Ctrl+Z** undoes the last thing you drew.
- Scenes autosave in the browser; Save/Load export and import JSON, Share copies a link with the scene in it.

# box2d3-wasm 7.0.1, compat build

Box2D v3 compiled to WebAssembly, for the port from Matter.js (`docs/box2d-port.md`). Served with the site
rather than from a CDN, so the game doesn't depend on one being up.

- **What:** the `compat` build: one thread, no SIMD, so it runs in any browser without the cross-origin
  isolation headers that the threaded `deluxe` build needs.
- **Where from:** the npm package `box2d3-wasm@7.0.1`, files `build/dist/es/entry-compat.mjs` and
  `build/dist/es/compat/Box2D.compat.{mjs,wasm}`, unchanged. Each matched the SHA-256 that jsDelivr lists for
  the package.
- **Licences:** MIT. `LICENSE` is the wasm bindings' (Alex Birch & Erik Sombroek), `LICENSE-box2d` Box2D's own
  (Erin Catto).
- **Loading:** `import Box2DFactory from '/vendor/box2d3-wasm/entry-compat.mjs'`, then
  `const box2d = await Box2DFactory()`. The loader finds the `.wasm` next to its own file.

To update, replace the three files with the same ones from a newer version of the package, and change the
version above. `js/physics/box2d/contacts.js` reads contact data and events from the heap by this file's struct
layouts: run `(await import('/js/dev/steplab.js')).contactReads('pile-lava')` (and a few other scenes) after
replacing it; every `diffs` must be `[]`.

// Box2D v3, the physics engine: a WebAssembly module (vendor/box2d3-wasm), fetched and started here before any
// other module runs, so the rest of the game can use it as if it had always been there. index.html starts
// downloading it before the page's other scripts.
export const box2d = await (await import('../../../vendor/box2d3-wasm/entry-compat.mjs')).default();

// Box2D works in metres and tunes its tolerances for things 0.1 to 10 m across. The game measures in
// pixels; at 40 px to the metre its tolerances fit things the size the game draws them, and positions
// stay in pixels.
export const PX_PER_METRE = 40;
box2d.b2SetLengthUnitsPerMeter(PX_PER_METRE);

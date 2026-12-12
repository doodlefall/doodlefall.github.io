// Which physics engine runs: Box2D v3, unless the address asks for Matter.js with ?engine=matter (the fallback
// for one release, docs/box2d-port.md stage 5). Box2D is a WebAssembly module (vendor/box2d3-wasm), fetched
// and started here before any other module runs, so the rest of the game can use it as if it had always
// been there; index.html starts downloading it before the page's other scripts. Under Matter none of it is
// downloaded.
export const usingBox2D = new URLSearchParams(location.search).get('engine') !== 'matter';

// The module's functions (b2CreateWorld and the rest), or null under Matter
export const box2d = usingBox2D
    ? await (await import('../../../vendor/box2d3-wasm/entry-compat.mjs')).default()
    : null;

// Box2D works in metres and tunes its tolerances for things 0.1 to 10 m across. The game measures in
// pixels; at 40 px to the metre its tolerances fit things the size the game draws them, and positions
// stay in pixels.
export const PX_PER_METRE = 40;
if (box2d) box2d.b2SetLengthUnitsPerMeter(PX_PER_METRE);

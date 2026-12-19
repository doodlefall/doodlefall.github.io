// Loads the particle liquid's solver, liquid.wasm: built from native/liquid/liquid.c by dev/build-liquid.py and
// checked in, so the game needs no build step (docs/particle-liquids.md). The module needs no imports; each
// instance is one liquid with its own memory.
//     await loadLiquid();                 // once, before the first instance
//     const lq = newLiquidInstance();     // its exports: lq_init, lq_add, lq_step, ... and memory
// Works in the browser and under Node (where fetch can't read a file: URL).
let compiled = null;

export async function loadLiquid() {
    if (compiled) return compiled;
    const url = new URL('./liquid.wasm', import.meta.url);
    let bytes;
    if (url.protocol === 'file:') {
        const fs = 'node:fs/promises';   // a variable, so a bundler or the browser never resolves it
        bytes = await (await import(fs)).readFile(url);
    } else {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`liquid.wasm: ${response.status}`);
        bytes = await response.arrayBuffer();
    }
    compiled = await WebAssembly.compile(bytes);
    return compiled;
}

export function liquidLoaded() {
    return compiled !== null;
}

export function newLiquidInstance() {
    if (!compiled) throw new Error('Call loadLiquid() first');
    return new WebAssembly.Instance(compiled, {}).exports;
}

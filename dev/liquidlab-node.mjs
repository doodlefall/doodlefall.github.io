// The liquid lab under Node 22: the fixed scenes' fingerprints on the WebAssembly solver (they must equal the ones
// Chrome gives, on the PC and on the phone), and optionally times and measures.
// Usage: node dev/liquidlab-node.mjs [fingerprints|time|measures|parts|check] ...
//     node dev/liquidlab-node.mjs fingerprints
//     node dev/liquidlab-node.mjs time wasm        (or script; pool sizes as in lab.timeAll)
//     node dev/liquidlab-node.mjs measures
const lab = await import('../js/dev/liquidlab/lab.js');
await lab.ready();
const [what = 'fingerprints', solver = 'wasm'] = process.argv.slice(2);
const opts = { solver, radius: 5.8 };
if (what === 'fingerprints') console.log(JSON.stringify(lab.fingerprints(), null, 1));
else if (what === 'time') console.table(lab.timeAll(undefined, opts));
else if (what === 'measures') console.table(lab.measures({ radius: 5.8 }));
else if (what === 'parts') console.table(['pool1500', 'pool5000', 'pool10000'].map(n => lab.parts(n, opts)));
else if (what === 'check') console.table(await (await import('../js/dev/liquidlab/checks.js')).report());
else console.log('Usage: node dev/liquidlab-node.mjs [fingerprints|time|measures|parts] [wasm|script]');

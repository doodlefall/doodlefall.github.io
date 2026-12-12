// Random numbers for what moves: where a melting block's drops go, how hard shards fly, which drops a splash
// uses up. They come from Math.random, like the rest of the game's; a test bench can give them a seeded
// stream of their own (js/dev/firelab.js), so a scene repeats to the bit however many random numbers the
// drawing takes (sparks, smoke) and however often a frame is drawn. Drawing-only randomness stays on
// Math.random.
let stream = null;

export function physicsRandom() {
    return stream ? stream() : Math.random();
}

// seed: a number for a repeatable stream (mulberry32), or null for Math.random again
export function seedPhysicsRandom(seed) {
    if (seed === null || seed === undefined) {
        stream = null;
        return;
    }
    let s = seed | 0;
    stream = () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

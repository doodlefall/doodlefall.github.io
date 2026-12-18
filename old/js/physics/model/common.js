// Helpers the body model shares, after Matter.js 0.19's Common (MIT), step for step, so bodies come out as
// Matter made them.

// Copies the fields of every source onto obj, in order, and returns obj. A plain object ({...}) is copied
// field by field into the plain object obj already has there, or a new one, so obj never shares it; any
// other value (arrays included) is shared. As in Matter, deep may be left out (it is then the first source):
// extend(obj, sourceA, sourceB...), extend(obj, true, sourceA...); extend(obj, false, ...) copies shallow.
export function extend(obj, deep) {
    let argsStart;
    let deepClone;
    if (typeof deep === 'boolean') {
        argsStart = 2;
        deepClone = deep;
    } else {
        argsStart = 1;
        deepClone = true;
    }
    for (let i = argsStart; i < arguments.length; i++) {
        const source = arguments[i];
        if (!source) continue;
        for (const prop in source) {
            const value = source[prop];
            if (deepClone && value && value.constructor === Object) {
                if (!obj[prop] || obj[prop].constructor === Object) {
                    obj[prop] = obj[prop] || {};
                    extend(obj[prop], deepClone, value);
                } else {
                    obj[prop] = value;
                }
            } else {
                obj[prop] = value;
            }
        }
    }
    return obj;
}

export function clamp(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
}

export function sign(value) {
    return value < 0 ? -1 : 1;
}

// ---- The colour a new body gets -------------------------------------------------------------------
// Matter gave every new loose body a colour (body.render.fillStyle) picked by its own seeded random
// numbers. The game draws bodies its own way and never reads it, but Rewind and saving copy the field, so
// it is picked the same way, from the same sequence: one number per loose body made, from seed 0 on a
// fresh page.
let seed = 0;

export function randomSeed() {
    return seed;
}

export function setRandomSeed(value) {
    seed = value;
}

function random() {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
}

export function choose(choices) {
    return choices[Math.floor(random() * choices.length)];
}

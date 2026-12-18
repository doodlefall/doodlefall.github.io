// Ids for bodies, their parts and joints: one counter for all of them, used up in the order things are made,
// as Matter.js's Common.nextId did (bodies, parts and joints shared it). Fracture and other randomness that
// starts from an id depend on that order. The test benches (js/dev/) set it with setNextId, so a scene gets
// the same ids, and so the same random numbers, on every run.
let next = 0;

export function nextId() {
    return next++;
}

export function setNextId(id) {
    next = id;
}

// How acid wears metal away where it is wet, and eats through it (physics/etch.js has the pits). A stub for now:
// acid.js shrinks etched things evenly, as it does everything else.

// b was bitten this step (acid.js flushAcid): change its shape for it, if this module does. True: it did (or
// chose to leave it as it is), and acid.js doesn't shrink it.
export function etchShape(b) {
    return false;
}

// What of b's shape this module changed, as plain data, for Rewind and Retry (acid.js acidSnapshot); null: nothing
export function etchShapeSnapshot(b) {
    return null;
}

// b's shape back as it was when etchShapeSnapshot gave data (null: whole again)
export function etchShapeRestore(b, data) {}

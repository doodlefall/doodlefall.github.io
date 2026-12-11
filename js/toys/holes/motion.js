// Holes on the move: thrown and drifting, pulling each other and merging; on a rail; fixed to a body.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)

export const motionFeature = {};

// The player let go of a hole they were dragging with the grab tool. velocity: how fast the pointer was
// moving it, px a step (input/pointer.js)
export function holeDropped(well, velocity) {}

// The player is dragging on from where the hole tool has just placed this hole: pt is the pointer now
// (input/pointer.js calls this on every move, and holePlaced once the button is let go)
export function holeDragged(well, pt) {}

export function holePlaced(well) {}

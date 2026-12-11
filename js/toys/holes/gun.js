// The hole gun: it shoots a tiny, short-lived hole that eats a tunnel through whatever it crosses.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)

export const gunFeature = {};

// The hole gun tool's press and release (input/pointer.js). Between the two, state.gunStart is where the
// press was; the tool's power is state.gunPower.
export function gunPointerDown(pt) {}

export function gunPointerUp(pt) {}

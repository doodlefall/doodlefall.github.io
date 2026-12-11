// What a hole has eaten: the list of it, and spitting it all back out.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)

export const bellyFeature = {};

// What this hole has eaten so far, biggest share first: [{ material, count, area }] (material as in a
// meal: a material's name, 'plain', or a liquid's kind)
export function bellyOf(well) {
    return [];
}

// Throws everything the hole has eaten back out around it. Returns how many things came out.
export function spitOut(well) {
    return 0;
}

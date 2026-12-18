// How big a hole is and how hard it pulls. Everything that needs one of these numbers asks here, so a
// hole that grows (life.js sets well.boost) grows in every way at once.
//
// What life.js keeps on a hole changes the numbers here: boost (strength gained by eating), wane (strength
// lost starving), chill (0 to 1, from ice) and winded (steps left after a burp). A hole with none of them
// gets exactly the numbers holes have always had.

const WANE_LEAVES = 0.08; // strength a waning hole keeps at the least: it never pulls nothing at all
const SPECK = 0.3; // how small a hole about to evaporate is, next to what its strength alone would make it
const CHILL_SAPS = 0.5; // the share of its pull a fully chilled hole loses
const WINDED_SAPS = 0.8; // the share of its pull a winded hole loses...
const WINDED_EASES = 30; // ...which comes back over its last steps winded (half a second)
const DISC_GROWS = 0.12; // the disc is this much wider for each point of strength gained

// How much hole there is: as strong as it was made, plus what it has gained by eating, less what it has
// lost starving
function bulkOf(well) {
    const bulk = well.strength + (well.boost || 0);
    return well.wane > 0 ? Math.max(WANE_LEAVES, bulk - well.wane) : bulk;
}

// A waning hole shrinks faster than its strength: 1 at its placed size, SPECK when nothing is left
function witherOf(well) {
    return SPECK + (1 - SPECK) * Math.min(1, bulkOf(well) / well.strength);
}

// How hard the hole pulls now: by its size, weaker while it is chilled or winded
export function powerOf(well) {
    let power = bulkOf(well);
    if (well.chill > 0) power *= 1 - CHILL_SAPS * Math.min(1, well.chill);
    if (well.winded > 0) power *= 1 - WINDED_SAPS * Math.min(1, well.winded / WINDED_EASES);
    return power;
}

// The core: what reaches it is eaten (px)
export function horizonOf(well) {
    const horizon = 10 + bulkOf(well) * 6;
    return well.wane > 0 ? horizon * witherOf(well) : horizon;
}

// How big the hole is drawn (px): its glow reaches about 2.4 times this for a black hole, 1.6 for a white one
export function lookSizeOf(well) {
    const size = 26 + bulkOf(well) * 12;
    return well.wane > 0 ? size * witherOf(well) : size;
}

// How big it was drawn when it was placed, before it grew or shrank (px)
export function placedSizeOf(well) {
    return 26 + well.strength * 12;
}

// The accretion disc: orbits decay inside it, and a starving hole reaches no further (px)
export function discOf(well) {
    return well && well.boost > 0 ? 220 * (1 + DISC_GROWS * well.boost) : 220;
}

// How far the pull is felt at all (px). A hole can be given a shorter range of its own (a shot from the
// hole gun tugs only at what it passes). A hole that has grown pulls harder but no further: what was out
// of its reach stays out of it, so it can't grow its way through a whole scene.
export function reachOf(well) {
    return well.range || 650;
}

// Which way and how hard a black hole swirls what it pulls: 1 as holes always have, 0 a straight pull,
// negative the other way round
export function spinOf(well) {
    return well.spin === undefined ? 1 : well.spin;
}

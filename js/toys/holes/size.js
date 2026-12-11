// How big a hole is and how hard it pulls. Everything that needs one of these numbers asks here, so a
// hole that grows (life.js sets well.boost) grows in every way at once.

// How strong the hole is now: as it was made, plus what it has gained by eating
export function powerOf(well) {
    return well.strength + (well.boost || 0);
}

// The core: what reaches it is eaten (px)
export function horizonOf(well) {
    return 10 + powerOf(well) * 6;
}

// How big the hole is drawn (px): its glow reaches about 2.4 times this for a black hole, 1.6 for a white one
export function lookSizeOf(well) {
    return 26 + powerOf(well) * 12;
}

// The accretion disc: orbits decay inside it, and a starving hole reaches no further (px)
export function discOf() {
    return 220;
}

// How far the pull is felt at all (px). A hole can be given a shorter range of its own (a shot from the
// hole gun tugs only at what it passes).
export function reachOf(well) {
    return well.range || 650;
}

// Which way and how hard a black hole swirls what it pulls: 1 as holes always have, 0 a straight pull,
// negative the other way round
export function spinOf(well) {
    return well.spin === undefined ? 1 : well.spin;
}

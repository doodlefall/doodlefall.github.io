// What reactions leave, and how many of each the world holds at most (docs/material-framework.md, stage 4, part B).
// Values only: the code that makes each product reads its kind and its budget here, and counts the product where it
// always has (each count is its own pass, at its own moment in a tick; gathering them is a named change, R3).

// The kind each reaction leaves.
export const PRODUCTS = {
    ember: 'charcoal', // a body that leaves charcoal burns down to embers of it, crumbs and lumps (burning.js)
    lump: 'tar', // a body that leaves tar melts into drops of it, or a lump when there is no room (burning.js, fuels.js)
    tar: 'tar', // the drops a burning heap of rubber drips (fuels.js)
    cinder: 'cinder', // the glowing grit charcoal crumbles into (fuels.js)
    pebble: 'stone', // what lava leaves on ice (materials.js)
    slag: 'slag', // the grains acid leaves of what it ate (acid.js)
    steam: 'steam', // what water boiled by lava leaves (materials.js)
};

// How many of each the world holds at most: past it, a reaction leaves something cheaper or nothing.
export const BUDGETS = {
    remains: 40, // bodies fires have left (embers, crumbs, lumps): past it, embers give ash (burning.js)
    ash: 90, // grains of ash alive (burning.js)
    tar: 120, // drops of tar (fuels.js)
    lumps: 16, // lumps of tar (fuels.js)
    cinders: 120, // cinders: past it, what would crumble into them leaves ash (fuels.js)
    slag: 160, // grains of slag (acid.js)
    moltenGlass: 200, // drops of molten glass (glassworks.js)
    beads: 80, // glass beads (glassworks.js)
    dew: 120, // drops made from steam at once (gas.js)
    sparks: 64, // sparks in the air at once, from all fires and coal (sparks.js)
    debris: 700, // bits of debris drawn at once (fracture.js)
};

// The gases of the gas field (physics/gas.js): each a layer of the field, in the registry's order, which is the
// order of the field's layers. What each property means is in schema.js.
//   rise and full: it rises this many cells a second, the less the more of it the cell above already holds, and none
//     into a cell this full: gas under a ceiling makes a layer that grows downward, and a cup fills from the top until
//     it spills out under the rim (hydrogen is so light that a little fills a cup: a 40x40 block of metal fills about a
//     hundred cells)
//   halfLife: steam, smoke and fumes thin out as they rise (smoke under a ceiling, or with no gravity, lingers: gas.js)
//   look: drawn by render/gas.js

export const GASES = {
    steam: {
        phase: 'gas',
        rise: 6, full: 4, spread: 0.06, halfLife: 6, cap: 3000,
        look: { rgb: [236, 241, 247], most: 0.8, half: 1.6 }
    },
    smoke: {
        phase: 'gas',
        rise: 3.5, full: 3, spread: 0.05, halfLife: 5, cap: 3000,
        look: { rgb: [150, 143, 137], most: 0.88, half: 0.45 }
    },
    // Black smoke (rubber)
    soot: {
        phase: 'gas',
        rise: 3.5, full: 3, spread: 0.05, halfLife: 5, cap: 3000,
        look: { rgb: [58, 50, 46], most: 0.94, half: 0.35 }
    },
    fumes: {
        phase: 'gas',
        rise: 2, full: 3, spread: 0.08, halfLife: 4, cap: 1500,
        look: { rgb: [212, 236, 140], most: 0.55, half: 1.4 }
    },
    hydrogen: {
        phase: 'gas',
        rise: 14, full: 0.5, spread: 0.12, halfLife: 40, cap: 1500,
        look: { rgb: [214, 232, 255], most: 0.16, half: 0.5 }
    }
};

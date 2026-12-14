// Per-cell rules (material grid, stage 4c, docs/material-grid.md): how the cells of a material behave, as data, by
// the state a cell is in. physics/grid.js reads them; a material without rows of its own takes CHARS'. Rates are in px
// and seconds, so they hold at any cell size.
//
//   unlit:    catchesAlone: past its lighting point by this, a cell catches with no fire next to it (lava on another
//             part of it); else it catches from a burning or smouldering neighbour once past its lighting point
//   burning:  eat: a cell burns from more than one side, so it lasts burnTime x its size x this (the whole-body model's
//             thickness); lick: px a second the flames' heat reaches the cells round it, up, along and down
//   spent:    seconds it smoulders on as char before it falls away, while the thing burns; heat: how hot, as a share
//             of the fire's heat; holds: what char holds, as a share of fresh (breaks run along weak cells)
//   stress:   a heat step of 1 between a cell and its neighbours weakens it 1 + this times (a quench)
//   wet:      a drop of water wets the cells within 12 px of where it lands by `drop` (1 soaked) and cools them to
//             `cools`; a cell wetter than `blocks` doesn't catch, burn or smoulder. It dries `drying` a second in the
//             air and `heat` a second for each unit of its heat (the drying cools it, 4 x what boils off), and a
//             fire beside it dries it as if it ate in `fireDries` px a second, so a doused stretch takes as long to
//             dry out at any cell size

// Things that char as they burn: wood, coal, charcoal
const CHARS = {
    unlit: { catchesAlone: 0.5 },
    burning: { eat: 2, lick: { up: 40, side: 12, down: 4 } },
    spent: { seconds: 2, heat: 0.8, holds: 0.05 },
    stress: 4,
    wet: { drop: 1, cools: 0.2, blocks: 0.15, drying: 0.045, heat: 0.45, fireDries: 3 }
};

// Rubber (material grid stage 5e): it doesn't char. A cell burnt out melts away in a moment (it went into the tar it
// dripped as it burnt: fuels.js), and its flames lick on fast: a rubber fire runs over it.
const MELTS = {
    ...CHARS,
    unlit: { catchesAlone: 0.3 },
    burning: { eat: 2, lick: { up: 60, side: 24, down: 8 } },
    spent: { seconds: 0.3, heat: 0.5, holds: 0 }
};

// Paper (a block of it: a stack, a book): its flames run over it fast, each layer burns through in moments and
// chars to a thin black film that flakes away almost at once (into ash: it leaves no embers)
const FLAKES = {
    ...CHARS,
    unlit: { catchesAlone: 0.3 },
    burning: { eat: 0.6, lick: { up: 90, side: 30, down: 10 } },
    spent: { seconds: 0.6, heat: 0.5, holds: 0.02 }
};

// Coal: as what chars, but each cell burns about three times as fast as its whole-body burnTime says (as wood was
// sped up, so a big lump visibly burns down: 2026-12-14)
const GLOWS = {
    ...CHARS,
    burning: { eat: 0.6, lick: CHARS.burning.lick }
};

export const CELL_RULES = {
    paper: FLAKES,
    wood: CHARS,
    coal: GLOWS,
    charcoal: CHARS,
    rubber: MELTS
};

export function cellRulesOf(material) {
    return CELL_RULES[material] || CHARS;
}

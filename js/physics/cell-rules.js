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

// Things that char as they burn: wood, coal, charcoal
const CHARS = {
    unlit: { catchesAlone: 0.5 },
    burning: { eat: 2, lick: { up: 40, side: 12, down: 4 } },
    spent: { seconds: 4, heat: 0.8, holds: 0.05 },
    stress: 4
};

export const CELL_RULES = {
    wood: CHARS,
    coal: CHARS,
    charcoal: CHARS
};

export function cellRulesOf(material) {
    return CELL_RULES[material] || CHARS;
}

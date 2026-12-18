// Per-cell rules (material grid, stage 4c, docs/material-grid.md): how the cells of a material behave, by the state a
// cell is in. The rule sets and what each number means are in js/matter/cell-rules.js; a kind names its set as its
// cellRules (js/matter/solids.js). physics/grid.js reads them here.
import { CHARS } from '../matter/cell-rules.js';
import { CELL_RULES } from '../matter/tables.js';

export { CELL_RULES };

export function cellRulesOf(material) {
    return CELL_RULES[material] || CHARS;
}

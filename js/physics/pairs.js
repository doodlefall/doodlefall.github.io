// The pair rules (js/matter/pairs.js) as one table by the two kinds' numbers (docs/material-framework.md, stage 4).
// A thing's contact kind is its drop kind's id, SOLID (a body of a material) or THING (neither). The cell of two
// contact kinds holds the rule's function with the two put in the order the rule names them, or nothing.

import { KIND_COUNT, KIND_NAMES, idOf, isKind, kindOf } from '../matter/registry.js';

export const SOLID = KIND_COUNT;
export const THING = KIND_COUNT + 1;
const N = KIND_COUNT + 2;

// The contact kind of a body's customMeta (-1: a drop of a kind there isn't, which no rule names)
export function contactKind(meta) {
    return meta.fluidKind ? idOf(meta.fluidKind) : meta.material ? SOLID : THING;
}

// A contact kind's name: the drop kind's, 'solid' or 'thing'
export function contactName(id) {
    return id === SOLID ? 'solid' : id === THING ? 'thing' : KIND_NAMES[id];
}

// The contact kinds there are: every drop kind in the registry's order, then SOLID and THING
export function contactKinds() {
    const out = [];
    for (let id = 0; id < KIND_COUNT; id++) if (kindOf(KIND_NAMES[id]).phase === 'drop') out.push(id);
    out.push(SOLID, THING);
    return out;
}

// How closely a side of a row names a contact kind: 2 for the kind itself, 1 for 'fuel', 0 for not at all
function fits(side, id) {
    if (side === 'solid') return id === SOLID ? 2 : 0;
    if (side === 'thing') return id === THING ? 2 : 0;
    if (id === SOLID || id === THING) return 0;
    if (side === 'fuel') return kindOf(KIND_NAMES[id]).fuel === true ? 1 : 0;
    return idOf(side) === id ? 2 : 0;
}

// The row that fits two contact kinds best, and whether it names them the other way round: { row, swapped } or null.
// Two rows that fit equally well (both with a rule or null) are a fault: faults gets a line.
function bestRow(rows, i, j, faults) {
    let best = null;
    let bestScore = 0;
    let tie = null;
    for (const row of rows) {
        const [x, y] = row;
        const ahead = fits(x, i) && fits(y, j) ? fits(x, i) + fits(y, j) : 0;
        const back = fits(x, j) && fits(y, i) ? fits(x, j) + fits(y, i) : 0;
        const score = Math.max(ahead, back);
        if (score === 0) continue;
        if (score > bestScore) {
            best = { row, swapped: ahead < back };
            bestScore = score;
            tie = null;
        } else if (score === bestScore) tie = row;
    }
    if (tie && faults) faults.push(`[${best.row[0]}, ${best.row[1]}] and [${tie[0]}, ${tie[1]}] both fit ${contactName(i)} with ${contactName(j)}`);
    return best;
}

// The rows' kinds all exist (a drop kind, 'solid', 'thing' or 'fuel'), and no two rows fit a pair equally well
export function pairFaults(rows, where) {
    const faults = [];
    for (const [x, y] of rows) {
        for (const side of [x, y]) {
            const ok = side === 'solid' || side === 'thing' || side === 'fuel' || (isKind(side) && kindOf(side).phase === 'drop');
            if (!ok) faults.push(`${where}: the rule [${x}, ${y}] names ${side}, which is no drop kind, 'solid', 'thing' or 'fuel'`);
        }
    }
    const kinds = contactKinds();
    for (const i of kinds) for (const j of kinds) bestRow(rows, i, j, faults);
    return [...new Set(faults)];
}

// One table: handlers maps a rule's name to its function (a row whose function isn't there yet counts as no row:
// a copy of the code under dev/lab/ that never ran the start-up calls has no fuel rules, as before). Each cell is
// (a, b, contact) => the rule on them in its order, or null. With handlers null, the cells are labels instead
// ('rule(a, b) {numbers}'), for mattercheck.
export function compilePairs(rows, handlers) {
    const table = new Array(N * N).fill(null);
    const usable = handlers ? rows.filter(row => row[2] === null || typeof handlers[row[2]] === 'function') : rows;
    const kinds = contactKinds();
    for (const i of kinds) {
        for (const j of kinds) {
            const best = bestRow(usable, i, j, null);
            if (!best || best.row[2] === null) continue;
            const [, , rule, numbers] = best.row;
            if (!handlers) {
                table[i * N + j] = `${rule}(${best.swapped ? 'b, a' : 'a, b'})${numbers ? ' ' + JSON.stringify(numbers) : ''}`;
                continue;
            }
            const fn = handlers[rule];
            const nums = numbers ? Object.freeze({ ...numbers }) : undefined;
            table[i * N + j] = best.swapped ? (a, b, contact) => fn(b, a, contact, nums) : (a, b, contact) => fn(a, b, contact, nums);
        }
    }
    return table;
}

// The cell for two contact kinds (null if either is -1)
export function cellOf(table, ka, kb) {
    return ka < 0 || kb < 0 ? null : table[ka * N + kb];
}

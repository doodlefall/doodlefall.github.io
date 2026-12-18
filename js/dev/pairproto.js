// A throwaway: the hot rule of the materials pair pass on flat typed arrays, timed against a copy of today's code
// (docs/material-framework.md, stage 0). It answers one question: how much of a step would the framework's flat
// arrays save in the pair pass, on this machine? Nothing here is wired into the game, and the game doesn't load it:
//     const pp = await import('/js/dev/pairproto.js');
//     await pp.measure('pile-lava', 20);     // ms a tick for each version, their speed-up, ms a step saved
//     await pp.today('pile-lava', 20);       // what today's whole pair pass costs in a step (the profiler's samples)
// The rule: two solid things touching (materials.js touchSolids: cover twice, touchFire, conduct). Two versions:
// - ref: a copy of today's code, reading bodies and customMeta as the game does;
// - flat: the same sums on typed arrays by a body's slot, material properties in typed arrays by a material's
//   number, the pairs as two slot numbers in an Int32Array.
// After every materials tick of a fire lab scene the touching pairs are captured (eachContact) and both versions
// run on them REPEAT times, in turns, each into its own scratch arrays. Their results must be equal to the last
// bit (equal: true), or the timing means nothing. gather is the cost of filling the flat arrays from the bodies
// each tick: the framework keeps state in the arrays, so that cost goes; a halfway design would pay it.
// Left out of both versions: reading where two bodies touch for one that holds cells (a few calls into Box2D:
// needPoint counts the pairs that would), and every other rule (lava, water, sand and ash on a solid, drops of
// fuel, drops on drops: byRule counts them).
import { Composite, world } from '../core/engine.js';
import { state } from '../core/state.js';
import { eachContact } from '../physics/contacts.js';
import { gridable } from '../physics/grid.js';
import { DT, heatStoreOf, sideOf, upward } from '../physics/heat.js';
import { MATERIALS, burningBodies, materialOf } from '../physics/materials.js';
import * as fire from './firelab.js';
import { profile } from './firespeed.js';

// (as materials.js)
const TOUCH_SHARE = 0.5;
const CONTACT_HEAT = 0.06;
const FLAME_DOWN = 0.3;
const FLAME_HEAT = 0.3;
const NOTHING_ON = 99;
const REPEAT = 4;
const SEED = 20240229;

function seeded(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const pause = () => new Promise(done => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => done();
    channel.port2.postMessage(0);
});

// ---- Scratch: what the pass writes, one set for each version ----------------------------------------------
const FIELDS = ['cover', 'roof', 'fireOn', 'takes', 'feed', 'depth', 'srcHeat', 'srcX', 'srcY', 'load', 'loadTop', 'loadX', 'loadY'];
function makeScratch(n) {
    const s = { n, flows: 0, takers: 0 };
    for (const f of FIELDS) s[f] = new Float64Array(n);
    s.flowFrom = new Int32Array(1024);
    s.flowTo = new Int32Array(1024);
    s.flowHeat = new Float64Array(1024);
    s.flowTop = new Float64Array(1024);
    s.takerAt = new Int32Array(n);
    return s;
}

function clearScratch(s, n) {
    for (const f of FIELDS) if (f !== 'depth') s[f].fill(0, 0, n);
    s.depth.fill(NOTHING_ON, 0, n);
    s.flows = 0;
    s.takers = 0;
}

function growFlows(s) {
    for (const f of ['flowFrom', 'flowTo', 'flowHeat', 'flowTop']) {
        const bigger = new s[f].constructor(s[f].length * 2);
        bigger.set(s[f]);
        s[f] = bigger;
    }
}

// ---- ref: today's code, copied (materials.js cover, touchFire, conduct, touchSolids) ----------------------
let upNow = null;
let burning = null;
let R = null; // ref's scratch
let needPoint = 0;

function under(a, b) {
    if (!upNow) return false;
    const d = upNow.vertical ? a.position.y - b.position.y : a.position.x - b.position.x;
    return -d * upNow.up > 2;
}

function refCover(b, slot, other, length) {
    R.cover[slot] += length;
    if (!upNow) return;
    const along = (upNow.vertical ? other.position.y - b.position.y : other.position.x - b.position.x) * upNow.up;
    const across = Math.abs(upNow.vertical ? other.position.x - b.position.x : other.position.y - b.position.y);
    if (along > across) {
        R.roof[slot] += length;
        if (burning.has(other) && materialOf(other) && materialOf(other).seals) R.fireOn[slot] += length;
        if (!other.isStatic && !(other.customMeta && other.customMeta.isFluid)) {
            R.load[slot] += other.mass;
            if (other.mass > R.loadTop[slot]) {
                R.loadTop[slot] = other.mass;
                R.loadX[slot] = other.position.x;
                R.loadY[slot] = other.position.y;
            }
        }
    }
    if (along > 0.5 * across) {
        const depth = (other.customMeta.depth || 0) + 1;
        if (depth < R.depth[slot]) R.depth[slot] = depth;
    }
}

function refSource(slot, heat, x, y) {
    if (slot === undefined || !(heat > R.srcHeat[slot])) return;
    R.srcHeat[slot] = heat;
    R.srcX[slot] = x;
    R.srcY[slot] = y;
}

function refConduct(a, ma, matA, b, mb, matB, length, sa, sb) {
    const ha = ma.heat || 0;
    const hb = mb.heat || 0;
    if (!a._grid && !b._grid && Math.abs(ha - hb) < 0.005) return;
    if (ha < 0.005 && hb < 0.005 && !(ma.hottest >= 0.005) && !(mb.hottest >= 0.005)) return;
    if (gridable(a) || gridable(b)) needPoint++; // (today: where they touch is read from Box2D here, and each side's heat there)
    if (Math.abs(ha - hb) < 0.005) return;
    const aHot = ha > hb;
    const hot = aHot ? a : b;
    const cold = aHot ? b : a;
    const onFire = burning.has(hot);
    if (hot.customMeta.terrain && !onFire) return;
    if (burning.has(cold) && !cold._grid) return;
    const sh = heatStoreOf(hot, aHot ? matA : matB);
    const sc = heatStoreOf(cold, aHot ? matB : matA);
    let through = CONTACT_HEAT * (aHot ? matA : matB).conduct;
    if (onFire) through = Math.max(through, FLAME_HEAT * hot.customMeta.fireStrength);
    const q = Math.abs(ha - hb) * Math.min(through * length * DT, (sh * sc) / (sh + sc)) * (onFire && under(cold, hot) ? FLAME_DOWN : 1);
    const slot = aHot ? sb : sa;
    if (!(R.takes[slot] > 0)) {
        R.takes[slot] = 0;
        R.takerAt[R.takers++] = slot;
    }
    R.takes[slot] += q;
    if (R.flows === R.flowFrom.length) growFlows(R);
    const f = R.flows++;
    R.flowFrom[f] = aHot ? sa : sb; // (today: the hot body itself)
    R.flowTo[f] = slot;
    R.flowHeat[f] = q;
    R.flowTop[f] = aHot ? ha : hb;
}

function refTouchFire(a, ma, matA, b, mb, matB, length, sa, sb) {
    if (ma.burning && !mb.burning) refSource(sb, ma.heat, a.position.x, a.position.y);
    else if (mb.burning && !ma.burning) refSource(sa, mb.heat, b.position.x, b.position.y);
    if (ma.burning && mb.burning && (!ma.cutFrom || ma.cutFrom !== mb.cutFrom)) {
        const toA = (mb.heat || 0) * Math.min(1, b.area / a.area);
        const toB = (ma.heat || 0) * Math.min(1, a.area / b.area);
        if (toA > R.feed[sa]) R.feed[sa] = toA;
        if (toB > R.feed[sb]) R.feed[sb] = toB;
    } else if (!!ma.burning !== !!mb.burning) {
        const lit = ma.burning ? a : b;
        const cold = ma.burning ? b : a;
        const slot = ma.burning ? sb : sa;
        const flame = (lit.customMeta.fireStrength || 0) * (under(cold, lit) ? FLAME_DOWN : 1);
        if (flame > R.feed[slot]) R.feed[slot] = flame;
    }
    refConduct(a, ma, matA, b, mb, matB, length, sa, sb);
}

function refPass(pairA, pairB, count) {
    for (let i = 0; i < count; i++) {
        const a = pairA[i];
        const b = pairB[i];
        const ma = a.customMeta;
        const mb = b.customMeta;
        const matA = ma.material ? MATERIALS[ma.material] : null;
        const matB = mb.material ? MATERIALS[mb.material] : null;
        const length = TOUCH_SHARE * Math.min(sideOf(a), sideOf(b));
        const sa = ma.slot;
        const sb = mb.slot;
        if (matA) refCover(a, sa, b, length);
        if (matB) refCover(b, sb, a, length);
        if (matA && matB) refTouchFire(a, ma, matA, b, mb, matB, length, sa, sb);
    }
}

// ---- flat: the same on typed arrays ----------------------------------------------------------------------
const NAMES = Object.keys(MATERIALS);
const MAT_NUMBER = new Map(NAMES.map((name, i) => [name, i]));
const matConduct = Float64Array.from(NAMES, n => MATERIALS[n].conduct);
const matSeals = Uint8Array.from(NAMES, n => (MATERIALS[n].seals ? 1 : 0));
const LIT = 1; // meta.burning
const IN_FIRES = 2; // in the list of fires
const LOOSE = 4; // not fixed and not a drop: it weighs on what it lies on
const TERRAIN = 8;
const HAS_CELLS = 16;
const CAN_HOLD_CELLS = 32;

let S = null; // the bodies' state by slot
function makeState(n) {
    const s = { n };
    for (const f of ['x', 'y', 'heat', 'hottest', 'strength', 'area', 'mass', 'side', 'store', 'depthWas']) s[f] = new Float64Array(n);
    s.mat = new Int8Array(n);
    s.flags = new Uint8Array(n);
    s.cut = new Int32Array(n);
    return s;
}

// Fills the flat arrays from the bodies: what the framework would keep there all along
const cuts = new Map();
function gather(all) {
    const n = all.length;
    if (!S || S.n < n) S = makeState(n * 2);
    cuts.clear();
    for (let i = 0; i < n; i++) {
        const b = all[i];
        const m = b.customMeta;
        if (!m) {
            S.mat[i] = -1;
            S.flags[i] = 0;
            continue;
        }
        const mat = m.material ? MAT_NUMBER.get(m.material) : undefined;
        S.mat[i] = mat === undefined ? -1 : mat;
        S.x[i] = b.position.x;
        S.y[i] = b.position.y;
        S.heat[i] = m.heat || 0;
        S.hottest[i] = m.hottest === undefined ? NaN : m.hottest;
        S.strength[i] = m.fireStrength === undefined ? NaN : m.fireStrength;
        S.area[i] = b.area;
        S.mass[i] = b.mass;
        S.side[i] = sideOf(b);
        S.store[i] = mat === undefined ? 0 : heatStoreOf(b, MATERIALS[m.material]);
        S.depthWas[i] = m.depth || 0;
        S.flags[i] = (m.burning ? LIT : 0) | (burning.has(b) ? IN_FIRES : 0) | (!b.isStatic && !m.isFluid ? LOOSE : 0)
            | (m.terrain ? TERRAIN : 0) | (b._grid ? HAS_CELLS : 0) | (gridable(b) ? CAN_HOLD_CELLS : 0);
        let cut = 0;
        if (m.cutFrom) {
            cut = cuts.get(m.cutFrom);
            if (cut === undefined) cuts.set(m.cutFrom, cut = cuts.size + 1);
        }
        S.cut[i] = cut;
    }
}

let F = null; // flat's scratch
let flatNeedPoint = 0;

function flatPass(pairs, count) {
    const { x, y, heat, hottest, strength, area, mass, side, store, depthWas, mat, flags, cut } = S;
    const { cover, roof, fireOn, takes, feed, depth, srcHeat, srcX, srcY, load, loadTop, loadX, loadY, takerAt } = F;
    const up = upNow ? upNow.up : 0;
    const vertical = upNow ? upNow.vertical : true;
    for (let p = 0, o = 0; p < count; p++, o += 2) {
        const a = pairs[o];
        const b = pairs[o + 1];
        const matA = mat[a];
        const matB = mat[b];
        const length = TOUCH_SHARE * Math.min(side[a], side[b]);
        // (b from a, the way up and across it)
        const dAlong = vertical ? y[b] - y[a] : x[b] - x[a];
        const across = Math.abs(vertical ? x[b] - x[a] : y[b] - y[a]);
        if (matA >= 0) {
            cover[a] += length;
            if (up !== 0) {
                const along = dAlong * up;
                if (along > across) {
                    roof[a] += length;
                    if ((flags[b] & IN_FIRES) && matB >= 0 && matSeals[matB]) fireOn[a] += length;
                    if (flags[b] & LOOSE) {
                        load[a] += mass[b];
                        if (mass[b] > loadTop[a]) {
                            loadTop[a] = mass[b];
                            loadX[a] = x[b];
                            loadY[a] = y[b];
                        }
                    }
                }
                if (along > 0.5 * across) {
                    const d = depthWas[b] + 1;
                    if (d < depth[a]) depth[a] = d;
                }
            }
        }
        if (matB >= 0) {
            cover[b] += length;
            if (up !== 0) {
                const along = -dAlong * up;
                if (along > across) {
                    roof[b] += length;
                    if ((flags[a] & IN_FIRES) && matA >= 0 && matSeals[matA]) fireOn[b] += length;
                    if (flags[a] & LOOSE) {
                        load[b] += mass[a];
                        if (mass[a] > loadTop[b]) {
                            loadTop[b] = mass[a];
                            loadX[b] = x[a];
                            loadY[b] = y[a];
                        }
                    }
                }
                if (along > 0.5 * across) {
                    const d = depthWas[a] + 1;
                    if (d < depth[b]) depth[b] = d;
                }
            }
        }
        if (matA < 0 || matB < 0) continue;

        // touchFire
        const litA = flags[a] & LIT;
        const litB = flags[b] & LIT;
        const ha = heat[a];
        const hb = heat[b];
        // (a under b the way gravity pulls: its middle more than 2 px lower; b under a)
        const aUnderB = up !== 0 && dAlong * up > 2;
        const bUnderA = up !== 0 && -dAlong * up > 2;
        if (litA && !litB) {
            if (ha > srcHeat[b]) {
                srcHeat[b] = ha;
                srcX[b] = x[a];
                srcY[b] = y[a];
            }
        } else if (litB && !litA) {
            if (hb > srcHeat[a]) {
                srcHeat[a] = hb;
                srcX[a] = x[b];
                srcY[a] = y[b];
            }
        }
        if (litA && litB && (cut[a] === 0 || cut[a] !== cut[b])) {
            const toA = hb * Math.min(1, area[b] / area[a]);
            const toB = ha * Math.min(1, area[a] / area[b]);
            if (toA > feed[a]) feed[a] = toA;
            if (toB > feed[b]) feed[b] = toB;
        } else if (!litA !== !litB) {
            if (litA) {
                const flame = (strength[a] || 0) * (bUnderA ? FLAME_DOWN : 1);
                if (flame > feed[b]) feed[b] = flame;
            } else {
                const flame = (strength[b] || 0) * (aUnderB ? FLAME_DOWN : 1);
                if (flame > feed[a]) feed[a] = flame;
            }
        }

        // conduct
        const diff = Math.abs(ha - hb);
        const cells = (flags[a] | flags[b]) & HAS_CELLS;
        if (!cells && diff < 0.005) continue;
        if (ha < 0.005 && hb < 0.005 && !(hottest[a] >= 0.005) && !(hottest[b] >= 0.005)) continue;
        if ((flags[a] | flags[b]) & CAN_HOLD_CELLS) flatNeedPoint++;
        if (diff < 0.005) continue;
        const aHot = ha > hb;
        const hot = aHot ? a : b;
        const cold = aHot ? b : a;
        const onFire = flags[hot] & IN_FIRES;
        if ((flags[hot] & TERRAIN) && !onFire) continue;
        if ((flags[cold] & IN_FIRES) && !(flags[cold] & HAS_CELLS)) continue;
        const sh = store[hot];
        const sc = store[cold];
        let through = CONTACT_HEAT * matConduct[aHot ? matA : matB];
        if (onFire) through = Math.max(through, FLAME_HEAT * strength[hot]);
        const coldUnder = aHot ? bUnderA : aUnderB;
        const q = diff * Math.min(through * length * DT, (sh * sc) / (sh + sc)) * (onFire && coldUnder ? FLAME_DOWN : 1);
        if (!(takes[cold] > 0)) {
            takes[cold] = 0;
            takerAt[F.takers++] = cold;
        }
        takes[cold] += q;
        if (F.flows === F.flowFrom.length) growFlows(F);
        const f = F.flows++;
        F.flowFrom[f] = hot;
        F.flowTo[f] = cold;
        F.flowHeat[f] = q;
        F.flowTop[f] = aHot ? ha : hb;
    }
}

// How many numbers the two versions' results differ in (0: equal to the last bit)
function mismatches(n) {
    let bad = 0;
    for (const f of FIELDS) for (let i = 0; i < n; i++) if (!Object.is(R[f][i], F[f][i])) bad++;
    if (R.flows !== F.flows || R.takers !== F.takers) return bad + 1 + Math.abs(R.flows - F.flows);
    for (const f of ['flowFrom', 'flowTo', 'flowHeat', 'flowTop']) for (let i = 0; i < R.flows; i++) if (!Object.is(R[f][i], F[f][i])) bad++;
    for (let i = 0; i < R.takers; i++) if (R.takerAt[i] !== F.takerAt[i]) bad++;
    return bad;
}

// ---- Measuring -------------------------------------------------------------------------------------------
const r3 = v => Math.round(v * 1000) / 1000;
const r4 = v => Math.round(v * 10000) / 10000;

// A fire lab scene, seconds long, no frames drawn. After each materials tick both versions run on that tick's
// pairs. from: the second the measuring starts at (the steps before it are only stepped). Returns ms a tick for
// each (the pass runs every second step, so half of it is ms a step), and how the pairs split by rule.
export async function measure(scene, seconds = 20, { from = 0 } = {}) {
    const was = Math.random;
    Math.random = seeded(SEED);
    burning = burningBodies();
    const t = { ref: 0, flat: 0, gather: 0, capture: 0 };
    const byRule = {};
    let ticks = 0, pairsAll = 0, pairsSolid = 0, bad = 0, bodiesMost = 0, flows = 0;
    let pairA = [], pairB = [];
    let pairs = new Int32Array(4096);
    try {
        await fire.build(scene);
        const total = Math.round(seconds * 60);
        for (let i = 1; i <= total; i++) {
            fire.step(1);
            if (i % 60 === 0) await pause();
            if (state.stepCounter % 2 !== 0 || i < from * 60) continue; // (a materials tick ran in this step)
            const all = Composite.allBodies(world);
            const n = all.length;
            if (n > bodiesMost) bodiesMost = n;
            upNow = upward();
            for (let k = 0; k < n; k++) if (all[k].customMeta) all[k].customMeta.slot = k; // (as beginScratch does)
            if (!R || R.n < n) {
                R = makeScratch(n * 2);
                F = makeScratch(n * 2);
            }
            // The pairs, as touchPair sorts them
            let count = 0;
            const c0 = performance.now();
            pairA.length = 0;
            pairB.length = 0;
            eachContact((a, b, contact) => {
                if (contact.sensor) return;
                const ma = a.customMeta;
                const mb = b.customMeta;
                if (!ma || !mb || ma.consumed || mb.consumed) return;
                pairsAll++;
                let rule;
                if (ma.fuel || mb.fuel) rule = 'a drop of fuel';
                else {
                    const ka = ma.fluidKind || (ma.material ? 'solid' : 'thing');
                    const kb = mb.fluidKind || (mb.material ? 'solid' : 'thing');
                    rule = ka < kb ? `${ka} on ${kb}` : `${kb} on ${ka}`;
                    if ((ka === 'solid' && (kb === 'solid' || kb === 'thing')) || (kb === 'solid' && ka === 'thing')) {
                        if (ma.slot === undefined || mb.slot === undefined || all[ma.slot] !== a || all[mb.slot] !== b) return;
                        pairA.push(a);
                        pairB.push(b);
                        if (count * 2 === pairs.length) {
                            const bigger = new Int32Array(pairs.length * 2);
                            bigger.set(pairs);
                            pairs = bigger;
                        }
                        pairs[count * 2] = ma.slot;
                        pairs[count * 2 + 1] = mb.slot;
                        count++;
                    }
                }
                byRule[rule] = (byRule[rule] || 0) + 1;
            });
            t.capture += performance.now() - c0;
            pairsSolid += count;
            ticks++;

            const g0 = performance.now();
            for (let r = 0; r < REPEAT; r++) gather(all);
            t.gather += performance.now() - g0;

            const runRef = () => {
                const t0 = performance.now();
                for (let r = 0; r < REPEAT; r++) {
                    clearScratch(R, n);
                    needPoint = 0;
                    refPass(pairA, pairB, count);
                }
                t.ref += performance.now() - t0;
            };
            const runFlat = () => {
                const t0 = performance.now();
                for (let r = 0; r < REPEAT; r++) {
                    clearScratch(F, n);
                    flatNeedPoint = 0;
                    flatPass(pairs, count);
                }
                t.flat += performance.now() - t0;
            };
            if (ticks % 2) {
                runRef();
                runFlat();
            } else {
                runFlat();
                runRef();
            }
            bad += mismatches(n) + (needPoint !== flatNeedPoint ? 1 : 0);
            flows += R.flows;
            byRule['(needs the touching point)'] = (byRule['(needs the touching point)'] || 0) + needPoint;
        }
    } finally {
        const print = fire.fingerprint();
        fire.done();
        Math.random = was;
        measure.fingerprint = print;
    }
    const per = v => v / Math.max(1, ticks);
    const ref = per(t.ref) / REPEAT, flat = per(t.flat) / REPEAT, fill = per(t.gather) / REPEAT;
    return {
        scene, seconds, from, ticks, bodiesMost,
        pairsATick: Math.round(per(pairsAll)), solidPairsATick: Math.round(per(pairsSolid)), flowsATick: Math.round(per(flows)),
        byRuleATick: Object.fromEntries(Object.entries(byRule).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(per(v) * 10) / 10])),
        equal: bad === 0, mismatches: bad,
        msATick: { ref: r4(ref), flat: r4(flat), gather: r4(fill), capture: r4(per(t.capture)) },
        speedUp: r3(ref / flat),
        speedUpWithGather: r3(ref / (flat + fill)),
        msAStepSaved: r4((ref - flat) / 2),
        msAStepSavedWithGather: r4((ref - flat - fill) / 2),
        nsAPair: { ref: Math.round((ref * 1e6) / Math.max(1, per(pairsSolid))), flat: Math.round((flat * 1e6) / Math.max(1, per(pairsSolid))) },
        fingerprintAtEnd: measure.fingerprint
    };
}

// What today's pair pass costs in a step: the scene run under the profiler (firespeed.js), no frames drawn, and the
// sampled time of the functions of the pass and of the rest of the materials step, in ms a step. total: with what
// they call; self: their own lines. (A function that the engine inlined into its caller is counted with the caller.)
export async function today(scene, seconds = 20) {
    const p = await profile(scene, seconds, { frames: false, sample: true });
    const steps = Math.round(seconds * 60);
    const pick = (table, names) => {
        const out = {};
        for (const [key, ms] of Object.entries(table)) {
            const name = key.split(' ')[0];
            if (names.includes(name)) out[key] = r4(ms / steps);
        }
        return out;
    };
    const names = ['stepMaterials', 'eachBox2DContact', 'touchPair', 'touchSolids', 'touchFire', 'conduct', 'cover', 'heatStoreOf', 'sideOf',
        'applyFlows', 'radiate', 'step', 'touch', 'touchLava', 'touchWater', 'stepGrids', 'burnFire', 'beginScratch', 'stepWorld', 'physicsStep',
        'fetchContact', 'readManifold', 'thicknessOf', 'gridable'];
    return {
        scene, seconds, bodiesMost: p.bodiesMost, msAStep: p.step.mean, box2d: p.box2d, msPerSample: p.msPerSample,
        total: pick(p.step.fns, names), self: pick(p.step.self, names),
        files: Object.fromEntries(Object.entries(p.step.files).slice(0, 14).map(([k, v]) => [k, r4(v / steps)]))
    };
}

// A particle liquid after LiquidFun's method (github.com/google/liquidfun, b2ParticleSystem), as a lab prototype:
// the game doesn't load this module, and nothing here touches Box2D or the game's bodies. Watch it on
// /dev/liquidlab.html, time it against the game's drops with compare.js.
//
// A drop here is a point with a speed, not a body. Each sub-step:
//   1. the drops are sorted into a grid one diameter wide, and every pair closer than a diameter is a contact with
//      a weight (1 touching centre to centre, 0 a diameter apart) and a normal;
//   2. each drop near a fixed shape gets a contact with it the same way;
//   3. a drop's weights add up to how crowded it is, and crowding over 1 is pressure, which pushes the pair apart;
//   4. damping takes away the speed two drops close at, a thick liquid also shares its speed sideways (viscous),
//      a beading one pulls its surface in (tensile), and grains only push apart (powder);
//   5. a drop about to cross a fixed shape's edge stops just outside it, and then every drop moves.
// Lengths are px and times are physics steps (one step is 1/60 s), as in the game: 40 px is a metre.
// Everything is in flat typed arrays, and a run from the same start gives the same result.

export const KINDS = [
    { name: 'water', mass: 1, viscous: 0, tensile: false, powder: false, color: '#38bdf8' },
    { name: 'oil', mass: 0.6, viscous: 0.06, tensile: false, powder: false, color: '#ca8a04' },
    { name: 'lava', mass: 1.8, viscous: 0.35, tensile: false, powder: false, color: '#f97316' },
    { name: 'sand', mass: 1.6, viscous: 0, tensile: false, powder: true, color: '#fbbf24' },
    { name: 'dew', mass: 1, viscous: 0, tensile: true, powder: false, color: '#a5f3fc' }
];
export const kindIndex = name => KINDS.findIndex(k => k.name === name);

const MIN_WEIGHT = 1;      // crowding below this makes no pressure (LiquidFun's b2_minParticleWeight)
const MAX_WEIGHT = 5;      // b2_maxParticleWeight
const POWDER_MIN = 0.25;   // grains push apart past this weight (1 - b2_particleStride)
const MAX_TENSION = 0.5;   // b2_maxParticleForce
const SLOP = 0.1;          // px a stopped drop is left outside the edge it hit
const SHAPE_CELL = 32;     // px, the grid the fixed shapes are sorted into

export function seededRandom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export class Liquid {
    // radius: half the distance at which two drops start to push (LiquidFun's particle radius). Drops at rest sit
    // about 0.83 of a diameter apart. iterations: sub-steps a step; more makes the liquid harder to squeeze.
    constructor(opts = {}) {
        const o = { width: 1600, height: 900, radius: 5, gravity: 0.1188, iterations: 2, max: 20000,
            pressure: 0.05, maxPressure: 0.25, damping: 1, tensionPressure: 0.2, tensionNormal: 0.2, powder: 0.5, ...opts };
        Object.assign(this, o);
        this.D = o.radius * 2;
        this.inv = 1 / this.D;
        this.n = 0;
        this.steps = 0;
        // The grid reaches past the world, so a splash over the top or a drop on its way out is still sorted
        this.ox = -this.D * 4;
        this.oy = -400;
        this.cols = Math.ceil((o.width - this.ox * 2) * this.inv);
        this.rows = Math.ceil((o.height - this.oy + this.D * 4) * this.inv);
        const cells = this.cols * this.rows, max = o.max;
        this.cellStart = new Int32Array(cells + 1);
        this.cursor = new Int32Array(cells + 1);
        const f = () => new Float32Array(max);
        this.x = f(); this.y = f(); this.vx = f(); this.vy = f();
        this.sx = f(); this.sy = f(); this.svx = f(); this.svy = f();
        this.kind = new Uint8Array(max); this.skind = new Uint8Array(max);
        this.cellOf = new Int32Array(max); this.sCell = new Int32Array(max);
        this.weight = f(); this.accum = f(); this.ax = f(); this.ay = f();
        // Contacts between drops (a, b, weight, normal from a to b) and with fixed shapes (drop, weight, normal
        // from the drop to the shape)
        this.capC = max * 12;
        this.ca = new Int32Array(this.capC); this.cb = new Int32Array(this.capC);
        this.cw = new Float32Array(this.capC); this.cnx = new Float32Array(this.capC); this.cny = new Float32Array(this.capC);
        this.capB = max * 4;
        this.bi = new Int32Array(this.capB);
        this.bw = new Float32Array(this.capB); this.bnx = new Float32Array(this.capB); this.bny = new Float32Array(this.capB);
        this.contacts = 0;
        this.bodyContacts = 0;
        this.overflow = false;
        // Per kind, and per pair of kinds: how a push between two drops is shared by their masses (1 and 1 for equal
        // ones, as in LiquidFun, where every drop weighs the same)
        const K = KINDS.length;
        this.K = K;
        this.kViscous = Float32Array.from(KINDS, k => k.viscous);
        this.kTensile = Uint8Array.from(KINDS, k => (k.tensile ? 1 : 0));
        this.kPowder = Uint8Array.from(KINDS, k => (k.powder ? 1 : 0));
        this.kNoPressure = Uint8Array.from(KINDS, k => (k.tensile || k.powder ? 1 : 0));
        this.share = new Float32Array(K * K);
        this.pairViscous = new Float32Array(K * K);
        for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) {
            this.share[a * K + b] = (2 * KINDS[b].mass) / (KINDS[a].mass + KINDS[b].mass);
            this.pairViscous[a * K + b] = Math.max(KINDS[a].viscous, KINDS[b].viscous);
        }
        this.setShapes([]);
    }

    // ---- Fixed shapes ---------------------------------------------------------------------------------------
    // polygons: convex, each an array of { x, y } in either winding
    setShapes(polygons) {
        const count = polygons.length;
        let verts = 0;
        for (const p of polygons) verts += p.length;
        this.shapes = count;
        this.pStart = new Int32Array(count + 1);
        this.PX = new Float32Array(verts); this.PY = new Float32Array(verts);
        this.NX = new Float32Array(verts); this.NY = new Float32Array(verts);   // edge i (vertex i to i + 1), outward
        this.EL2 = new Float32Array(verts);
        this.minX = new Float32Array(count); this.minY = new Float32Array(count);
        this.maxX = new Float32Array(count); this.maxY = new Float32Array(count);
        let at = 0;
        polygons.forEach((poly, p) => {
            let area = 0;
            for (let i = 0; i < poly.length; i++) {
                const a = poly[i], b = poly[(i + 1) % poly.length];
                area += a.x * b.y - b.x * a.y;
            }
            const pts = area >= 0 ? poly : [...poly].reverse();   // area > 0: clockwise on a screen with y down
            this.pStart[p] = at;
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (let i = 0; i < pts.length; i++) {
                const a = pts[i], b = pts[(i + 1) % pts.length];
                const ex = b.x - a.x, ey = b.y - a.y, len = Math.hypot(ex, ey) || 1;
                this.PX[at] = a.x; this.PY[at] = a.y;
                this.NX[at] = ey / len; this.NY[at] = -ex / len;
                this.EL2[at] = ex * ex + ey * ey;
                x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, a.x); y1 = Math.max(y1, a.y);
                at++;
            }
            this.minX[p] = x0; this.minY[p] = y0; this.maxX[p] = x1; this.maxY[p] = y1;
        });
        this.pStart[count] = at;
        // The shapes near each cell of a coarse grid: those within two diameters, as far as a drop can be from a
        // shape it touches or reaches in a sub-step
        const G = SHAPE_CELL, reach = this.D * 2;
        this.gox = this.ox; this.goy = this.oy;
        this.gcols = Math.ceil((this.width - this.gox * 2) / G);
        this.grows = Math.ceil((this.height - this.goy + this.D * 4) / G);
        const lists = Array.from({ length: this.gcols * this.grows }, () => []);
        for (let p = 0; p < count; p++) {
            const cx0 = Math.max(0, Math.floor((this.minX[p] - reach - this.gox) / G)), cx1 = Math.min(this.gcols - 1, Math.floor((this.maxX[p] + reach - this.gox) / G));
            const cy0 = Math.max(0, Math.floor((this.minY[p] - reach - this.goy) / G)), cy1 = Math.min(this.grows - 1, Math.floor((this.maxY[p] + reach - this.goy) / G));
            for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) lists[cy * this.gcols + cx].push(p);
        }
        this.gStart = new Int32Array(lists.length + 1);
        let total = 0;
        lists.forEach((l, i) => { this.gStart[i] = total; total += l.length; });
        this.gStart[lists.length] = total;
        this.gItems = new Int32Array(total);
        lists.forEach((l, i) => this.gItems.set(l, this.gStart[i]));
    }

    // ---- Drops ----------------------------------------------------------------------------------------------
    add(x, y, vx = 0, vy = 0, kind = 0) {
        if (this.n >= this.max) return false;
        const i = this.n++;
        this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.kind[i] = kind;
        return true;
    }

    // Rows of drops from the bottom up, `spacing` apart (0.83 of a diameter is where they rest)
    fill(x0, y0, x1, y1, kind = 0, spacing = this.D * 0.83, rand = null, most = Infinity) {
        let made = 0;
        for (let y = y1 - spacing / 2; y >= y0 && made < most; y -= spacing) {
            for (let x = x0 + spacing / 2; x <= x1 - spacing / 2 && made < most; x += spacing) {
                if (!this.add(x + (rand ? rand() - 0.5 : 0), y, 0, 0, kind)) return made;
                made++;
            }
        }
        return made;
    }

    clear() { this.n = 0; this.steps = 0; }

    // ---- A step ---------------------------------------------------------------------------------------------
    step() {
        const dt = 1 / this.iterations;
        for (let s = 0; s < this.iterations; s++) this.substep(dt);
        this.cull();
        this.steps++;
    }

    substep(dt) {
        this.sort();
        this.findContacts();
        this.findShapeContacts();
        this.solve(dt);
        this.collide(dt);
        const { n, x, y, vx, vy } = this;
        for (let i = 0; i < n; i++) { x[i] += vx[i] * dt; y[i] += vy[i] * dt; }
    }

    // Puts the drops in the order of their grid cells (a counting sort), so the drops of a cell lie together
    sort() {
        const { n, inv, cols, rows, ox, oy, cellStart, cursor, cellOf, x, y, vx, vy, kind, sx, sy, svx, svy, skind, sCell } = this;
        cellStart.fill(0);
        for (let i = 0; i < n; i++) {
            let cx = ((x[i] - ox) * inv) | 0, cy = ((y[i] - oy) * inv) | 0;
            if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
            if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
            const c = cy * cols + cx;
            cellOf[i] = c;
            cellStart[c + 1]++;
        }
        const cells = cols * rows;
        for (let c = 0; c < cells; c++) cellStart[c + 1] += cellStart[c];
        cursor.set(cellStart);
        for (let i = 0; i < n; i++) {
            const c = cellOf[i], k = cursor[c]++;
            sx[k] = x[i]; sy[k] = y[i]; svx[k] = vx[i]; svy[k] = vy[i]; skind[k] = kind[i]; sCell[k] = c;
        }
        this.x = sx; this.sx = x; this.y = sy; this.sy = y; this.vx = svx; this.svx = vx; this.vy = svy; this.svy = vy;
        this.kind = skind; this.skind = kind; this.cellOf = sCell; this.sCell = cellOf;
    }

    findContacts() {
        const { n, D, inv, cols, rows, cellStart, cellOf, x, y, ca, cb, cw, cnx, cny, capC } = this;
        const D2 = D * D, cells = cols * rows;
        let m = 0;
        for (let i = 0; i < n; i++) {
            const c = cellOf[i], cx = c % cols, xi = x[i], yi = y[i];
            // Two runs of later drops: the rest of this cell and the cell to the right, then the three cells below
            for (let pass = 0; pass < 2; pass++) {
                let j, end;
                if (pass === 0) {
                    j = i + 1;
                    end = cellStart[cx + 1 < cols ? c + 2 : c + 1];
                } else {
                    const below = c + cols;
                    if (below >= cells) break;
                    j = cellStart[cx > 0 ? below - 1 : below];
                    end = cellStart[cx + 1 < cols ? below + 2 : below + 1];
                }
                for (; j < end; j++) {
                    const dx = x[j] - xi, dy = y[j] - yi, d2 = dx * dx + dy * dy;
                    if (d2 >= D2 || m >= capC) continue;
                    const d = Math.sqrt(d2);
                    ca[m] = i; cb[m] = j; cw[m] = 1 - d * inv;
                    if (d > 1e-6) { cnx[m] = dx / d; cny[m] = dy / d; } else { cnx[m] = 0; cny[m] = 1; }
                    m++;
                }
            }
        }
        this.contacts = m;
        if (m >= capC) this.overflow = true;
    }

    findShapeContacts() {
        const { n, D, inv, x, y, bi, bw, bnx, bny, capB, pStart, PX, PY, NX, NY, EL2, minX, minY, maxX, maxY, gStart, gItems, gcols, grows, gox, goy } = this;
        let m = 0;
        if (this.shapes > 0) {
            const invG = 1 / SHAPE_CELL;
            for (let i = 0; i < n; i++) {
                const xi = x[i], yi = y[i];
                let gx = ((xi - gox) * invG) | 0, gy = ((yi - goy) * invG) | 0;
                if (gx < 0) gx = 0; else if (gx >= gcols) gx = gcols - 1;
                if (gy < 0) gy = 0; else if (gy >= grows) gy = grows - 1;
                const g = gy * gcols + gx;
                for (let q = gStart[g], qe = gStart[g + 1]; q < qe; q++) {
                    const p = gItems[q];
                    if (xi < minX[p] - D || xi > maxX[p] + D || yi < minY[p] - D || yi > maxY[p] + D) continue;
                    const s = pStart[p], en = pStart[p + 1];
                    let best = -Infinity, e = s;
                    for (let k = s; k < en; k++) {
                        const sep = (xi - PX[k]) * NX[k] + (yi - PY[k]) * NY[k];
                        if (sep > best) { best = sep; e = k; }
                    }
                    if (best >= D) continue;
                    let nx = NX[e], ny = NY[e], d = best;
                    if (best > 0) {
                        // Outside: nearest to the edge itself, or past one of its ends, to that corner
                        const e2 = e + 1 < en ? e + 1 : s;
                        const t = (xi - PX[e]) * (PX[e2] - PX[e]) + (yi - PY[e]) * (PY[e2] - PY[e]);
                        if (t < 0 || t > EL2[e]) {
                            const c = t < 0 ? e : e2, dx = xi - PX[c], dy = yi - PY[c];
                            d = Math.sqrt(dx * dx + dy * dy);
                            if (d >= D) continue;
                            if (d > 1e-6) { nx = dx / d; ny = dy / d; }
                        }
                    }
                    if (m >= capB) continue;
                    bi[m] = i; bw[m] = Math.min(1 - d * inv, 2); bnx[m] = -nx; bny[m] = -ny;
                    m++;
                }
            }
        }
        this.bodyContacts = m;
    }

    solve(dt) {
        const { n, K, vx, vy, kind, weight, accum, ax, ay, ca, cb, cw, cnx, cny, bi, bw, bnx, bny, share, pairViscous, kViscous, kTensile, kPowder, kNoPressure } = this;
        const C = this.contacts, B = this.bodyContacts;
        const critical = this.D / dt;   // the speed at which a drop crosses its own diameter in a sub-step
        let anyViscous = false, anyTensile = false, anyPowder = false;
        weight.fill(0, 0, n);
        for (let i = 0; i < n; i++) {
            const k = kind[i];
            if (kViscous[k] > 0) anyViscous = true;
            if (kTensile[k]) anyTensile = true;
            if (kPowder[k]) anyPowder = true;
        }
        for (let c = 0; c < C; c++) { weight[ca[c]] += cw[c]; weight[cb[c]] += cw[c]; }
        for (let c = 0; c < B; c++) weight[bi[c]] += bw[c];

        if (anyViscous) {
            for (let c = 0; c < C; c++) {
                const a = ca[c], b = cb[c], ka = kind[a], kb = kind[b], s = pairViscous[ka * K + kb];
                if (s === 0) continue;
                const f = s * cw[c], fx = f * (vx[b] - vx[a]), fy = f * (vy[b] - vy[a]);
                const sa = share[ka * K + kb], sb = share[kb * K + ka];
                vx[a] += fx * sa; vy[a] += fy * sa; vx[b] -= fx * sb; vy[b] -= fy * sb;
            }
            for (let c = 0; c < B; c++) {
                const a = bi[c], s = kViscous[kind[a]];
                if (s === 0) continue;
                const f = Math.min(s * bw[c], 1);
                vx[a] -= f * vx[a]; vy[a] -= f * vy[a];
            }
        }
        if (anyPowder) {
            const strength = this.powder * critical;
            for (let c = 0; c < C; c++) {
                const w = cw[c];
                if (w <= POWDER_MIN) continue;
                const a = ca[c], b = cb[c], ka = kind[a], kb = kind[b];
                if (!kPowder[ka] && !kPowder[kb]) continue;
                const f = strength * (w - POWDER_MIN), sa = share[ka * K + kb], sb = share[kb * K + ka];
                vx[a] -= f * cnx[c] * sa; vy[a] -= f * cny[c] * sa; vx[b] += f * cnx[c] * sb; vy[b] += f * cny[c] * sb;
            }
        }
        if (anyTensile) {
            ax.fill(0, 0, n); ay.fill(0, 0, n);
            for (let c = 0; c < C; c++) {
                const a = ca[c], b = cb[c];
                if (!kTensile[kind[a]] && !kTensile[kind[b]]) continue;
                const w = cw[c], f = (1 - w) * w;
                ax[a] -= f * cnx[c]; ay[a] -= f * cny[c]; ax[b] += f * cnx[c]; ay[b] += f * cny[c];
            }
            const ps = this.tensionPressure * critical, ns = this.tensionNormal * critical, most = MAX_TENSION * critical;
            for (let c = 0; c < C; c++) {
                const a = ca[c], b = cb[c];
                if (!kTensile[kind[a]] && !kTensile[kind[b]]) continue;
                const h = weight[a] + weight[b], nx = cnx[c], ny = cny[c];
                const f = Math.min(ps * (h - 2) + ns * ((ax[b] - ax[a]) * nx + (ay[b] - ay[a]) * ny), most) * cw[c];
                vx[a] -= f * nx; vy[a] -= f * ny; vx[b] += f * nx; vy[b] += f * ny;
            }
        }

        const g = this.gravity * dt;
        for (let i = 0; i < n; i++) vy[i] += g;

        // Pressure: crowding over the least weight, as a share of the most a sub-step can undo
        const strength = this.pressure, most = this.maxPressure;
        for (let i = 0; i < n; i++) {
            if (kNoPressure[kind[i]]) { accum[i] = 0; continue; }
            const w = weight[i];
            const h = strength * ((w < MAX_WEIGHT ? w : MAX_WEIGHT) - MIN_WEIGHT);
            accum[i] = h <= 0 ? 0 : h < most ? h : most;
        }
        for (let c = 0; c < B; c++) {
            const a = bi[c], w = bw[c], f = critical * w * (accum[a] + strength * w);
            vx[a] -= f * bnx[c]; vy[a] -= f * bny[c];
        }
        for (let c = 0; c < C; c++) {
            const a = ca[c], b = cb[c], h = accum[a] + accum[b];
            if (h === 0) continue;
            const f = critical * cw[c] * h, ka = kind[a], kb = kind[b];
            if (ka === kb) {
                vx[a] -= f * cnx[c]; vy[a] -= f * cny[c]; vx[b] += f * cnx[c]; vy[b] += f * cny[c];
            } else {
                const sa = share[ka * K + kb], sb = share[kb * K + ka];
                vx[a] -= f * cnx[c] * sa; vy[a] -= f * cny[c] * sa; vx[b] += f * cnx[c] * sb; vy[b] += f * cny[c] * sb;
            }
        }

        // Damping: the speed two drops close at, taken away by their weight or, when fast, by up to half each
        const linear = this.damping, quad = 1 / critical;
        for (let c = 0; c < B; c++) {
            const a = bi[c], nx = bnx[c], ny = bny[c], vn = -(vx[a] * nx + vy[a] * ny);
            if (vn >= 0) continue;
            const lin = linear * bw[c] < 1 ? linear * bw[c] : 1, q = -quad * vn, f = (lin > (q < 0.5 ? q : 0.5) ? lin : q < 0.5 ? q : 0.5) * vn;
            vx[a] += f * nx; vy[a] += f * ny;
        }
        for (let c = 0; c < C; c++) {
            const a = ca[c], b = cb[c], nx = cnx[c], ny = cny[c];
            const vn = (vx[b] - vx[a]) * nx + (vy[b] - vy[a]) * ny;
            if (vn >= 0) continue;
            const lin = linear * cw[c], q = -quad * vn, f = (lin > (q < 0.5 ? q : 0.5) ? lin : q < 0.5 ? q : 0.5) * vn;
            const ka = kind[a], kb = kind[b];
            if (ka === kb) {
                vx[a] += f * nx; vy[a] += f * ny; vx[b] -= f * nx; vy[b] -= f * ny;
            } else {
                const sa = share[ka * K + kb], sb = share[kb * K + ka];
                vx[a] += f * nx * sa; vy[a] += f * ny * sa; vx[b] -= f * nx * sb; vy[b] -= f * ny * sb;
            }
        }

        const c2 = critical * critical;
        for (let i = 0; i < n; i++) {
            const v2 = vx[i] * vx[i] + vy[i] * vy[i];
            if (v2 > c2) { const s = critical / Math.sqrt(v2); vx[i] *= s; vy[i] *= s; }
        }
    }

    // A drop whose path this sub-step enters a fixed shape stops just outside the edge it would cross
    collide(dt) {
        if (this.shapes === 0) return;
        const { n, D, x, y, vx, vy, pStart, PX, PY, NX, NY, minX, minY, maxX, maxY, gStart, gItems, gcols, grows, gox, goy } = this;
        const invG = 1 / SHAPE_CELL;
        let hits = 0;
        for (let i = 0; i < n; i++) {
            const xi = x[i], yi = y[i];
            let gx = ((xi - gox) * invG) | 0, gy = ((yi - goy) * invG) | 0;
            if (gx < 0) gx = 0; else if (gx >= gcols) gx = gcols - 1;
            if (gy < 0) gy = 0; else if (gy >= grows) gy = grows - 1;
            const g = gy * gcols + gx;
            for (let q = gStart[g], qe = gStart[g + 1]; q < qe; q++) {
                const p = gItems[q];
                if (xi < minX[p] - D || xi > maxX[p] + D || yi < minY[p] - D || yi > maxY[p] + D) continue;
                const dx = vx[i] * dt, dy = vy[i] * dt;
                let enter = 0, exit = 1, edge = -1, miss = false;
                for (let k = pStart[p], en = pStart[p + 1]; k < en; k++) {
                    const num = (PX[k] - xi) * NX[k] + (PY[k] - yi) * NY[k], den = dx * NX[k] + dy * NY[k];
                    if (den === 0) {
                        if (num < 0) { miss = true; break; }
                    } else if (den < 0) {
                        const t = num / den;
                        if (t > enter) { enter = t; edge = k; }
                    } else {
                        const t = num / den;
                        if (t < exit) exit = t;
                    }
                    if (enter > exit) { miss = true; break; }
                }
                if (miss || edge < 0) continue;
                vx[i] = (dx * enter + SLOP * NX[edge]) / dt;
                vy[i] = (dy * enter + SLOP * NY[edge]) / dt;
                hits++;
            }
        }
        this.hits = hits;
    }

    // Drops that left the world for good
    cull() {
        const { x, y, vx, vy, kind, width, height } = this;
        const left = -this.D * 3, right = width + this.D * 3, bottom = height + this.D * 3;
        let n = this.n;
        for (let i = 0; i < n; i++) {
            if (x[i] > left && x[i] < right && y[i] < bottom && y[i] === y[i]) continue;
            n--;
            x[i] = x[n]; y[i] = y[n]; vx[i] = vx[n]; vy[i] = vy[n]; kind[i] = kind[n];
            i--;
        }
        this.n = n;
    }

    // ---- Measures -------------------------------------------------------------------------------------------
    meanSpeed() {
        let s = 0;
        for (let i = 0; i < this.n; i++) s += Math.hypot(this.vx[i], this.vy[i]);
        return this.n ? s / this.n : 0;
    }

    // The box the drops fill, leaving out the highest and lowest 2% each way (stray splashes)
    extent() {
        const xs = Array.from(this.x.subarray(0, this.n)).sort((a, b) => a - b), ys = Array.from(this.y.subarray(0, this.n)).sort((a, b) => a - b);
        const at = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
        return this.n ? { x0: at(xs, 0.02), x1: at(xs, 0.98), top: at(ys, 0.02), bottom: at(ys, 0.98) } : null;
    }

    // A number that changes if any drop's place or speed does
    fingerprint() {
        let h = 2166136261;
        const mix = v => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619); };
        for (let i = 0; i < this.n; i++) { mix(this.x[i]); mix(this.y[i]); mix(this.vx[i]); mix(this.vy[i]); }
        return (h >>> 0).toString(16);
    }
}

// A box as a polygon: centre, size, and an angle in radians
export function box(cx, cy, w, h, angle = 0) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([px, py]) => ({ x: cx + px * c - py * s, y: cy + px * s + py * c }));
}

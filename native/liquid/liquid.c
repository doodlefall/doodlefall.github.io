// The particle liquid's solver, in C for WebAssembly: js/dev/liquidlab/solver.js ported with 32-bit floats
// throughout (docs/particle-liquids.md, stage 0). Built freestanding for wasm32 with no C library by
// dev/build-liquid.py into vendor/liquid/liquid.wasm; vendor/liquid/liquid.js loads it.
//
// One instance of the module is one liquid. A drop is a point with a speed. Each sub-step:
//   1. the drops are sorted into a grid one diameter wide, and every pair closer than a diameter is a contact with
//      a weight (1 touching centre to centre, 0 a diameter apart) and a normal;
//   2. each drop near a fixed shape gets a contact with it the same way;
//   3. a drop's weights add up to how crowded it is, and crowding over 1 is pressure, which pushes the pair apart;
//   4. damping takes away the speed two drops close at, a thick liquid also shares its speed sideways (viscous),
//      a beading one pulls its surface in (tensile), and grains only push apart (powder);
//   5. a drop about to cross a fixed shape's edge stops just outside it, and then every drop moves.
// Lengths are px and times are physics steps (one step is 1/60 s), as in the game.
//
// Same result on every device: only + - * / and square roots on 32-bit floats, which WebAssembly defines to the
// last bit, no fused multiply-adds (the build passes -ffp-contract=off) and nothing from script but the inputs.

typedef float f32;
typedef int i32;
typedef unsigned int u32;
typedef unsigned char u8;

#define EXPORT(name) __attribute__((export_name(#name)))
#define INF __builtin_inff()

static f32 sqrtf_(f32 v) { return __builtin_sqrtf(v); }
static f32 floorf_(f32 v) { return __builtin_floorf(v); }
static f32 ceilf_(f32 v) { return __builtin_ceilf(v); }
static f32 minf(f32 a, f32 b) { return a < b ? a : b; }
static f32 maxf(f32 a, f32 b) { return a > b ? a : b; }
static i32 mini(i32 a, i32 b) { return a < b ? a : b; }
static i32 maxi(i32 a, i32 b) { return a > b ? a : b; }

// A float's grid cell, 0 to count - 1: below 0 (or not a number) is 0, past the end the last
static i32 cellIndex(f32 v, i32 count) {
    if (!(v >= 1)) return 0;
    if (v >= (f32)count) return count - 1;
    return (i32)v;
}

// ---- Memory: a bump allocator over the module's linear memory, grown as needed ---------------------------------

extern u8 __heap_base;
static u32 heapTop;     // first free byte
static u32 shapeMark;   // where the shapes' arrays start, so new shapes reuse their space

static void *alloc(u32 bytes) {
    u32 at = (heapTop + 15u) & ~15u, end = at + bytes;
    u32 have = (u32)__builtin_wasm_memory_size(0) * 65536u;
    if (end > have) {
        u32 pages = (end - have + 65535u) / 65536u;
        if (__builtin_wasm_memory_grow(0, pages) < 0) __builtin_trap();
    }
    heapTop = end;
    u8 *p = (u8 *)at;
    for (u32 i = 0; i < bytes; i++) p[i] = 0;
    return p;
}
#define NEW(type, count) ((type *)alloc((u32)(count) * (u32)sizeof(type)))

// ---- Settings and state --------------------------------------------------------------------------------------

#define MIN_WEIGHT 1.0f      // crowding below this makes no pressure (LiquidFun's b2_minParticleWeight)
#define MAX_WEIGHT 5.0f      // b2_maxParticleWeight
#define POWDER_MIN 0.25f     // grains push apart past this weight (1 - b2_particleStride)
#define MAX_TENSION 0.5f     // b2_maxParticleForce
#define SLOP 0.1f            // px a stopped drop is left outside the edge it hit
#define SHAPE_CELL 32.0f     // px, the grid the fixed shapes are sorted into
#define MAXK 16

static i32 maxDrops, n, steps, iterations;
static f32 width, height, gravity, pressure, maxPressure, damping, tensionPressure, tensionNormal, powderStrength;
static f32 D, inv, ox, oy;
static i32 cols, rows, cells;

static i32 *cellStart, *cursor, *cellOf, *sCell;
static f32 *x, *y, *vx, *vy, *sx, *sy, *svx, *svy, *weight, *accum, *ax, *ay;
static u8 *kind, *skind;

static i32 capC, contacts, overflow;
static i32 *ca, *cb;
static f32 *cw, *cnx, *cny;
static i32 capB, bodyContacts;
static i32 *bi;
static f32 *bw, *bnx, *bny;
static i32 hits;

static i32 K;
static f32 kMass[MAXK], kViscous[MAXK], share[MAXK * MAXK], pairViscous[MAXK * MAXK];
static u8 kTensile[MAXK], kPowder[MAXK], kNoPressure[MAXK];

static i32 shapes, shapeVerts;
static i32 *pStart, *inCount;
static f32 *inXY, *PX, *PY, *NX, *NY, *EL2, *minX, *minY, *maxX, *maxY;
static i32 gcols, grows;
static f32 gox, goy;
static i32 *gStart, *gItems;

static void setShapesEmpty(void);

// Called once, first: the world's size and the liquid's settings (solver.js's constructor options)
EXPORT(lq_init)
void lq_init(i32 max, f32 w, f32 h, f32 r, f32 g, i32 iters, f32 press, f32 maxPress, f32 damp, f32 tensP, f32 tensN, f32 powder) {
    heapTop = (u32)&__heap_base;
    maxDrops = max; width = w; height = h; gravity = g; iterations = iters;
    pressure = press; maxPressure = maxPress; damping = damp; tensionPressure = tensP; tensionNormal = tensN; powderStrength = powder;
    D = r * 2; inv = 1 / D;
    n = 0; steps = 0; contacts = 0; bodyContacts = 0; overflow = 0; hits = 0;
    // The grid reaches past the world, so a splash over the top or a drop on its way out is still sorted
    ox = -D * 4;
    oy = -400;
    cols = (i32)ceilf_((w - ox * 2) * inv);
    rows = (i32)ceilf_((h - oy + D * 4) * inv);
    cells = cols * rows;
    cellStart = NEW(i32, cells + 1); cursor = NEW(i32, cells + 1);
    x = NEW(f32, max); y = NEW(f32, max); vx = NEW(f32, max); vy = NEW(f32, max);
    sx = NEW(f32, max); sy = NEW(f32, max); svx = NEW(f32, max); svy = NEW(f32, max);
    kind = NEW(u8, max); skind = NEW(u8, max);
    cellOf = NEW(i32, max); sCell = NEW(i32, max);
    weight = NEW(f32, max); accum = NEW(f32, max); ax = NEW(f32, max); ay = NEW(f32, max);
    capC = max * 12;
    ca = NEW(i32, capC); cb = NEW(i32, capC); cw = NEW(f32, capC); cnx = NEW(f32, capC); cny = NEW(f32, capC);
    capB = max * 4;
    bi = NEW(i32, capB); bw = NEW(f32, capB); bnx = NEW(f32, capB); bny = NEW(f32, capB);
    K = 0;
    shapeMark = heapTop;
    setShapesEmpty();
}

// A kind of drop: index k (in order from 0), its mass, viscosity, and whether it beads (tensile) or is a grain
EXPORT(lq_set_kind)
void lq_set_kind(i32 k, f32 mass, f32 viscous, i32 tensile, i32 powder) {
    if (k < 0 || k >= MAXK) return;
    kMass[k] = mass; kViscous[k] = viscous; kTensile[k] = tensile ? 1 : 0; kPowder[k] = powder ? 1 : 0;
    kNoPressure[k] = (tensile || powder) ? 1 : 0;
    if (k + 1 > K) K = k + 1;
    // How a push between two drops is shared by their masses (1 and 1 for equal ones)
    for (i32 a = 0; a < K; a++) for (i32 b = 0; b < K; b++) {
        share[a * MAXK + b] = (2 * kMass[b]) / (kMass[a] + kMass[b]);
        pairViscous[a * MAXK + b] = maxf(kViscous[a], kViscous[b]);
    }
}

// ---- Fixed shapes ----------------------------------------------------------------------------------------------
// Convex polygons in either winding. lq_shapes_begin(count, verts) returns where to write them: count i32 vertex
// counts, then 2 * verts f32 (x, y of each vertex, polygon after polygon); lq_shapes_end() takes them.

EXPORT(lq_shapes_begin)
u32 lq_shapes_begin(i32 count, i32 verts) {
    heapTop = shapeMark;
    shapes = count; shapeVerts = verts;
    inCount = NEW(i32, count + 1);
    inXY = NEW(f32, verts * 2 + 2);
    return (u32)inCount;
}

EXPORT(lq_shapes_input_xy)
u32 lq_shapes_input_xy(void) { return (u32)inXY; }

EXPORT(lq_shapes_end)
void lq_shapes_end(void) {
    i32 count = shapes, verts = shapeVerts;
    pStart = NEW(i32, count + 1);
    PX = NEW(f32, verts + 1); PY = NEW(f32, verts + 1); NX = NEW(f32, verts + 1); NY = NEW(f32, verts + 1); EL2 = NEW(f32, verts + 1);
    minX = NEW(f32, count + 1); minY = NEW(f32, count + 1); maxX = NEW(f32, count + 1); maxY = NEW(f32, count + 1);
    i32 at = 0, src = 0;
    for (i32 p = 0; p < count; p++) {
        i32 m = inCount[p];
        f32 *v = inXY + src * 2;
        f32 area = 0;
        for (i32 i = 0; i < m; i++) {
            i32 j = i + 1 < m ? i + 1 : 0;
            area += v[i * 2] * v[j * 2 + 1] - v[j * 2] * v[i * 2 + 1];
        }
        i32 reverse = area < 0;   // area >= 0: clockwise on a screen with y down, as wanted
        pStart[p] = at;
        f32 x0 = INF, y0 = INF, x1 = -INF, y1 = -INF;
        for (i32 i = 0; i < m; i++) {
            i32 ia = reverse ? m - 1 - i : i, ib = reverse ? (ia > 0 ? ia - 1 : m - 1) : (i + 1 < m ? i + 1 : 0);
            f32 axv = v[ia * 2], ayv = v[ia * 2 + 1], bxv = v[ib * 2], byv = v[ib * 2 + 1];
            f32 ex = bxv - axv, ey = byv - ayv, len = sqrtf_(ex * ex + ey * ey);
            if (len == 0) len = 1;
            PX[at] = axv; PY[at] = ayv;
            NX[at] = ey / len; NY[at] = -ex / len;
            EL2[at] = ex * ex + ey * ey;
            x0 = minf(x0, axv); y0 = minf(y0, ayv); x1 = maxf(x1, axv); y1 = maxf(y1, ayv);
            at++;
        }
        minX[p] = x0; minY[p] = y0; maxX[p] = x1; maxY[p] = y1;
        src += m;
    }
    pStart[count] = at;
    // The shapes near each cell of a coarse grid: those within two diameters, as far as a drop can be from a shape
    // it touches or reaches in a sub-step. Two passes: count each cell's shapes, then fill the cells in the order of
    // the shapes.
    const f32 G = SHAPE_CELL, reach = D * 2;
    gox = ox; goy = oy;
    gcols = (i32)ceilf_((width - gox * 2) / G);
    grows = (i32)ceilf_((height - goy + D * 4) / G);
    i32 gcells = gcols * grows;
    gStart = NEW(i32, gcells + 1);
    i32 *fill = NEW(i32, gcells + 1);
    for (i32 pass = 0; pass < 2; pass++) {
        if (pass == 1) {
            i32 total = 0;
            for (i32 c = 0; c < gcells; c++) { i32 k = fill[c]; gStart[c] = total; fill[c] = total; total += k; }
            gStart[gcells] = total;
            gItems = NEW(i32, total + 1);
        }
        for (i32 p = 0; p < count; p++) {
            i32 cx0 = maxi(0, (i32)floorf_((minX[p] - reach - gox) / G)), cx1 = mini(gcols - 1, (i32)floorf_((maxX[p] + reach - gox) / G));
            i32 cy0 = maxi(0, (i32)floorf_((minY[p] - reach - goy) / G)), cy1 = mini(grows - 1, (i32)floorf_((maxY[p] + reach - goy) / G));
            for (i32 cy = cy0; cy <= cy1; cy++) for (i32 cx = cx0; cx <= cx1; cx++) {
                i32 c = cy * gcols + cx;
                if (pass == 0) fill[c]++;
                else gItems[fill[c]++] = p;
            }
        }
    }
}

static void setShapesEmpty(void) {
    lq_shapes_begin(0, 0);
    lq_shapes_end();
}

// ---- Drops ------------------------------------------------------------------------------------------------------

EXPORT(lq_add)
i32 lq_add(f32 px, f32 py, f32 pvx, f32 pvy, i32 k) {
    if (n >= maxDrops) return 0;
    i32 i = n++;
    x[i] = px; y[i] = py; vx[i] = pvx; vy[i] = pvy; kind[i] = (u8)k;
    return 1;
}

EXPORT(lq_clear)
void lq_clear(void) { n = 0; steps = 0; }

// ---- A step's parts ---------------------------------------------------------------------------------------------

// Puts the drops in the order of their grid cells (a counting sort), so the drops of a cell lie together
EXPORT(lq_sort)
void lq_sort(void) {
    for (i32 c = 0; c <= cells; c++) cellStart[c] = 0;
    for (i32 i = 0; i < n; i++) {
        i32 cx = cellIndex((x[i] - ox) * inv, cols), cy = cellIndex((y[i] - oy) * inv, rows);
        i32 c = cy * cols + cx;
        cellOf[i] = c;
        cellStart[c + 1]++;
    }
    for (i32 c = 0; c < cells; c++) cellStart[c + 1] += cellStart[c];
    for (i32 c = 0; c <= cells; c++) cursor[c] = cellStart[c];
    for (i32 i = 0; i < n; i++) {
        i32 c = cellOf[i], k = cursor[c]++;
        sx[k] = x[i]; sy[k] = y[i]; svx[k] = vx[i]; svy[k] = vy[i]; skind[k] = kind[i]; sCell[k] = c;
    }
    f32 *t;
    t = x; x = sx; sx = t;   t = y; y = sy; sy = t;   t = vx; vx = svx; svx = t;   t = vy; vy = svy; svy = t;
    u8 *tk = kind; kind = skind; skind = tk;
    i32 *tc = cellOf; cellOf = sCell; sCell = tc;
}

EXPORT(lq_find_contacts)
void lq_find_contacts(void) {
    const f32 D2 = D * D;
    i32 m = 0;
    for (i32 i = 0; i < n; i++) {
        i32 c = cellOf[i], cx = c % cols;
        f32 xi = x[i], yi = y[i];
        // Two runs of later drops: the rest of this cell and the cell to the right, then the three cells below
        for (i32 pass = 0; pass < 2; pass++) {
            i32 j, end;
            if (pass == 0) {
                j = i + 1;
                end = cellStart[cx + 1 < cols ? c + 2 : c + 1];
            } else {
                i32 below = c + cols;
                if (below >= cells) break;
                j = cellStart[cx > 0 ? below - 1 : below];
                end = cellStart[cx + 1 < cols ? below + 2 : below + 1];
            }
            for (; j < end; j++) {
                f32 dx = x[j] - xi, dy = y[j] - yi, d2 = dx * dx + dy * dy;
                if (d2 >= D2 || m >= capC) continue;
                f32 d = sqrtf_(d2);
                ca[m] = i; cb[m] = j; cw[m] = 1 - d * inv;
                if (d > 1e-6f) { cnx[m] = dx / d; cny[m] = dy / d; } else { cnx[m] = 0; cny[m] = 1; }
                m++;
            }
        }
    }
    contacts = m;
    if (m >= capC) overflow = 1;
}

static i32 shapeCell(f32 xi, f32 yi) {
    const f32 invG = 1 / SHAPE_CELL;
    i32 gx = cellIndex((xi - gox) * invG, gcols), gy = cellIndex((yi - goy) * invG, grows);
    return gy * gcols + gx;
}

EXPORT(lq_find_shape_contacts)
void lq_find_shape_contacts(void) {
    i32 m = 0;
    if (shapes > 0) {
        for (i32 i = 0; i < n; i++) {
            f32 xi = x[i], yi = y[i];
            i32 g = shapeCell(xi, yi);
            for (i32 q = gStart[g], qe = gStart[g + 1]; q < qe; q++) {
                i32 p = gItems[q];
                if (xi < minX[p] - D || xi > maxX[p] + D || yi < minY[p] - D || yi > maxY[p] + D) continue;
                i32 s = pStart[p], en = pStart[p + 1];
                f32 best = -INF;
                i32 e = s;
                for (i32 k = s; k < en; k++) {
                    f32 sep = (xi - PX[k]) * NX[k] + (yi - PY[k]) * NY[k];
                    if (sep > best) { best = sep; e = k; }
                }
                if (best >= D) continue;
                f32 nx = NX[e], ny = NY[e], d = best;
                if (best > 0) {
                    // Outside: nearest to the edge itself, or past one of its ends, to that corner
                    i32 e2 = e + 1 < en ? e + 1 : s;
                    f32 t = (xi - PX[e]) * (PX[e2] - PX[e]) + (yi - PY[e]) * (PY[e2] - PY[e]);
                    if (t < 0 || t > EL2[e]) {
                        i32 cc = t < 0 ? e : e2;
                        f32 dx = xi - PX[cc], dy = yi - PY[cc];
                        d = sqrtf_(dx * dx + dy * dy);
                        if (d >= D) continue;
                        if (d > 1e-6f) { nx = dx / d; ny = dy / d; }
                    }
                }
                if (m >= capB) continue;
                bi[m] = i; bw[m] = minf(1 - d * inv, 2); bnx[m] = -nx; bny[m] = -ny;
                m++;
            }
        }
    }
    bodyContacts = m;
}

EXPORT(lq_solve)
void lq_solve(f32 dt) {
    const i32 C = contacts, B = bodyContacts;
    const f32 critical = D / dt;   // the speed at which a drop crosses its own diameter in a sub-step
    i32 anyViscous = 0, anyTensile = 0, anyPowder = 0;
    for (i32 i = 0; i < n; i++) {
        weight[i] = 0;
        u8 k = kind[i];
        if (kViscous[k] > 0) anyViscous = 1;
        if (kTensile[k]) anyTensile = 1;
        if (kPowder[k]) anyPowder = 1;
    }
    for (i32 c = 0; c < C; c++) { weight[ca[c]] += cw[c]; weight[cb[c]] += cw[c]; }
    for (i32 c = 0; c < B; c++) weight[bi[c]] += bw[c];

    if (anyViscous) {
        for (i32 c = 0; c < C; c++) {
            i32 a = ca[c], b = cb[c], ka = kind[a], kb = kind[b];
            f32 s = pairViscous[ka * MAXK + kb];
            if (s == 0) continue;
            f32 f = s * cw[c], fx = f * (vx[b] - vx[a]), fy = f * (vy[b] - vy[a]);
            f32 sa = share[ka * MAXK + kb], sb = share[kb * MAXK + ka];
            vx[a] += fx * sa; vy[a] += fy * sa; vx[b] -= fx * sb; vy[b] -= fy * sb;
        }
        for (i32 c = 0; c < B; c++) {
            i32 a = bi[c];
            f32 s = kViscous[kind[a]];
            if (s == 0) continue;
            f32 f = minf(s * bw[c], 1);
            vx[a] -= f * vx[a]; vy[a] -= f * vy[a];
        }
    }
    if (anyPowder) {
        const f32 strength = powderStrength * critical;
        for (i32 c = 0; c < C; c++) {
            f32 w = cw[c];
            if (w <= POWDER_MIN) continue;
            i32 a = ca[c], b = cb[c], ka = kind[a], kb = kind[b];
            if (!kPowder[ka] && !kPowder[kb]) continue;
            f32 f = strength * (w - POWDER_MIN), sa = share[ka * MAXK + kb], sb = share[kb * MAXK + ka];
            vx[a] -= f * cnx[c] * sa; vy[a] -= f * cny[c] * sa; vx[b] += f * cnx[c] * sb; vy[b] += f * cny[c] * sb;
        }
    }
    if (anyTensile) {
        for (i32 i = 0; i < n; i++) { ax[i] = 0; ay[i] = 0; }
        for (i32 c = 0; c < C; c++) {
            i32 a = ca[c], b = cb[c];
            if (!kTensile[kind[a]] && !kTensile[kind[b]]) continue;
            f32 w = cw[c], f = (1 - w) * w;
            ax[a] -= f * cnx[c]; ay[a] -= f * cny[c]; ax[b] += f * cnx[c]; ay[b] += f * cny[c];
        }
        const f32 ps = tensionPressure * critical, ns = tensionNormal * critical, most = MAX_TENSION * critical;
        for (i32 c = 0; c < C; c++) {
            i32 a = ca[c], b = cb[c];
            if (!kTensile[kind[a]] && !kTensile[kind[b]]) continue;
            f32 h = weight[a] + weight[b], nx = cnx[c], ny = cny[c];
            f32 f = minf(ps * (h - 2) + ns * ((ax[b] - ax[a]) * nx + (ay[b] - ay[a]) * ny), most) * cw[c];
            vx[a] -= f * nx; vy[a] -= f * ny; vx[b] += f * nx; vy[b] += f * ny;
        }
    }

    const f32 g = gravity * dt;
    for (i32 i = 0; i < n; i++) vy[i] += g;

    // Pressure: crowding over the least weight, as a share of the most a sub-step can undo
    const f32 strength = pressure, most = maxPressure;
    for (i32 i = 0; i < n; i++) {
        if (kNoPressure[kind[i]]) { accum[i] = 0; continue; }
        f32 w = weight[i];
        f32 h = strength * ((w < MAX_WEIGHT ? w : MAX_WEIGHT) - MIN_WEIGHT);
        accum[i] = h <= 0 ? 0 : h < most ? h : most;
    }
    for (i32 c = 0; c < B; c++) {
        i32 a = bi[c];
        f32 w = bw[c], f = critical * w * (accum[a] + strength * w);
        vx[a] -= f * bnx[c]; vy[a] -= f * bny[c];
    }
    for (i32 c = 0; c < C; c++) {
        i32 a = ca[c], b = cb[c];
        f32 h = accum[a] + accum[b];
        if (h == 0) continue;
        f32 f = critical * cw[c] * h;
        i32 ka = kind[a], kb = kind[b];
        if (ka == kb) {
            vx[a] -= f * cnx[c]; vy[a] -= f * cny[c]; vx[b] += f * cnx[c]; vy[b] += f * cny[c];
        } else {
            f32 sa = share[ka * MAXK + kb], sb = share[kb * MAXK + ka];
            vx[a] -= f * cnx[c] * sa; vy[a] -= f * cny[c] * sa; vx[b] += f * cnx[c] * sb; vy[b] += f * cny[c] * sb;
        }
    }

    // Damping: the speed two drops close at, taken away by their weight or, when fast, by up to half each
    const f32 linear = damping, quad = 1 / critical;
    for (i32 c = 0; c < B; c++) {
        i32 a = bi[c];
        f32 nx = bnx[c], ny = bny[c], vn = -(vx[a] * nx + vy[a] * ny);
        if (vn >= 0) continue;
        f32 lin = linear * bw[c] < 1 ? linear * bw[c] : 1, q = -quad * vn, qq = q < 0.5f ? q : 0.5f;
        f32 f = (lin > qq ? lin : qq) * vn;
        vx[a] += f * nx; vy[a] += f * ny;
    }
    for (i32 c = 0; c < C; c++) {
        i32 a = ca[c], b = cb[c];
        f32 nx = cnx[c], ny = cny[c];
        f32 vn = (vx[b] - vx[a]) * nx + (vy[b] - vy[a]) * ny;
        if (vn >= 0) continue;
        f32 lin = linear * cw[c], q = -quad * vn, qq = q < 0.5f ? q : 0.5f;
        f32 f = (lin > qq ? lin : qq) * vn;
        i32 ka = kind[a], kb = kind[b];
        if (ka == kb) {
            vx[a] += f * nx; vy[a] += f * ny; vx[b] -= f * nx; vy[b] -= f * ny;
        } else {
            f32 sa = share[ka * MAXK + kb], sb = share[kb * MAXK + ka];
            vx[a] += f * nx * sa; vy[a] += f * ny * sa; vx[b] -= f * nx * sb; vy[b] -= f * ny * sb;
        }
    }

    const f32 c2 = critical * critical;
    for (i32 i = 0; i < n; i++) {
        f32 v2 = vx[i] * vx[i] + vy[i] * vy[i];
        if (v2 > c2) { f32 s = critical / sqrtf_(v2); vx[i] *= s; vy[i] *= s; }
    }
}

// A drop whose path this sub-step enters a fixed shape stops just outside the edge it would cross
EXPORT(lq_collide)
void lq_collide(f32 dt) {
    hits = 0;
    if (shapes == 0) return;
    for (i32 i = 0; i < n; i++) {
        f32 xi = x[i], yi = y[i];
        i32 g = shapeCell(xi, yi);
        for (i32 q = gStart[g], qe = gStart[g + 1]; q < qe; q++) {
            i32 p = gItems[q];
            if (xi < minX[p] - D || xi > maxX[p] + D || yi < minY[p] - D || yi > maxY[p] + D) continue;
            f32 dx = vx[i] * dt, dy = vy[i] * dt;
            f32 enter = 0, exit = 1;
            i32 edge = -1, miss = 0;
            for (i32 k = pStart[p], en = pStart[p + 1]; k < en; k++) {
                f32 num = (PX[k] - xi) * NX[k] + (PY[k] - yi) * NY[k], den = dx * NX[k] + dy * NY[k];
                if (den == 0) {
                    if (num < 0) { miss = 1; break; }
                } else if (den < 0) {
                    f32 t = num / den;
                    if (t > enter) { enter = t; edge = k; }
                } else {
                    f32 t = num / den;
                    if (t < exit) exit = t;
                }
                if (enter > exit) { miss = 1; break; }
            }
            if (miss || edge < 0) continue;
            vx[i] = (dx * enter + SLOP * NX[edge]) / dt;
            vy[i] = (dy * enter + SLOP * NY[edge]) / dt;
            hits++;
        }
    }
}

EXPORT(lq_move)
void lq_move(f32 dt) {
    for (i32 i = 0; i < n; i++) { x[i] += vx[i] * dt; y[i] += vy[i] * dt; }
}

// Drops that left the world for good
EXPORT(lq_cull)
void lq_cull(void) {
    const f32 left = -D * 3, right = width + D * 3, bottom = height + D * 3;
    i32 m = n;
    for (i32 i = 0; i < m; i++) {
        if (x[i] > left && x[i] < right && y[i] < bottom && y[i] == y[i]) continue;
        m--;
        x[i] = x[m]; y[i] = y[m]; vx[i] = vx[m]; vy[i] = vy[m]; kind[i] = kind[m];
        i--;
    }
    n = m;
}

EXPORT(lq_substep)
void lq_substep(f32 dt) {
    lq_sort();
    lq_find_contacts();
    lq_find_shape_contacts();
    lq_solve(dt);
    lq_collide(dt);
    lq_move(dt);
}

// What ends a step, after its sub-steps (for a caller that runs the parts itself)
EXPORT(lq_finish_step)
void lq_finish_step(void) {
    lq_cull();
    steps++;
}

// One physics step: `count` steps when count > 1, so a caller timing many steps crosses into the module once
EXPORT(lq_step)
void lq_step(i32 count) {
    const f32 dt = 1.0f / (f32)iterations;
    for (i32 k = 0; k < count; k++) {
        for (i32 s = 0; s < iterations; s++) lq_substep(dt);
        lq_finish_step();
    }
}

// ---- What script reads ------------------------------------------------------------------------------------------
// Where an array is now (sorting swaps the drops' arrays every sub-step): 0 x, 1 y, 2 vx, 3 vy, 4 kind (u8),
// 5 pStart (i32), 6 PX, 7 PY
EXPORT(lq_ptr)
u32 lq_ptr(i32 which) {
    switch (which) {
        case 0: return (u32)x;
        case 1: return (u32)y;
        case 2: return (u32)vx;
        case 3: return (u32)vy;
        case 4: return (u32)kind;
        case 5: return (u32)pStart;
        case 6: return (u32)PX;
        case 7: return (u32)PY;
        default: return 0;
    }
}

// Counters: 0 drops, 1 steps, 2 contacts, 3 shape contacts, 4 overflow, 5 hits, 6 shapes
EXPORT(lq_get)
i32 lq_get(i32 which) {
    switch (which) {
        case 0: return n;
        case 1: return steps;
        case 2: return contacts;
        case 3: return bodyContacts;
        case 4: return overflow;
        case 5: return hits;
        case 6: return shapes;
        default: return 0;
    }
}

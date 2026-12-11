// The hole gun: it shoots a tiny, short-lived hole that eats a tunnel through whatever it crosses.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// A shot is a hole like any other: core.js moves it (vx, vy) and removes it when its life runs out, and
// toys/wells.js makes it bite and swallow. It is marked shot: true and spawned: true (not saved with the
// scene; Rewind and Retry take it away). Besides those it carries fromX, fromY and lifeFull (where it was
// fired and how long it lives), so that Redo can fire it again, and piece: true when it cost a level's piece.
//
// Three things a hole does would spoil the tunnel, so a shot doesn't do them (the first by its range, the
// others undone here, for shots only):
// - its pull grows with its core: at full power it would fling the blocks it is boring through. A shot's
//   range is next to nothing, and the gun tugs for itself, gently, at small loose things only (passBy)
// - what is left of a bitten body is sent after the hole: the tunnel would slam shut behind the shot (ate)
// - tides tear things made of a material apart before the core reaches them: a crate would be splinters
//   before the shot was through it (passBy)
import { playHiss, playToneNote } from '../../audio/audio.js';
import { ctx } from '../../core/canvas.js';
import { Body, REALISTIC_GRAVITY_SCALE, REALISTIC_GRAVITY_Y, world } from '../../core/engine.js';
import { lowGraphics } from '../../core/settings.js';
import { state } from '../../core/state.js';
import { WORLD } from '../../core/view.js';
import { wakeBody } from '../../physics/body-utils.js';
import { setGravityState } from '../../scene/simulation.js';
import { showToast } from '../../ui/toast.js';
import { TAU } from '../common.js';
import { resumeFromRewind } from '../rewind.js';
import { addWell, makeWell, removeWell } from './core.js';
import { horizonOf } from './size.js';

// ---- What a shot is made of, by the tool's power (0.4 to 3) ------------------------------------------
const SHOT_STRENGTH = 0.4; // a hole's strength per power: the core is 10 + 6 x strength px (size.js)
const SHOT_SPEED = 0.6; // cores (radii) a step: slow enough that its bites overlap (see shotFor)
const SHOT_REACH = 420; // px it flies per power, plus...
const SHOT_REACH_MIN = 180; // ...this much whatever the power
const SHOT_RANGE = 1; // px: how far its pull as a hole is felt (size.js reachOf): nowhere
const TUG_REACH = 3.5; // cores: small loose things this near a shot are drawn toward it
const TUG = 6; // how hard, in world gravities, right at the shot: it fades to nothing at TUG_REACH
const TUG_SIZE = 2.4; // cores: only things no bigger are tugged (what wells.js swallows whole, not bites)
const TIDES_CALM = 450; // px around a shot where nothing is torn apart by tides (they reach 420 px at most)
const MAX_SHOTS = 6; // alive at once
const REMEMBERED = 72; // shots: more than can be fired in the ten seconds Rewind goes back
const MIN_AIM = 14; // px: a drag shorter than this has no direction

// ---- How it looks ------------------------------------------------------------------------------------
const STREAK_STEPS = 7; // the streak behind a shot is as long as it flies in this many steps
const FLASH_MS = 220; // the muzzle flash
const FIZZLE_MS = 420; // the ring and rays a shot leaves when it goes out
const AIM_DASH_STEPS = 4; // a dash of the aim line is as long as the shot flies in this many steps

// The shot the tool fires at this power: { strength, speed (px a step), life (steps), range (px) }.
// A big body is bitten where the core touches it, a square 2.8 cores wide, every third step (toys/wells.js).
// At 0.6 cores a step the squares overlap whichever way they are turned, by enough that the tunnel is
// nowhere narrower than the core.
export function shotFor(power) {
    const strength = Math.round(SHOT_STRENGTH * power * 100) / 100;
    const speed = SHOT_SPEED * horizonOf({ strength });
    return { strength, speed, life: Math.round((SHOT_REACH_MIN + SHOT_REACH * power) / speed), range: SHOT_RANGE };
}

function shotsAlive() {
    let n = 0;
    const wells = state.attractors;
    for (let i = 0; i < wells.length; i++) if (wells[i].shot) n++;
    return n;
}

// ---- Flashes: the muzzle flash and the fizzle. They belong to no hole (the shot is gone when it
// fizzles), fade by the clock and are forgotten: nothing in the simulation depends on them. ----
let flashes = []; // { fizzle, x, y, ux, uy, r, born (ms) }

function addFlash(fizzle, x, y, ux, uy, r) {
    if (flashes.length > 24) flashes.shift();
    flashes.push({ fizzle, x, y, ux, uy, r, born: performance.now() });
}

function playShot() {
    playToneNote('G5', 0.4, '32n');
    playToneNote('C3', 0.5, '16n');
}

// ---- The tool ----------------------------------------------------------------------------------------

// The hole gun tool's press and release (input/pointer.js). Between the two, state.gunStart is where the
// press was; the tool's power is state.gunPower.
export function gunPointerDown(pt) {
    state.gunStart = { x: pt.x, y: pt.y };
}

export function gunPointerUp(pt) {
    const from = state.gunStart;
    state.gunStart = null;
    if (!from) return;
    const dx = pt.x - from.x;
    const dy = pt.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < MIN_AIM) {
        showToast('Drag to aim, then let go to shoot');
        return;
    }
    if (shotsAlive() >= MAX_SHOTS) {
        showToast(`Only ${MAX_SHOTS} shots at a time: wait for one to fizzle out`);
        return;
    }
    fireShot(from, dx / len, dy / len, state.gunPower);
}

// Fires a shot from a point along (ux, uy), a unit vector. Like the bomb, it sets the world going: a shot
// only flies while physics runs.
export function fireShot(from, ux, uy, power) {
    if (state.timePaused) resumeFromRewind();
    if (!state.gravityEnabled) setGravityState(true);
    const shot = shotFor(power);
    const well = addWell(makeWell({
        x: from.x,
        y: from.y,
        strength: shot.strength,
        vx: ux * shot.speed,
        vy: uy * shot.speed,
        life: shot.life,
        range: shot.range,
        spawned: true,
        shot: true,
        fromX: from.x,
        fromY: from.y,
        lifeFull: shot.life
    }));
    // In a level a shot is a piece, and Undo gives it back (challenges/challenge.js finishChallengeStroke).
    // Elsewhere it is no undo step, like a bomb: there is nothing left of it to take back.
    if (state.challenge) {
        well.piece = true;
        state.actionHistory.push({ bodies: [], constraints: [], attractor: well });
    }
    addFlash(false, from.x, from.y, ux, uy, horizonOf(well));
    playShot();
    return well;
}

// ---- Each step ---------------------------------------------------------------------------------------

function beforeStep(bodies) {
    const wells = state.attractors;
    for (let i = wells.length - 1; i >= 0; i--) {
        const well = wells[i];
        if (!well.shot) continue;
        // A shot never starves and reaches out (toys/wells.js): its tunnel stays as wide as its core
        well.hungry = 0;
        const pad = horizonOf(well);
        if (well.x < -pad || well.x > WORLD.w + pad || well.y < -pad || well.y > WORLD.h + pad) {
            removeWell(well, 'spent');
            continue;
        }
        passBy(well, bodies);
    }
}

// What a shot does to the things around it this step:
// - small loose things close by are drawn toward it, harder the closer they are. Things big enough to be
//   bitten are left where they are: a shot goes through them, it doesn't move them. Nor does it move a
//   level's golden ball, which it can't eat either: where the ball goes stays the player's doing
// - a body's next tidal break (toys/wells.js tidalStep) is put off, step by step, while a shot is near
function passBy(well, bodies) {
    const core = horizonOf(well);
    const reach = core * TUG_REACH;
    const small = core * TUG_SIZE;
    const pull = TUG * REALISTIC_GRAVITY_Y * REALISTIC_GRAVITY_SCALE;
    const next = state.stepCounter + 1;
    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.isStatic) continue;
        const dx = well.x - b.position.x;
        const dy = well.y - b.position.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > TIDES_CALM * TIDES_CALM) continue;
        const meta = b.customMeta;
        if (meta && meta.material && !(meta.nextFractureAt >= next)) meta.nextFractureAt = next;
        if (d2 > reach * reach || d2 < 1 || (meta && meta.isHero)) continue;
        if (b.bounds.max.x - b.bounds.min.x > small || b.bounds.max.y - b.bounds.min.y > small) continue;
        const d = Math.sqrt(d2);
        const f = (pull * b.mass * (1 - d / reach)) / d;
        wakeBody(b);
        b.force.x += dx * f;
        b.force.y += dy * f;
    }
}

// A shot has bitten a big body. wells.js sends what is left of it after the hole, as it would around a
// hole that stays. The pieces (the last bodies put into the world, inside the eaten body's outline) get
// back the motion the body had.
function ate(meal) {
    if (!meal.bite || !meal.well.shot) return;
    const from = meal.body;
    const all = world.bodies;
    const w = from.angularVelocity;
    for (let i = all.length - 1; i >= 0; i--) {
        const p = all[i];
        const meta = p.customMeta;
        if (!meta || !meta.derived || !(meta.nextBiteAt > state.stepCounter)) break;
        if (p.bounds.min.x < from.bounds.min.x - 1 || p.bounds.max.x > from.bounds.max.x + 1
            || p.bounds.min.y < from.bounds.min.y - 1 || p.bounds.max.y > from.bounds.max.y + 1) break;
        if (p.isStatic) continue;
        Body.setVelocity(p, {
            x: from.velocity.x - w * (p.position.y - from.position.y),
            y: from.velocity.y + w * (p.position.x - from.position.x)
        });
    }
}

// The shots fired lately, newest last: the ones Rewind may have to bring back (see restored)
const recent = [];

function added(well) {
    if (!well.shot) return;
    if (!recent.includes(well)) {
        recent.push(well);
        if (recent.length > REMEMBERED) recent.shift();
    }
    // Redo puts an undone shot back (scene/editing.js): it is fired again from where it was fired
    if (!(well.lifeFull > 0) || well.life === well.lifeFull) return;
    well.x = well.fromX;
    well.y = well.fromY;
    well.life = well.lifeFull;
    const speed = Math.hypot(well.vx, well.vy) || 1;
    addFlash(false, well.x, well.y, well.vx / speed, well.vy / speed, horizonOf(well));
    playShot();
}

function forget(well) {
    const i = recent.indexOf(well);
    if (i >= 0) recent.splice(i, 1);
}

function removed(well, why) {
    if (!well.shot) return;
    // One the player took away stays away, whatever moment Rewind goes to
    if (why !== 'spent') forget(well);
    if (why === 'cleared') return;
    const speed = Math.hypot(well.vx, well.vy) || 1;
    const x = Math.max(0, Math.min(WORLD.w, well.x));
    const y = Math.max(0, Math.min(WORLD.h, well.y));
    addFlash(true, x, y, well.vx / speed, well.vy / speed, horizonOf(well));
    if (why !== 'spent') return;
    playHiss();
    playToneNote('E2', 0.25, '16n');
}

// Rewind went to another moment. A shot fired after that moment is gone from the world (core.js drops
// what the simulation made since). Going forward again, to a moment when it was flying, core.js brings
// back only holes it knows the simulation took away (lost), not ones a player erased: so a shot that
// Rewind itself dropped is marked as lost here, or it would stay away while its tunnel went on growing.
// The other way round: a level's shot that had gone out by the time Undo gave its piece back (it is no
// longer among the things done) still counts as lost, and Rewind would let it fly again for nothing.
function restored() {
    for (let i = recent.length - 1; i >= 0; i--) {
        const well = recent[i];
        const there = state.attractors.includes(well);
        if (well.piece && !state.actionHistory.some(entry => entry.attractor === well)) {
            delete well.lost;
            if (there) removeWell(well, 'undone');
            else forget(well);
        } else if (!there && !well.lost) well.lost = 'rewound';
    }
}

// ---- Drawing -----------------------------------------------------------------------------------------

// A shot: a short streak behind it, a small dark core, a bright rim (brightest where it is heading)
function drawUnder(well) {
    if (!well.shot) return;
    const r = horizonOf(well);
    const speed = Math.hypot(well.vx, well.vy);
    const ux = speed > 0 ? well.vx / speed : 1;
    const uy = speed > 0 ? well.vy / speed : 0;
    const flown = Math.hypot(well.x - well.fromX, well.y - well.fromY) || 0;
    const tail = Math.min(flown, speed * STREAK_STEPS);
    const low = lowGraphics();
    ctx.save();
    if (tail > 1) {
        // The streak: as wide as the core at the shot, a point at its far end
        const tx = well.x - ux * tail;
        const ty = well.y - uy * tail;
        const g = ctx.createLinearGradient(well.x, well.y, tx, ty);
        g.addColorStop(0, 'rgba(196,181,253,0.7)');
        g.addColorStop(0.5, 'rgba(129,140,248,0.25)');
        g.addColorStop(1, 'rgba(129,140,248,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(well.x - uy * r, well.y + ux * r);
        ctx.lineTo(tx, ty);
        ctx.lineTo(well.x + uy * r, well.y - ux * r);
        ctx.closePath();
        ctx.fill();
    }
    if (!low) {
        const glow = ctx.createRadialGradient(well.x, well.y, r * 0.8, well.x, well.y, r * 2);
        glow.addColorStop(0, 'rgba(168,85,247,0.55)');
        glow.addColorStop(1, 'rgba(99,102,241,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(well.x, well.y, r * 2, 0, TAU);
        ctx.fill();
    }
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(well.x, well.y, r, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(196,181,253,0.9)';
    ctx.beginPath();
    ctx.arc(well.x, well.y, r, 0, TAU);
    ctx.stroke();
    // The leading edge
    const a = Math.atan2(uy, ux);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f5f3ff';
    ctx.beginPath();
    ctx.arc(well.x, well.y, r, a - 0.9, a + 0.9);
    ctx.stroke();
    ctx.restore();
}

// The muzzle flash: a bright burst that opens along the shot's way and is gone in a moment
function drawMuzzleFlash(f, k) {
    const fade = 1 - k;
    ctx.globalAlpha = fade;
    // A glow around the muzzle
    const glow = f.r * (1.6 + k * 1.6);
    if (lowGraphics()) ctx.fillStyle = 'rgba(221,214,254,0.5)';
    else {
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, glow);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.4, 'rgba(196,181,253,0.6)');
        g.addColorStop(1, 'rgba(129,140,248,0)');
        ctx.fillStyle = g;
    }
    ctx.beginPath();
    ctx.arc(f.x, f.y, glow, 0, TAU);
    ctx.fill();
    // A long spike of light the way the shot went, and a short one to each side
    const spike = (length, width, turn) => {
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const ux = f.ux * cos - f.uy * sin;
        const uy = f.ux * sin + f.uy * cos;
        ctx.beginPath();
        ctx.moveTo(f.x - uy * width, f.y + ux * width);
        ctx.lineTo(f.x + ux * length, f.y + uy * length);
        ctx.lineTo(f.x + uy * width, f.y - ux * width);
        ctx.closePath();
        ctx.fill();
    };
    ctx.fillStyle = 'rgba(245,243,255,0.9)';
    spike(f.r * (3 + k * 2), f.r * 0.45 * fade, 0);
    ctx.fillStyle = 'rgba(244,114,182,0.8)';
    spike(f.r * (1.6 + k * 2), f.r * 0.3 * fade, 0.9);
    spike(f.r * (1.6 + k * 2), f.r * 0.3 * fade, -0.9);
    // A ring that spreads
    ctx.lineWidth = 1 + 2 * fade;
    ctx.strokeStyle = 'rgba(196,181,253,0.9)';
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * (1 + k * 2.2), 0, TAU);
    ctx.stroke();
}

// The fizzle: the core shrinks to nothing inside a ring that spreads and fades, with a few rays
function drawFizzle(f, k) {
    const fade = 1 - k;
    ctx.fillStyle = '#000';
    ctx.globalAlpha = fade;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * fade * fade, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 1 + 2 * fade;
    ctx.strokeStyle = 'rgba(196,181,253,0.9)';
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * (1 + k * 1.8), 0, TAU);
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(244,114,182,0.85)';
    const rays = lowGraphics() ? 4 : 8;
    const turn = Math.atan2(f.uy, f.ux);
    ctx.beginPath();
    for (let i = 0; i < rays; i++) {
        const a = turn + (i / rays) * TAU;
        const near = f.r * (0.9 + k * 2.2);
        const far = near + f.r * 0.9 * fade;
        ctx.moveTo(f.x + Math.cos(a) * near, f.y + Math.sin(a) * near);
        ctx.lineTo(f.x + Math.cos(a) * far, f.y + Math.sin(a) * far);
    }
    ctx.stroke();
}

function drawFlashes() {
    if (flashes.length === 0) return;
    const now = performance.now();
    flashes = flashes.filter(f => now - f.born < (f.fizzle ? FIZZLE_MS : FLASH_MS));
    ctx.save();
    for (let i = 0; i < flashes.length; i++) {
        const f = flashes[i];
        if (f.fizzle) drawFizzle(f, (now - f.born) / FIZZLE_MS);
        else drawMuzzleFlash(f, (now - f.born) / FLASH_MS);
    }
    ctx.restore();
}

// The aim, while the button is down: where the shot will go and how far (a faint band as wide as its
// core, a ring where it fizzles out) and how fast (the dashes run along the line at the shot's speed)
function drawAim(t) {
    const from = state.gunStart;
    const to = state.pointerPos;
    const shot = shotFor(state.gunPower);
    const core = horizonOf(shot);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(196,181,253,0.85)';
    if (len < MIN_AIM) {
        // Not aimed yet: only where the shot would start
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(from.x, from.y, core, 0, TAU);
        ctx.stroke();
        ctx.restore();
        return;
    }
    const ux = dx / len;
    const uy = dy / len;
    const reach = shot.speed * shot.life;
    const ex = from.x + ux * reach;
    const ey = from.y + uy * reach;
    // The tunnel it would eat
    ctx.lineCap = 'butt';
    ctx.lineWidth = core * 2;
    ctx.strokeStyle = 'rgba(168,85,247,0.1)';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // Its way: the dashes flow at the shot's own speed
    const dash = shot.speed * AIM_DASH_STEPS;
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(196,181,253,0.85)';
    ctx.setLineDash([dash, dash]);
    ctx.lineDashOffset = -((t * 60 * shot.speed) % (dash * 2));
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    // Where it starts, and where it goes out
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(from.x, from.y, core, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(244,114,182,0.8)';
    ctx.beginPath();
    ctx.arc(ex, ey, core, 0, TAU);
    ctx.moveTo(ex - core * 0.5, ey - core * 0.5);
    ctx.lineTo(ex + core * 0.5, ey + core * 0.5);
    ctx.moveTo(ex + core * 0.5, ey - core * 0.5);
    ctx.lineTo(ex - core * 0.5, ey + core * 0.5);
    ctx.stroke();
    ctx.restore();
}

function drawOnce(t) {
    if (state.gunStart) drawAim(t);
    drawFlashes();
}

export const gunFeature = { beforeStep, ate, added, removed, restored, drawUnder, drawOnce };

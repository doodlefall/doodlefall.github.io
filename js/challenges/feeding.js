// Feeding goals: levels where a hole has to be fed, kept hungry or starved out, and the meter that shows it.
// (holes/core.js says what a hole is, which hooks a feature has and how to keep things on a hole.)
//
// A level asks for one with a `feed` field beside its pieces and par:
//     feed: { atLeast: 6000 }     the black holes must eat this much (px²) before the goal counts
//     feed: { atMost: 3000 }      if they eat more than this the level is lost, the way a popped ball loses it
//     feed: { starve: true }      every black hole must be gone (evaporated) before the goal counts
//     only: 'wood'                with atLeast or atMost: only this food is counted (a name or a list of
//     not: 'water'                names, as in a meal: a material, 'plain', or a liquid), or all but this
// They go together: atLeast with atMost is a window, { atMost: 0, only: 'wood' } is "never any wood".
//
// What is counted is what the black holes hold in their bellies (holes/belly.js), all of them added up:
// the level's own holes and any the player places, and what a hole held when it evaporated, merged, ran
// out or was erased. One number is one meter to read, a second hole is no way round a limit, and nearly
// every level has one hole anyway. Only what is eaten in the level counts, not what a hole came with.
import { ctx } from '../core/canvas.js';
import { state } from '../core/state.js';
import { FOOD_CASE as KIND_FOOD_CASE, FOOD_WORDS as KIND_FOOD_WORDS } from '../matter/tables.js';
import { TAU } from '../toys/common.js';
import { lookSizeOf } from '../toys/holes/size.js';

const RING_AT = 1.6; // the ring around a hole, in look sizes: just outside its spinning arcs
const NEAR_LIMIT = 0.7; // of atMost: from here on the meter warns
const AT_LIMIT = 0.9; // ...and from here it is red
const FED_LATELY = 1; // px² of well.fed: a hole being starved shows red while it has this much

const TONES = { violet: '196,181,253', emerald: '52,211,153', amber: '251,191,36', rose: '251,113,133' };
const TONE_CLASSES = { violet: 'text-violet-300', emerald: 'text-emerald-300', amber: 'text-amber-300', rose: 'text-rose-300' };
const FILL_CLASSES = { violet: 'bg-violet-400', emerald: 'bg-emerald-400', amber: 'bg-amber-400', rose: 'bg-rose-400' };
const FOOD_WORDS = KIND_FOOD_WORDS; // (each kind's foodWord: plain things, TNT, molten glass, gunpowder)
// Food names are taken in any case; these are the ones not all in small letters (a meal's material as the holes
// name it: toys/holes/core.js)
const FOOD_CASE = KIND_FOOD_CASE; // (moltenglass: moltenGlass)

// A hole that eats: a black hole that swallows, also while it spits (holes/belly.js makes it push then)
const eats = well => !!well.swallow && (well.mode === 'pull' || well.spit > 0);

function names(v) {
    const list = (Array.isArray(v) ? v : [v]).filter(n => typeof n === 'string' && n).map(n => FOOD_CASE[n.toLowerCase()] || n.toLowerCase());
    return list.length > 0 ? list.slice(0, 12) : null;
}

// px² this hole holds of the food the level counts
function heldBy(well, feed) {
    const belly = well.belly;
    if (!belly) return 0;
    let sum = 0;
    for (const material in belly) {
        if (feed.only && !feed.only.includes(material)) continue;
        if (feed.not && feed.not.includes(material)) continue;
        sum += belly[material][1];
    }
    return sum;
}

// ...and how much of that it ate in this level
function eatenBy(well, feed) {
    return Math.max(0, heldBy(well, feed) - (feed.base.get(well) || 0));
}

// Counts up where the level stands: eaten (px²), left (black holes still there), status
function measure(feed) {
    const wells = state.attractors;
    let eaten = 0;
    let left = 0;
    for (let i = 0; i < wells.length; i++) {
        eaten += eatenBy(wells[i], feed);
        if (eats(wells[i])) left++;
    }
    // A hole that is gone still counts for what it ate (unless Rewind has brought it back)
    for (let i = 0; i < feed.gone.length; i++) {
        if (!wells.includes(feed.gone[i])) eaten += eatenBy(feed.gone[i], feed);
    }
    feed.eaten = eaten;
    feed.left = left;
    if (feed.atMost !== null && eaten > feed.atMost) feed.status = 'lost';
    else if ((feed.atLeast !== null && eaten < feed.atLeast) || (feed.starve && left > 0)) feed.status = 'hungry';
    else feed.status = 'fed';
}

// The feeding goal a level (or a retry of it) starts with: what its `feed` asks, and nothing eaten yet.
// null for a level that asks for none. Call it once the level's holes are in the world.
export function beginFeeding(asked) {
    if (!asked || typeof asked !== 'object') return null;
    const amount = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
    const feed = {
        atLeast: amount(asked.atLeast) || null,
        atMost: amount(asked.atMost),
        starve: asked.starve === true,
        only: names(asked.only),
        not: names(asked.not),
        gone: [], // holes that ate and are gone
        base: new WeakMap(), // hole -> px² it already held when it joined the level
        eaten: 0,
        left: 0,
        status: 'fed',
        look: null, // how the meter and the rings are drawn now
        shown: ''
    };
    if (feed.atLeast === null && feed.atMost === null && !feed.starve) return null;
    if (feed.atLeast !== null && feed.atMost !== null) feed.atMost = Math.max(feed.atMost, feed.atLeast);
    state.attractors.forEach(well => feed.base.set(well, heldBy(well, feed)));
    measure(feed);
    feed.look = lookOf(feed);
    return feed;
}

// ---- The meter ---------------------------------------------------------------------------------------

function foodWord(name) {
    return FOOD_WORDS[name] || name;
}

function listed(list) {
    const words = list.map(foodWord);
    return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
}

const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

// How the meter reads now: its words, how full its bar and the rings are (0 to 1, null for no bar), where
// the mark for "enough" sits on them, and its colour
function lookOf(feed) {
    const { atLeast, atMost, eaten } = feed;
    const only = feed.only ? ` ${feed.only.map(foodWord).join('/')}` : '';
    const scale = atMost !== null ? atMost : atLeast;
    let fill = null;
    if (scale !== null) fill = scale > 0 ? Math.min(1, eaten / scale) : eaten > 0 ? 1 : 0;
    const mark = atLeast !== null && atMost !== null && atMost > atLeast ? atLeast / atMost : null;
    if (feed.status === 'lost') return { text: 'Overfed', fill: 1, mark, tone: 'rose' };
    if (atLeast !== null && eaten < atLeast) {
        return { text: `Feed${only}: ${Math.floor((100 * eaten) / atLeast)}%`, fill, mark, tone: 'violet' };
    }
    if (feed.starve && feed.left > 0) {
        return { text: feed.left > 1 ? `Starve: ${feed.left} left` : 'Starve it', fill: atMost !== null ? fill : null, mark, tone: 'violet' };
    }
    if (atMost === null) return { text: feed.starve ? 'Starved ✓' : 'Fed ✓', fill: feed.starve && atLeast === null ? null : 1, mark, tone: 'emerald' };
    if (atMost === 0) {
        let text = 'Don\'t feed it';
        if (feed.only) text = `No${only}`;
        else if (feed.not) text = `Only ${feed.not.map(foodWord).join('/')}`;
        return { text, fill, mark, tone: 'violet' };
    }
    let tone = atLeast !== null ? 'emerald' : 'violet';
    if (fill >= AT_LIMIT) tone = 'rose';
    else if (fill >= NEAR_LIMIT) tone = 'amber';
    return { text: `${only ? `${capital(only.trim())} limit` : 'Limit'}: ${Math.floor(100 * fill)}%`, fill, mark, tone };
}

// The level's feeding goal in plain words ('' for a level without one): for the meter's tooltip and
// the pause menu
export function feedingNote(c) {
    const feed = c && c.feed;
    if (!feed) return '';
    const many = feed.left > 1;
    const hole = many ? 'the black holes' : 'the black hole';
    const ring = many ? 'the rings around them are' : 'the ring around it is';
    const { atLeast, atMost } = feed;
    const parts = [];
    if (atMost === 0) {
        if (feed.only) parts.push(`${capital(hole)} must not eat any ${listed(feed.only)}: one bite of it loses the level.`);
        else if (feed.not) parts.push(`${capital(hole)} may eat ${listed(feed.not)} and nothing else: one bite of anything else loses the level.`);
        else parts.push(`${capital(hole)} must not eat anything: one bite loses the level.`);
    } else {
        if (atLeast !== null && atMost !== null) {
            parts.push(`Feed ${hole} up to the mark on ${many ? 'their rings' : 'its ring'}, then stop: once ${ring} full, one more bite loses the level.`);
        } else if (atLeast !== null) {
            parts.push(`Feed ${hole} until ${ring} full: the goal counts only after that.`);
        } else if (atMost !== null) {
            parts.push(`Don't overfeed ${hole}: once ${ring} full, one more bite loses the level.`);
        }
        if (feed.only && (atLeast !== null || atMost !== null)) parts.push(`Only ${listed(feed.only)} counts.`);
        if (feed.not && (atLeast !== null || atMost !== null)) parts.push(`${capital(listed(feed.not))} doesn't count.`);
    }
    if (feed.starve) {
        parts.push(`Starve ${hole}: keep everything away until ${many ? 'they are' : 'it is'} gone. The goal counts only after that.`);
    }
    if (many && (atLeast !== null || atMost !== null)) parts.push('What the holes eat is counted together.');
    return parts.join(' ');
}

// What the toast says when the holes have eaten too much
export function overfedText(c) {
    const feed = c.feed;
    let what = feed.only ? `ate too much ${listed(feed.only)}` : 'ate too much';
    if (feed.atMost === 0) {
        if (feed.only) what = `ate ${listed(feed.only)}`;
        else what = feed.not ? `ate something other than ${listed(feed.not)}` : 'ate something';
    }
    return `💥 The black ${feed.left > 1 ? 'holes' : 'hole'} ${what}! Press Retry to try again`;
}

function whole(n) {
    return Math.round(n).toLocaleString('en-US');
}

// Puts the meter in the level bar: hidden in a level without a feeding goal
function showMeter(c) {
    const box = document.getElementById('challengeFeed');
    if (!box) return;
    const feed = c && c.feed;
    box.classList.toggle('hidden', !feed);
    box.classList.toggle('flex', !!feed);
    if (!feed) return;
    const look = feed.look;
    Object.values(TONE_CLASSES).forEach(cls => box.classList.toggle(cls, cls === TONE_CLASSES[look.tone]));
    document.getElementById('challengeFeedText').textContent = look.text;
    const bar = document.getElementById('challengeFeedBar');
    bar.classList.toggle('hidden', look.fill === null);
    const fill = document.getElementById('challengeFeedFill');
    fill.style.width = `${Math.round((look.fill || 0) * 100)}%`;
    Object.values(FILL_CLASSES).forEach(cls => fill.classList.toggle(cls, cls === FILL_CLASSES[look.tone]));
    const mark = document.getElementById('challengeFeedMark');
    mark.classList.toggle('hidden', look.mark === null);
    if (look.mark !== null) mark.style.left = `${Math.round(look.mark * 100)}%`;
    let count = '';
    if (feed.atLeast !== null && feed.atMost !== null) count = ` Eaten so far: ${whole(feed.eaten)}. Enough at ${whole(feed.atLeast)}, too much past ${whole(feed.atMost)}.`;
    else if (feed.atLeast !== null) count = ` Eaten so far: ${whole(feed.eaten)} of ${whole(feed.atLeast)}.`;
    else if (feed.atMost > 0) count = ` Eaten so far: ${whole(feed.eaten)} of ${whole(feed.atMost)} at most.`;
    box.title = feedingNote(c) + count;
}

// Measures again and redraws the meter if it reads differently now
function refresh(c) {
    const feed = c.feed;
    const eaten = feed.eaten;
    const left = feed.left;
    const status = feed.status;
    measure(feed);
    // Most steps nothing is eaten: nothing to work out then
    if (feed.shown && feed.eaten === eaten && feed.left === left && feed.status === status) return;
    const look = lookOf(feed);
    const key = `${look.text}|${look.tone}|${look.fill === null ? '' : Math.round(look.fill * 100)}`;
    feed.look = look;
    if (key === feed.shown) return;
    feed.shown = key;
    showMeter(c);
}

// The level bar is being filled in (a level began, or was retried)
export function updateFeedMeter(c) {
    if (c && c.feed) {
        c.feed.shown = '';
        refresh(c);
    } else showMeter(c);
}

// Each physics step of a level with a feeding goal: 'lost' (the holes ate too much), 'hungry' (the goal
// doesn't count yet) or 'fed'
export function feedingStep(c) {
    refresh(c);
    return c.feed.status;
}

// ---- What the holes tell it, and what is drawn around them -----------------------------------------------

// The level being played, if it has a feeding goal
function feedingLevel() {
    const c = state.challenge;
    return c && c.feed ? c : null;
}

export const feedingFeature = {
    // A hole placed, made or brought back in a level: what it comes with doesn't count
    added(well) {
        const c = feedingLevel();
        if (!c) return;
        if (!c.feed.base.has(well)) c.feed.base.set(well, heldBy(well, c.feed));
        refresh(c);
    },

    removed(well, why) {
        const c = feedingLevel();
        if (!c || why === 'cleared') return;
        if (eatenBy(well, c.feed) > 0 && !c.feed.gone.includes(well)) c.feed.gone.push(well);
        refresh(c);
    },

    // Rewind put the holes back as they were (Retry starts the count over itself)
    restored() {
        const c = feedingLevel();
        if (c) refresh(c);
    },

    // A thin ring around each black hole: it fills as the level's holes feed, with a mark where "enough"
    // is when there is also a "too much". A hole to be starved has a dashed ring, red while it is eating.
    drawOver(well, t) {
        const c = feedingLevel();
        if (!c || well.shot || !eats(well)) return;
        const feed = c.feed;
        const look = feed.look;
        const r = lookSizeOf(well) * RING_AT;
        const starving = look.fill === null;
        const rgb = TONES[starving && well.fed > FED_LATELY ? 'rose' : look.tone];
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = `rgba(${rgb},${starving ? 0.7 : 0.35})`;
        if (starving) {
            ctx.setLineDash([5, 7]);
            ctx.lineDashOffset = -t * 10;
        }
        ctx.beginPath();
        ctx.arc(well.x, well.y, r, 0, TAU);
        ctx.stroke();
        if (!starving && look.fill > 0) {
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.strokeStyle = `rgba(${rgb},0.95)`;
            ctx.beginPath();
            ctx.arc(well.x, well.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, look.fill));
            ctx.stroke();
        }
        if (!starving && look.mark !== null) {
            const a = -Math.PI / 2 + TAU * look.mark;
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
            ctx.beginPath();
            ctx.moveTo(well.x + Math.cos(a) * (r - 6), well.y + Math.sin(a) * (r - 6));
            ctx.lineTo(well.x + Math.cos(a) * (r + 6), well.y + Math.sin(a) * (r + 6));
            ctx.stroke();
        }
        ctx.restore();
    },

    // Above the goal's own label: why it doesn't count yet
    drawOnce() {
        const c = feedingLevel();
        if (!c || c.solved || c.feed.status === 'fed') return;
        const feed = c.feed;
        let text = 'OVERFED';
        if (feed.status === 'hungry') text = feed.atLeast !== null && feed.eaten < feed.atLeast ? 'FEED FIRST' : 'STARVE FIRST';
        const g = c.goal;
        ctx.save();
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        // Dark behind the letters: a cup's walls often run right through them
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(9,9,11,0.85)';
        ctx.strokeText(text, g.x + g.w / 2, g.y - 19);
        ctx.fillStyle = `rgba(${feed.status === 'lost' ? TONES.rose : TONES.violet},1)`;
        ctx.fillText(text, g.x + g.w / 2, g.y - 19);
        ctx.restore();
    }
};

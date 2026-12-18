// Modes and screens: which part of the game is showing, driven by the address bar's #hash so the
// browser's Back button works and a reload lands in the same place.
//
// A base screen is a place: #menu (also no hash), #levels, #play/<n>, #sandbox (also a #scene= share
// link), #editor (the level last edited), #editor/<id>, #editor/new, #test/<id>, #mylevels, #mine/<id>,
// #level=<code> (a shared level's card) and #playlevel=<code>. An overlay sits on top of the base screen without replacing it: #options, #pause.
// The physics world keeps running underneath every screen; overlays over a game pause it.
import { playUiSound } from '../audio/audio.js';
import { state } from '../core/state.js';

// name -> {
//   mount(layer, arg) -> cleanup(nextScreen) or nothing,
//   overlay: true for overlays,
//   mode: the state.mode a base screen puts the game in,
//   blocksWorld: the screen covers the world, so keys and clicks don't reach it,
//   pausesWorld: overlays opened over this base screen stop the simulation
// }
const screens = new Map();
let baseLayer = null;
let overlayLayer = null;
let base = null; // { name, arg, route, screen, cleanup }
let overlay = null; // { name, screen, cleanup, inApp }
let openingInApp = false; // the next overlay was opened by goTo, so Back closes it

export function registerScreen(name, screen) {
    screens.set(name, screen);
}

export function setMode(mode) {
    state.mode = mode;
    document.body.dataset.mode = mode;
}

// Open a route. replace: swap the current history entry instead of adding one.
export function goTo(route, { replace = false } = {}) {
    const target = '#' + route;
    const next = screens.get(parseRoute(target).name);
    openingInApp = !!(next && next.overlay && !replace);
    if (location.hash === target) showRoute();
    else if (replace) location.replace(target);
    else location.hash = route;
}

// Leave the overlay: Back if it was opened inside the app, else straight to the screen underneath
export function closeScreen() {
    if (!overlay) return;
    if (overlay.inApp) history.back();
    else goTo(base ? base.route : 'menu', { replace: true });
}

// Give the base screen a new address without opening it again (a new level gets its id when first saved)
export function renameBase(route) {
    if (!base) return;
    history.replaceState(history.state, '', '#' + route);
    const { arg } = parseRoute(route);
    base.route = route;
    base.arg = arg;
}

export function currentBase() {
    return base ? base.name : null;
}

// True while keys and clicks should not reach the world
export function screenOpen() {
    return overlay !== null || !!(base && base.screen.blocksWorld);
}

function parseRoute(hash) {
    const h = (hash || '').replace(/^#/, '');
    if (!h) return { name: 'menu', arg: null };
    if (h.startsWith('scene=')) return { name: 'sandbox', arg: null };
    // Share links for levels: the card, and playing it
    if (h.startsWith('level=')) return { name: 'shared', arg: h.slice(6) };
    if (h.startsWith('playlevel=')) return { name: 'playlevel', arg: h.slice(10) };
    const slash = h.indexOf('/');
    return slash < 0 ? { name: h, arg: null } : { name: h.slice(0, slash), arg: decodeURIComponent(h.slice(slash + 1)) };
}

const LEAVE_MS = 180;

// Move what a layer shows into a copy that fades out on top, so leaving a screen isn't a hard cut.
// It takes no clicks, and its screen has already cleaned up.
function fadeOutChildren(layer, zClass) {
    if (!layer.firstChild) return;
    const ghost = document.createElement('div');
    ghost.className = `screen-leave fixed inset-0 ${zClass} pointer-events-none`;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.append(...layer.childNodes);
    document.body.appendChild(ghost);
    setTimeout(() => ghost.remove(), LEAVE_MS);
}

function closeOverlay() {
    if (!overlay) return;
    if (overlay.cleanup) overlay.cleanup();
    overlay = null;
    fadeOutChildren(overlayLayer, 'z-50');
    overlayLayer.classList.add('hidden');
}

function mountBase(name, arg, route) {
    const screen = screens.get(name);
    if (base) {
        if (base.cleanup) base.cleanup(screen);
        base = null;
        fadeOutChildren(baseLayer, 'z-40');
    }
    setMode(screen.mode || name);
    document.body.dataset.screen = name;
    base = { name, arg, route, screen, cleanup: null };
    base.cleanup = screen.mount(baseLayer, arg) || null;
}

function updateFlags() {
    const paused = !!(overlay && base && base.screen.pausesWorld);
    state.menuPaused = paused;
    document.body.dataset.overlay = overlay ? overlay.name : '';
}

function showRoute() {
    const route = (location.hash || '').replace(/^#/, '');
    const { name, arg } = parseRoute(route);
    const screen = screens.get(name);
    if (!screen) {
        goTo('menu', { replace: true });
        return;
    }
    const inApp = openingInApp;
    openingInApp = false;
    if (screen.overlay) {
        if (!base) mountBase('menu', null, 'menu');
        closeOverlay();
        overlayLayer.classList.remove('hidden');
        overlay = { name, screen, cleanup: null, inApp };
        overlay.cleanup = screen.mount(overlayLayer, arg) || null;
    } else {
        closeOverlay();
        // The same place again (a share link written into the address bar, say) stays as it is
        if (!base || base.name !== name || base.arg !== arg) mountBase(name, arg, route || 'menu');
        else base.route = route || 'menu';
    }
    updateFlags();
}

export function initScreens() {
    baseLayer = document.createElement('div');
    baseLayer.id = 'screenLayer';
    baseLayer.className = 'fixed inset-0 z-40 pointer-events-none';
    overlayLayer = document.createElement('div');
    overlayLayer.id = 'overlayLayer';
    overlayLayer.className = 'hidden fixed inset-0 z-50';
    document.body.append(baseLayer, overlayLayer);
    window.addEventListener('hashchange', showRoute);
    // Interface sounds: a tick for every button, a softer one for switches
    document.addEventListener('click', e => {
        const el = e.target.closest('button, input[type="checkbox"]');
        if (!el || el.disabled) return;
        playUiSound(el.tagName === 'INPUT' ? 'toggle' : 'click');
    }, true);
    window.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.repeat) return;
        if (overlay) {
            e.preventDefault();
            closeScreen();
        } else if (base && base.screen.pausesWorld) {
            e.preventDefault();
            goTo('pause');
        }
    });
    showRoute();
}

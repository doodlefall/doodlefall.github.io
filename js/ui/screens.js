// Modes and screens: which part of the game is showing, driven by the address bar's #hash so the
// browser's Back button works and a reload lands in the same place.
//
// Routes: #sandbox (or no hash, or a #scene= share link) is the sandbox, #options the Options screen.
// The physics world keeps running underneath every screen.
import { state } from '../core/state.js';

const screens = new Map(); // name -> { mount(layer, arg) -> cleanup function, overlay: bool }
let layer = null;
let current = null; // { name, cleanup }
let previousRoute = null; // where Back goes from an overlay opened inside the app

export function registerScreen(name, screen) {
    screens.set(name, screen);
}

export function setMode(mode) {
    state.mode = mode;
    document.body.dataset.mode = mode;
}

// Open a route, keeping it in the browser history
export function goTo(route) {
    previousRoute = location.hash || '#sandbox';
    if (location.hash === '#' + route) showRoute();
    else location.hash = route;
}

// Leave an overlay screen: back to where it was opened from, or the sandbox
export function closeScreen() {
    if (previousRoute !== null) history.back();
    else location.hash = 'sandbox';
}

export function screenOpen() {
    return current !== null;
}

function parseRoute(hash) {
    const h = (hash || '').replace(/^#/, '');
    if (!h || h.startsWith('scene=')) return { name: 'sandbox', arg: null };
    const slash = h.indexOf('/');
    return slash < 0 ? { name: h, arg: null } : { name: h.slice(0, slash), arg: decodeURIComponent(h.slice(slash + 1)) };
}

function showRoute() {
    const { name, arg } = parseRoute(location.hash);
    if (current) {
        if (current.cleanup) current.cleanup();
        current = null;
    }
    layer.replaceChildren();
    const screen = screens.get(name);
    if (!screen) {
        // Unknown routes (and #sandbox) show the world itself
        layer.classList.add('hidden');
        previousRoute = null;
        if (!state.challenge) setMode('sandbox');
        return;
    }
    layer.classList.remove('hidden');
    current = { name, cleanup: screen.mount(layer, arg) || null };
    if (!screen.overlay) {
        previousRoute = null;
        setMode(name);
    }
}

export function initScreens() {
    layer = document.createElement('div');
    layer.id = 'screenLayer';
    layer.className = 'hidden fixed inset-0 z-50';
    document.body.appendChild(layer);
    window.addEventListener('hashchange', showRoute);
    window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && current && screens.get(current.name).overlay) {
            e.preventDefault();
            closeScreen();
        }
    });
    if (!state.mode) setMode('sandbox');
    showRoute();
}

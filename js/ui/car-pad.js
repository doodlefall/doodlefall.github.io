// Driving with the keyboard: A / D (or the arrows) drive, S brakes, W boosts a car and fires the rockets, H honks.
// A touch screen has no keys, so while a car or a rocket that fires on W is in the world, buttons for the same keys
// show in the bottom corners: drive left and right on the left, Brake, Boost and Honk on the right. Each button is
// held like its key, and several can be held at once (one finger each).
import { playToneNote } from '../audio/audio.js';
import { state } from '../core/state.js';
import { anyCar, flashHeadlights } from '../tools/car.js';

const CHECK_EVERY = 300; // ms between looks at whether the world has a car or a rocket in it

let forced = null; // true or false overrides the touch screen test (testing from the console)
let timer = 0;

// Sets the input a driving key gives, held (down) or let go. Returns true when the key is a driving key.
export function setDriveKey(key, down) {
    const k = key.length === 1 ? key.toLowerCase() : key;
    if (k === 'a' || k === 'ArrowLeft') state.driveKeys.left = down;
    else if (k === 'd' || k === 'ArrowRight') state.driveKeys.right = down;
    else if (k === 's' || k === 'ArrowDown') state.brakeHeld = down;
    else return false;
    state.driveInput = (state.driveKeys.right ? 1 : 0) - (state.driveKeys.left ? 1 : 0);
    return true;
}

// Every car flashes its headlights and the horn sounds
export function honk() {
    if (!anyCar()) return;
    flashHeadlights();
    playToneNote('E3', 0.9, '8n');
    setTimeout(() => playToneNote('G3', 0.9, '8n'), 110);
}

// A phone or tablet: its main pointer is a finger
function touchScreen() {
    if (forced !== null) return forced;
    return window.matchMedia('(pointer: coarse)').matches;
}

// Shows the buttons the world has a use for: driving, brake and honk with a car, Boost with a car or a rocket on W
function refresh() {
    const pad = document.getElementById('carPad');
    if (!pad) return;
    const touch = touchScreen();
    const car = touch && anyCar();
    const rockets = touch && state.thrusters.some(t => t.body && !t.autoFire);
    pad.classList.toggle('hidden', !car && !rockets);
    pad.querySelectorAll('[data-needs="car"]').forEach(el => el.classList.toggle('hidden', !car));
    if (!car && !rockets) letGoAll();
}

function letGoAll() {
    document.querySelectorAll('#carPad [data-key].pressed').forEach(el => el.classList.remove('pressed'));
    state.driveKeys.left = state.driveKeys.right = false;
    state.driveInput = 0;
    state.brakeHeld = false;
    state.boostKeyHeld = false;
}

function press(btn, down) {
    btn.classList.toggle('pressed', down);
    const key = btn.dataset.key;
    if (key === 'w') state.boostKeyHeld = down;
    else if (key === 'h') { if (down) honk(); }
    else setDriveKey(key, down);
}

// From the console: forceCarPad(true) shows the buttons without a touch screen, null goes back to the test
export function forceCarPad(on) {
    forced = on;
    refresh();
}

export function initCarPad() {
    const pad = document.getElementById('carPad');
    if (!pad || timer) return;
    pad.querySelectorAll('[data-key]').forEach(btn => {
        btn.addEventListener('pointerdown', e => {
            e.preventDefault();
            try {
                btn.setPointerCapture(e.pointerId); // the finger can slide off the button and still hold it
            } catch { /* a pointer the browser doesn't know (a synthetic event) */ }
            press(btn, true);
        });
        const up = () => {
            if (btn.classList.contains('pressed')) press(btn, false);
        };
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointercancel', up);
        btn.addEventListener('lostpointercapture', up);
        btn.addEventListener('contextmenu', e => e.preventDefault()); // a long press would open the menu
    });
    timer = setInterval(refresh, CHECK_EVERY);
    refresh();
}

// Player settings, kept in the browser between visits.

export const SETTINGS_KEY = 'gravity_sketch_settings_v1';

export const DEFAULT_SETTINGS = Object.freeze({
    audio: { enabled: false, volume: 0.8, ui: true }, // browsers only allow sound after a click anyway; ui: button clicks
    physics: { restitution: 0.65, friction: 0.15, timeScale: 1, floor: true }, // what the sandbox starts with
    graphics: { quality: 'high' }, // 'high' or 'low' (no motion trails, fewer sparks)
    touch: { magnifier: true } // a loupe above the finger while it is on the world (ui/loupe.js)
});

function copyDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}

// Saved values over the defaults, section by section, so settings added later get their default
function merged(saved) {
    const out = copyDefaults();
    if (!saved || typeof saved !== 'object') return out;
    Object.keys(out).forEach(section => {
        const from = saved[section];
        if (!from || typeof from !== 'object') return;
        Object.keys(out[section]).forEach(key => {
            if (typeof from[key] === typeof out[section][key]) out[section][key] = from[key];
        });
    });
    return out;
}

function load() {
    try {
        return merged(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'));
    } catch (e) {
        return copyDefaults();
    }
}

export const settings = load();

export function saveSettings() {
    try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {
        // Storage full or blocked: the settings still apply for this visit
    }
}

export function resetSettings() {
    const fresh = copyDefaults();
    Object.keys(fresh).forEach(section => { settings[section] = fresh[section]; });
    saveSettings();
}

export function lowGraphics() {
    return settings.graphics.quality === 'low';
}

// The Options screen: sound, the sandbox's starting physics, graphics, the controls and saved data.
import { DEFAULT_SETTINGS, resetSettings, saveSettings, settings } from '../../core/settings.js';
import { applySandboxPhysics, setAudioEnabled, setMasterVolume } from '../bindings.js';
import { forgetKeptOpen } from '../../challenges/packs.js';
import { resetProgress } from '../../challenges/progress.js';
import { applyGraphicsQuality } from '../../render/resolution.js';
import { closeScreen } from '../screens.js';
import { showToast } from '../toast.js';

const DATA_PREFIX = 'gravity_sketch_';
const AUTOSAVE_KEY = 'gravity_sketch_autosave_v1';

const CONTROLS = [
    ['Space', 'Turn gravity on or off'],
    ['Ctrl Z', 'Undo'],
    ['Ctrl Shift Z / Ctrl Y', 'Redo'],
    ['R (hold)', 'Rewind time (sandbox and editor)'],
    ['R', 'Restart the level (in a level)'],
    ['W / Up arrow (hold)', 'Fire thrusters'],
    ['K', 'Kaleidoscope on or off'],
    ['Right-click drag', 'Move an object with any tool'],
    ['Shift', 'Square shapes; a well that pushes'],
    ['Esc', 'Close this screen']
];

const SEGMENT_ON = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500 text-white cursor-pointer';
const SEGMENT_OFF = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-zinc-400 hover:text-white cursor-pointer';
const ACTION_BTN = 'flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-indigo-500/25 '
    + 'hover:text-indigo-200 text-zinc-300 text-xs font-medium transition-all active:scale-95 cursor-pointer';
const DANGER_BTN = 'flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-rose-500/25 '
    + 'hover:text-rose-200 text-zinc-300 text-xs font-medium transition-all active:scale-95 cursor-pointer';

function toggle(id, checked) {
    return `<input id="${id}" type="checkbox" ${checked ? 'checked' : ''} class="sr-only peer">
        <div class="w-9 h-5 bg-white/10 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all relative peer-checked:bg-indigo-500"></div>`;
}

function slider(id, label, valueClass, min, max, step, value, text) {
    return `<div class="flex flex-col gap-1">
        <div class="flex justify-between items-center">
            <span class="text-xs text-zinc-300">${label}</span>
            <span id="${id}Val" class="text-xs font-mono-code ${valueClass}">${text}</span>
        </div>
        <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
    </div>`;
}

function section(icon, title, body) {
    return `<section class="flex flex-col gap-3 p-4 rounded-2xl bg-white/[0.03] border border-white/5">
        <h3 class="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-zinc-400">
            <i data-lucide="${icon}" class="w-3.5 h-3.5 text-indigo-300"></i>${title}
        </h3>
        ${body}
    </section>`;
}

const percent = v => `${Math.round(v * 100)}%`;
const speed = v => `${v.toFixed(2)}x`;
const fixed2 = v => v.toFixed(2);

function render() {
    const a = settings.audio;
    const p = settings.physics;
    const g = settings.graphics;
    return `
    <div class="absolute inset-0 bg-black/55 backdrop-blur-sm" data-close></div>
    <div class="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
        <div class="pointer-events-auto glass-panel rounded-3xl w-[min(720px,100%)] max-h-[92vh] flex flex-col">
            <header class="flex items-center justify-between px-5 pt-5 pb-3">
                <h2 class="flex items-center gap-2 text-lg font-semibold text-white">
                    <i data-lucide="settings" class="w-5 h-5 text-indigo-300"></i>Options
                </h2>
                <button data-close class="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-zinc-300 cursor-pointer" title="Close (Esc)">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            </header>
            <div class="grid sm:grid-cols-2 gap-3 px-5 pb-5 overflow-y-auto no-scrollbar">
                ${section('volume-2', 'Sound', `
                    <label class="flex items-center justify-between cursor-pointer">
                        <span class="text-xs text-zinc-300">Sound effects and notes</span>
                        ${toggle('optAudio', a.enabled)}
                    </label>
                    ${slider('optVolume', 'Master volume', 'text-emerald-300', 0, 1, 0.05, a.volume, percent(a.volume))}
                    <label class="flex items-center justify-between cursor-pointer">
                        <span class="text-xs text-zinc-300">Interface clicks</span>
                        ${toggle('optUiSound', a.ui)}
                    </label>
                `)}
                ${section('monitor', 'Graphics', `
                    <div class="flex items-center justify-between">
                        <span class="text-xs text-zinc-300">Quality</span>
                        <div class="flex gap-1">
                            <button data-quality="high" class="${g.quality === 'high' ? SEGMENT_ON : SEGMENT_OFF}">High</button>
                            <button data-quality="low" class="${g.quality === 'low' ? SEGMENT_ON : SEGMENT_OFF}">Low</button>
                        </div>
                    </div>
                    <p class="text-[11px] leading-relaxed text-zinc-500">Low draws a less sharp picture with no motion trails, fewer sparks and no blur behind the panels, for slower phones and laptops.</p>
                `)}
                ${section('atom', 'Sandbox physics', `
                    ${slider('optTimeScale', 'Simulation speed', 'text-sky-300', 0.25, 1.5, 0.05, p.timeScale, speed(p.timeScale))}
                    ${slider('optRestitution', 'Bounciness', 'text-emerald-300', 0, 1.05, 0.05, p.restitution, fixed2(p.restitution))}
                    ${slider('optFriction', 'Surface friction', 'text-amber-300', 0, 0.9, 0.05, p.friction, fixed2(p.friction))}
                    <label class="flex items-center justify-between cursor-pointer">
                        <span class="text-xs text-zinc-300">Arena floor and walls</span>
                        ${toggle('optFloor', p.floor)}
                    </label>
                    <p class="text-[11px] leading-relaxed text-zinc-500">What the sandbox starts with. The inspector can still change them while you play.</p>
                `)}
                ${section('keyboard', 'Controls', `
                    <label class="flex items-center justify-between cursor-pointer">
                        <span class="text-xs text-zinc-300">Magnifier under your finger</span>
                        ${toggle('optMagnifier', settings.touch.magnifier)}
                    </label>
                    <p class="text-[11px] leading-relaxed text-zinc-500">On a touch screen, a loupe shows the spot under your finger. Tools that act on a tap wait for you to lift it, so you can slide to the exact spot first.</p>
                    <ul class="flex flex-col gap-1.5">
                        ${CONTROLS.map(([keys, what]) => `<li class="flex items-center justify-between gap-3 text-xs">
                            <kbd class="px-1.5 py-0.5 bg-white/10 rounded text-zinc-200 font-mono-code text-[11px] whitespace-nowrap">${keys}</kbd>
                            <span class="text-zinc-400 text-right">${what}</span>
                        </li>`).join('')}
                    </ul>
                `)}
                <div class="sm:col-span-2">
                ${section('database', 'Saved data', `
                    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <button id="optExport" class="${ACTION_BTN}"><i data-lucide="download" class="w-3.5 h-3.5"></i>Export all data</button>
                        <button id="optImport" class="${ACTION_BTN}"><i data-lucide="upload" class="w-3.5 h-3.5"></i>Import data</button>
                        <button id="optResetSettings" class="${ACTION_BTN}"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>Default settings</button>
                        <button id="optResetProgress" class="${DANGER_BTN}"><i data-lucide="trophy" class="w-3.5 h-3.5"></i>Reset challenge progress</button>
                        <button id="optClearSandbox" class="${DANGER_BTN}"><i data-lucide="eraser" class="w-3.5 h-3.5"></i>Forget saved sandbox</button>
                    </div>
                    <input id="optImportFile" type="file" accept=".json,application/json" class="hidden">
                    <p class="text-[11px] leading-relaxed text-zinc-500">Everything is kept in this browser only. Export it to move it to another browser or keep a backup.</p>
                `)}
                </div>
            </div>
        </div>
    </div>`;
}

function allSavedData() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(DATA_PREFIX)) data[key] = localStorage.getItem(key);
    }
    return data;
}

function exportAllData() {
    const blob = new Blob([JSON.stringify({ app: 'gravity-sketch', version: 1, data: allSavedData() }, null, 2)],
        { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doodlefall-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Saved data downloaded');
}

function importAllData(file) {
    const reader = new FileReader();
    reader.onload = ev => {
        let parsed = null;
        try {
            parsed = JSON.parse(ev.target.result);
        } catch (e) {
            parsed = null;
        }
        const data = parsed && parsed.app === 'gravity-sketch' && parsed.data && typeof parsed.data === 'object' ? parsed.data : null;
        const keys = data ? Object.keys(data).filter(k => k.startsWith(DATA_PREFIX) && typeof data[k] === 'string') : [];
        if (keys.length === 0) {
            showToast('That file is not a Doodlefall data export');
            return;
        }
        if (!confirm('Replace the settings, progress and saved sandbox in this browser with the ones in this file?')) return;
        Object.keys(allSavedData()).forEach(k => localStorage.removeItem(k));
        keys.forEach(k => localStorage.setItem(k, data[k]));
        location.hash = 'sandbox';
        location.reload();
    };
    reader.readAsText(file);
}

export const optionsScreen = {
    overlay: true,
    mount(layer) {
        layer.innerHTML = render();
        if (typeof lucide !== 'undefined') lucide.createIcons();
        const $ = id => layer.querySelector('#' + id);
        const bindSlider = (id, format, apply) => {
            $(id).addEventListener('input', e => {
                const v = parseFloat(e.target.value);
                $(id + 'Val').textContent = format(v);
                apply(v);
                saveSettings();
            });
        };

        layer.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeScreen));

        $('optAudio').addEventListener('change', e => {
            settings.audio.enabled = e.target.checked;
            saveSettings();
            setAudioEnabled(e.target.checked);
        });
        $('optUiSound').addEventListener('change', e => {
            settings.audio.ui = e.target.checked;
            saveSettings();
        });
        bindSlider('optVolume', percent, v => {
            settings.audio.volume = v;
            setMasterVolume(v);
        });

        layer.querySelectorAll('[data-quality]').forEach(btn => btn.addEventListener('click', () => {
            settings.graphics.quality = btn.dataset.quality;
            saveSettings();
            applyGraphicsQuality();
            layer.querySelectorAll('[data-quality]').forEach(b => { b.className = b === btn ? SEGMENT_ON : SEGMENT_OFF; });
        }));

        bindSlider('optTimeScale', speed, v => { settings.physics.timeScale = v; applySandboxPhysics(); });
        bindSlider('optRestitution', fixed2, v => { settings.physics.restitution = v; applySandboxPhysics(); });
        bindSlider('optFriction', fixed2, v => { settings.physics.friction = v; applySandboxPhysics(); });
        $('optFloor').addEventListener('change', e => {
            settings.physics.floor = e.target.checked;
            saveSettings();
            applySandboxPhysics();
        });

        $('optMagnifier').addEventListener('change', e => {
            settings.touch.magnifier = e.target.checked;
            saveSettings();
        });

        $('optExport').addEventListener('click', exportAllData);
        $('optImport').addEventListener('click', () => $('optImportFile').click());
        $('optImportFile').addEventListener('change', e => {
            if (e.target.files[0]) importAllData(e.target.files[0]);
            e.target.value = '';
        });
        $('optResetSettings').addEventListener('click', () => {
            resetSettings();
            setAudioEnabled(DEFAULT_SETTINGS.audio.enabled);
            setMasterVolume(DEFAULT_SETTINGS.audio.volume);
            applyGraphicsQuality();
            applySandboxPhysics();
            layer.innerHTML = '';
            optionsScreen.mount(layer); // redraw with the default values
            showToast('Settings back to their defaults');
        });
        $('optResetProgress').addEventListener('click', () => {
            if (!confirm('Forget your stars and best scores for every level? This cannot be undone.')) return;
            resetProgress();
            forgetKeptOpen();
            showToast('Challenge progress reset');
        });
        $('optClearSandbox').addEventListener('click', () => {
            if (!confirm('Forget the sandbox scene saved in this browser? What is on screen now stays, and is saved again when you change it.')) return;
            localStorage.removeItem(AUTOSAVE_KEY);
            showToast('Saved sandbox forgotten');
        });
        return null;
    }
};

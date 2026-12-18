// The Terrain tool's inspector panel: kind and surface chips, height and roughness sliders, the seed and its
// dice, the Ponds, Loose sand, Props, Lava and Tunnel toggles, and Fill width. Everything lands in state.terrain*, which the tool builds from.
import { state } from '../core/state.js';
import { addDrawn } from '../input/pointer.js';
import { autoSaveScene } from '../scene/serialize.js';
import { SURFACES, SURFACE_NAMES, surfaceLabel } from '../terrain/surfaces.js';
import { TERRAIN_KINDS, TERRAIN_KIND_NAMES, fillTerrainWidth, setTerrainKind } from '../tools/terrain.js';

const ON = 'py-1.5 rounded-lg text-xs font-semibold bg-indigo-500 text-white cursor-pointer';
const OFF = 'py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-zinc-400 hover:text-white cursor-pointer';
const CHIP_ON = 'flex items-center justify-center h-8 rounded-lg text-lg bg-indigo-500 cursor-pointer';
const CHIP_OFF = 'flex items-center justify-center h-8 rounded-lg text-lg bg-white/5 hover:bg-white/15 cursor-pointer';
const MAX_SEED = 99999;
const TOGGLES = [
    ['terrainPonds', '💧 Ponds', 'Water in the dips (an ice lake always has its water)'],
    ['terrainLoose', '⏳ Loose sand', 'Loose sand grains on the crests, for wheels to kick up'],
    ['terrainProps', '🌲 Props', 'Trees, rocks, crates, speed bumps and coal seams'],
    ['terrainLava', '🔥 Lava', 'Ponds and the river under a bridge hold lava instead of water (an ice lake keeps its water)'],
    ['terrainTunnel', '🚇 Tunnel', 'A tunnel through a mountain peak or under a volcano, when one is tall enough']
];

function buttons(containerId, entries, cls) {
    const box = document.getElementById(containerId);
    box.innerHTML = '';
    return entries.map(([value, text, title]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.value = value;
        b.textContent = text;
        if (title) {
            b.title = title;
            b.setAttribute('aria-label', title);
        }
        b.className = cls;
        box.appendChild(b);
        return b;
    });
}

export function syncTerrainPanel() {
    document.querySelectorAll('#terrainKinds button').forEach(b => { b.className = (b.dataset.value === state.terrainKind ? ON : OFF) + ' px-1'; });
    document.querySelectorAll('#terrainToggles button').forEach(b => { b.className = state[b.dataset.value] ? ON : OFF; });
    document.querySelectorAll('#terrainSurfaces button').forEach(b => {
        b.className = b.dataset.value === state.terrainSurface ? CHIP_ON : CHIP_OFF;
    });
    const s = surfaceLabel(state.terrainSurface);
    document.getElementById('terrainSurfaceHint').textContent = `${s.label}: ${SURFACES[state.terrainSurface].hint}`;
    document.getElementById('terrainKindHint').textContent = TERRAIN_KINDS[state.terrainKind].hint;
    // Drawn ground takes its shape from the pen, so the shape controls step back
    document.getElementById('terrainShapeControls').style.opacity = state.terrainKind === 'draw' ? '0.45' : '';
    document.getElementById('terrainHeightSlider').value = state.terrainHeight;
    document.getElementById('terrainHeightVal').textContent = `${state.terrainHeight}px`;
    document.getElementById('terrainRoughSlider').value = Math.round(state.terrainRoughness * 100);
    document.getElementById('terrainRoughVal').textContent = `${Math.round(state.terrainRoughness * 100)}%`;
    document.getElementById('terrainSeedInput').value = state.terrainSeed;
}

export function initTerrainPanel() {
    if (!document.getElementById('terrainOptions')) return;
    buttons('terrainKinds', TERRAIN_KIND_NAMES.map(k => [k, `${TERRAIN_KINDS[k].emoji} ${TERRAIN_KINDS[k].label}`]), OFF)
        .forEach(b => b.addEventListener('click', () => { setTerrainKind(b.dataset.value); syncTerrainPanel(); }));
    buttons('terrainToggles', TOGGLES, OFF)
        .forEach(b => b.addEventListener('click', () => { state[b.dataset.value] = !state[b.dataset.value]; syncTerrainPanel(); }));
    buttons('terrainSurfaces', SURFACE_NAMES.map(n => {
        const s = surfaceLabel(n);
        return [n, s.emoji, s.label];
    }), CHIP_OFF).forEach(b => b.addEventListener('click', () => { state.terrainSurface = b.dataset.value; syncTerrainPanel(); }));

    document.getElementById('terrainHeightSlider').addEventListener('input', e => {
        state.terrainHeight = Number(e.target.value);
        syncTerrainPanel();
    });
    document.getElementById('terrainRoughSlider').addEventListener('input', e => {
        state.terrainRoughness = Number(e.target.value) / 100;
        syncTerrainPanel();
    });
    document.getElementById('terrainSeedInput').addEventListener('change', e => {
        const n = Math.round(Number(e.target.value));
        state.terrainSeed = Number.isFinite(n) ? Math.max(1, Math.min(MAX_SEED, n)) : state.terrainSeed;
        syncTerrainPanel();
    });
    document.getElementById('terrainDiceBtn').addEventListener('click', () => {
        state.terrainSeed = 1 + Math.floor(Math.random() * MAX_SEED);
        syncTerrainPanel();
    });
    document.getElementById('terrainFillBtn').addEventListener('click', () => {
        fillTerrainWidth(addDrawn);
        autoSaveScene();
    });
    syncTerrainPanel();
}

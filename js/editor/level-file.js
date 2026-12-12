// The campaign's level files (levels/<id>.json, scene format v4 with the level's id and difficulty): how one is
// written out, and saving one from the level editor through the dev server (dev/serve.py), which is the only
// thing that can write them.
//
// A level file = a v4 level (editor/level.js) whose level settings also hold
//   id (keys the saved progress), difficulty (1-5), and optionally gravityFlip (steps between flips) and
//   carZone {x, y, w, h} (where cars may be dropped).

// Saving to the game's files only makes sense where the game is served from this folder
export function isDevHost() {
    return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

const LEVEL_KEY_ORDER = ['id', 'title', 'hint', 'difficulty', 'pieces', 'par', 'tools', 'toolSettings', 'gravityDir',
    'gravityFlip', 'feed', 'goal', 'carZone', 'pickups'];

// The editor's level (buildLevelDef) as a level file: the settings in a fixed order, and none of what belongs
// to the sandbox around it (whether the floor is on) or to a level being played (levelLocked)
export function toLevelFile(def) {
    const { floorEnabled, level, ...scene } = def;
    const ordered = {};
    [...LEVEL_KEY_ORDER, ...Object.keys(level)].forEach(k => {
        if (level[k] !== undefined && !(k in ordered)) ordered[k] = level[k];
    });
    scene.bodies = scene.bodies.map(b => {
        if (!b.meta || !b.meta.levelLocked) return b;
        const { levelLocked, ...meta } = b.meta;
        return { ...b, meta };
    });
    return { ...scene, level: ordered };
}

// Fractions cut to 7 significant digits: as exact as the physics needs, and short enough to read
function trim(key, value) {
    return typeof value === 'number' && !Number.isInteger(value) ? Number(value.toPrecision(7)) : value;
}

const KEY_ORDER = ['version', 'frame', 'exact', 'level', 'bodies', 'constraints', 'jellies', 'thrusters', 'attractors', 'portals'];

// The file's text: the level settings spread out, then one line per body, joint, hole..., so a change shows
// up in a diff as the lines it touched
export function formatLevelFile(def) {
    const keys = [...KEY_ORDER.filter(k => k in def), ...Object.keys(def).filter(k => !KEY_ORDER.includes(k))];
    const parts = keys.filter(k => def[k] !== undefined).map(k => {
        const value = def[k];
        if (k === 'level') {
            const lines = Object.keys(value).filter(s => value[s] !== undefined)
                .map(s => `    ${JSON.stringify(s)}: ${JSON.stringify(value[s], trim)}`);
            return `  "level": {\n${lines.join(',\n')}\n  }`;
        }
        if (Array.isArray(value) && value.length > 0) {
            return `  ${JSON.stringify(k)}: [\n${value.map(item => `    ${JSON.stringify(item, trim)}`).join(',\n')}\n  ]`;
        }
        return `  ${JSON.stringify(k)}: ${JSON.stringify(value, trim)}`;
    });
    return `{\n${parts.join(',\n')}\n}\n`;
}

// Write a level back to its file. Resolves to true once it is on disk.
export async function saveLevelFile(def) {
    try {
        const res = await fetch(`/levels/${encodeURIComponent(def.level.id)}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: formatLevelFile(def)
        });
        return res.ok;
    } catch (e) {
        return false;
    }
}

// When the server can't write: the file as a download, to put in levels/ by hand
export function downloadLevelFile(def) {
    const url = URL.createObjectURL(new Blob([formatLevelFile(def)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${def.level.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

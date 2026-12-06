// Share links for levels: #level=<code>, where the code is the level's JSON, deflated and written in base64url
// so it fits in an address. Opening one shows the shared level's card (ui/screens/shared.js).
import { sanitizeLevelDef } from './level.js';

// Keep 3 decimals: plenty for positions in a 1600 x 900 world, and much shorter
export function compactNumbers(key, value) {
    return typeof value === 'number' && !Number.isInteger(value) ? Math.round(value * 1000) / 1000 : value;
}

function toBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code) {
    const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(bin, c => c.charCodeAt(0));
}

export async function encodeLevel(def) {
    const json = JSON.stringify(def, compactNumbers);
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

// The level in a share code, checked, or null if the code can't be read
export async function decodeLevel(code) {
    try {
        const stream = new Blob([fromBase64Url(code)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return sanitizeLevelDef(JSON.parse(await new Response(stream).text()));
    } catch (e) {
        return null;
    }
}

export function shareUrl(code) {
    return `${location.origin}${location.pathname}#level=${code}`;
}

// A file name for a level: its title in lowercase words
export function levelFileName(def) {
    const slug = (def.level.title || 'level').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return `${slug || 'level'}.gravity-level.json`;
}

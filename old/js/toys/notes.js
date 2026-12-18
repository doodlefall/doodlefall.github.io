// Note blocks that play their pitch when hit.
import { PENTATONIC_NOTES, playToneNote } from '../audio/audio.js';
import { state } from '../core/state.js';
import { WORLD } from '../core/view.js';
import { createStrokeRigidBody } from '../physics/factories.js';

const NOTE_SCALE = PENTATONIC_NOTES; // C3 .. C6

export function noteHue(note) {
    const idx = Math.max(0, NOTE_SCALE.indexOf(note));
    return Math.round((idx / (NOTE_SCALE.length - 1)) * 300);
}

export function noteForHeight(y) {
    const t = 1 - Math.max(0, Math.min(1, y / WORLD.h));
    return NOTE_SCALE[Math.round(t * (NOTE_SCALE.length - 1))];
}

// ---- Note blocks -----------------------------------------------------
export function createNoteBlock(start, end) {
    let a = start;
    let b = end;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 12) {
        a = { x: start.x - 36, y: start.y };
        b = { x: start.x + 36, y: start.y };
    }
    const note = state.notePitch === 'auto' ? noteForHeight((a.y + b.y) / 2) : state.notePitch;
    const body = createStrokeRigidBody([a, b], Math.max(12, state.brushSize), `hsl(${noteHue(note)}, 85%, 60%)`, true);
    if (!body) return null;
    body.customMeta.note = note;
    return body;
}

export function ringNoteBlock(block, impactSpeed) {
    const meta = block.customMeta;
    const now = performance.now();
    if (meta._lastRing && now - meta._lastRing < 70) return;
    meta._lastRing = now;
    meta.flash = 1;
    playToneNote(meta.note, Math.max(0.15, Math.min(0.9, (impactSpeed - 0.5) / 8)), '8n');
}

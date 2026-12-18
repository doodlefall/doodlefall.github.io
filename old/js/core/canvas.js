// The drawing canvas and its 2D context.

export const canvas = document.getElementById('worldCanvas');
// Opaque: every frame paints all of it, so the browser needn't blend the page in from behind
export const ctx = canvas.getContext('2d', { alpha: false });

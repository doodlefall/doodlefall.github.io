// How etched metal looks (physics/etch.js has the pits). A stub for now.

// A solid shape: called clipped to its outline, in its own frame (unturned, from its position), after its
// material is painted. e: its extent in that frame (render/materials.js localExtent)
export function drawEtchSolid(b, meta, e) {}

// A stroke: called after its material is drawn, in the frame its localPoints are in. trace: traces its line;
// t: its thickness
export function drawEtchStroke(b, meta, trace, t) {}

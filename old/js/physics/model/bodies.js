// Makers of the usual shapes, after Matter.js 0.19's Bodies (MIT), step for step: a circle is the same
// polygon Matter made (its corners rounded to 3 decimals), with the same area, which the Box2D side's
// density depends on (box2d/body.js). options are the fields of the body (Body.create); x, y its middle.
import { Body } from './body.js';
import { Bounds } from './bounds.js';
import { extend } from './common.js';
import { Vector } from './vector.js';
import { Vertices } from './vertices.js';

// options.chamfer ({ radius, quality, qualityMin, qualityMax }: see Vertices.chamfer) rounds the corners
// off; it is taken out of options (the caller's own object) as Matter did
function rectangle(x, y, width, height, options) {
    options = options || {};
    const shape = {
        label: 'Rectangle Body',
        position: { x, y },
        vertices: Vertices.fromPath('L 0 0 L ' + width + ' 0 L ' + width + ' ' + height + ' L 0 ' + height)
    };
    if (options.chamfer) {
        const chamfer = options.chamfer;
        shape.vertices = Vertices.chamfer(shape.vertices, chamfer.radius, chamfer.quality, chamfer.qualityMin, chamfer.qualityMax);
        delete options.chamfer;
    }
    return Body.create(extend({}, shape, options));
}

// A polygon with an even number of sides, 10 to maxSides (25 when left out): about one per px of radius.
// body.circleRadius keeps the radius.
function circle(x, y, radius, options, maxSides) {
    options = options || {};
    const shape = {
        label: 'Circle Body',
        circleRadius: radius
    };
    maxSides = maxSides || 25;
    let sides = Math.ceil(Math.max(10, Math.min(maxSides, radius)));
    if (sides % 2 === 1) sides += 1; // even, so it is the same on both sides
    return Bodies.polygon(x, y, sides, radius, extend({}, shape, options));
}

// A regular polygon with its corners radius from the middle (a circle for fewer than 3 sides). The first
// corner is half a side's turn from straight right.
function polygon(x, y, sides, radius, options) {
    options = options || {};
    if (sides < 3) return Bodies.circle(x, y, radius, options);

    const theta = 2 * Math.PI / sides;
    const offset = theta * 0.5;
    let path = '';
    for (let i = 0; i < sides; i += 1) {
        const angle = offset + (i * theta);
        const xx = Math.cos(angle) * radius;
        const yy = Math.sin(angle) * radius;
        path += 'L ' + xx.toFixed(3) + ' ' + yy.toFixed(3) + ' ';
    }
    const shape = {
        label: 'Polygon Body',
        position: { x, y },
        vertices: Vertices.fromPath(path)
    };
    if (options.chamfer) {
        const chamfer = options.chamfer;
        shape.vertices = Vertices.chamfer(shape.vertices, chamfer.radius, chamfer.quality, chamfer.qualityMin, chamfer.qualityMax);
        delete options.chamfer;
    }
    return Body.create(extend({}, shape, options));
}

// A body from outlines (vertexSets: one list of points, or a list of them), centred on x, y. A convex
// outline is put in clockwise order (sorting the caller's list); a concave one becomes its convex hull, as
// Matter did without its optional decomposition library (the game never loaded it). Several outlines make a
// compound body of one part each; with flagInternal, the corners where two parts meet are marked
// isInternal. removeCollinear, minimumArea and removeDuplicatePoints only ever served that decomposition.
function fromVertices(x, y, vertexSets, options, flagInternal) {
    options = options || {};
    const parts = [];
    flagInternal = typeof flagInternal !== 'undefined' ? flagInternal : false;

    if (!Array.isArray(vertexSets[0])) vertexSets = [vertexSets];

    for (let v = 0; v < vertexSets.length; v += 1) {
        let vertices = vertexSets[v];
        if (Vertices.isConvex(vertices)) {
            vertices = Vertices.clockwiseSort(vertices);
        } else {
            vertices = Vertices.hull(vertices);
        }
        parts.push({ position: { x, y }, vertices });
    }

    for (let i = 0; i < parts.length; i++) parts[i] = Body.create(extend(parts[i], options));

    // Corners that two parts share (within about 2 px) are inside the body, not on its outline
    if (flagInternal) {
        const coincidentMaxDist = 5;
        for (let i = 0; i < parts.length; i++) {
            const partA = parts[i];
            for (let j = i + 1; j < parts.length; j++) {
                const partB = parts[j];
                if (!Bounds.overlaps(partA.bounds, partB.bounds)) continue;
                const pav = partA.vertices;
                const pbv = partB.vertices;
                for (let k = 0; k < partA.vertices.length; k++) {
                    for (let z = 0; z < partB.vertices.length; z++) {
                        const da = Vector.magnitudeSquared(Vector.sub(pav[(k + 1) % pav.length], pbv[z]));
                        const db = Vector.magnitudeSquared(Vector.sub(pav[k], pbv[(z + 1) % pbv.length]));
                        if (da < coincidentMaxDist && db < coincidentMaxDist) {
                            pav[k].isInternal = true;
                            pbv[z].isInternal = true;
                        }
                    }
                }
            }
        }
    }

    if (parts.length > 1) {
        const body = Body.create(extend({ parts: parts.slice(0) }, options));
        Body.setPosition(body, { x, y });
        return body;
    }
    return parts[0];
}

// The makers call each other through this object, as Matter's did
export const Bodies = { rectangle, circle, polygon, fromVertices };

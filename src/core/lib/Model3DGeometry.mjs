/**
 * Geometry helpers for 3D models.
 *
 * Every 3D model format is read into the same plain structure, which the operations
 * work on and every writer starts from:
 *
 *   model = {format: string, unitNote: string, parts: Part[]}
 *   Part  = {
 *       name: string,
 *       positions: Float32Array,      // x, y, z per vertex, in millimetres, Z up
 *       indices: Uint32Array,         // three vertex numbers per triangle, anticlockwise from outside
 *       colour: number[]|null,        // one linear RGB colour (0-1) for the whole part
 *       colours: Float32Array|null    // or linear RGB per vertex
 *   }
 *
 * Design: docs/Model3DOperations.md
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import { Matrix4, Vector3 } from "three";

/**
 * Joins vertices that have exactly the same position (and colour), and numbers the
 * triangles by vertex. Formats such as STL repeat every shared vertex.
 *
 * @param {Float32Array} positions
 * @param {Float32Array|null} colours - Linear RGB per vertex
 * @param {ArrayLike<number>|null} indices - Existing vertex numbers, or null if every three vertices are a triangle
 * @returns {{positions: Float32Array, colours: Float32Array|null, indices: Uint32Array}}
 */
export function weld(positions, colours = null, indices = null) {
    const count = positions.length / 3;
    // Adding 0 turns -0 into 0, so that both have the same bits
    const pos = positions.map(v => v + 0);
    const bits = new Uint32Array(pos.buffer);
    const colourBits = colours ? new Uint32Array(Float32Array.from(colours).buffer) : null;

    // Hash table of vertex numbers with linear probing; far faster than a Map with string keys
    let size = 16;
    while (size < count * 2) size *= 2;
    const table = new Int32Array(size).fill(-1);
    const remap = new Uint32Array(count);
    const kept = new Uint32Array(count);
    let keptCount = 0;

    const same = (a, b) => {
        for (let k = 0; k < 3; k++) {
            if (bits[a * 3 + k] !== bits[b * 3 + k]) return false;
            if (colourBits && colourBits[a * 3 + k] !== colourBits[b * 3 + k]) return false;
        }
        return true;
    };

    for (let v = 0; v < count; v++) {
        let hash = 0;
        for (let k = 0; k < 3; k++) {
            hash = Math.imul(hash ^ bits[v * 3 + k], 0x9E3779B1);
            hash ^= hash >>> 15;
        }
        let slot = hash & (size - 1);
        while (table[slot] !== -1 && !same(kept[table[slot]], v)) slot = (slot + 1) & (size - 1);
        if (table[slot] === -1) {
            kept[keptCount] = v;
            table[slot] = keptCount++;
        }
        remap[v] = table[slot];
    }

    const pick = source => {
        const out = new Float32Array(keptCount * 3);
        for (let i = 0; i < keptCount; i++) {
            out.set(source.subarray(kept[i] * 3, kept[i] * 3 + 3), i * 3);
        }
        return out;
    };
    return {
        positions: pick(pos),
        colours: colours ? pick(Float32Array.from(colours)) : null,
        indices: indices ? Uint32Array.from(indices, i => remap[i]) : remap
    };
}


/**
 * Applies a matrix to a model. Triangles are turned round if the matrix mirrors them,
 * so that they still face outwards.
 *
 * @param {Object} model
 * @param {Matrix4} matrix
 * @returns {Object} A new model
 */
export function applyMatrix(model, matrix) {
    return { ...model, parts: model.parts.map(part => transformPart(part, matrix)) };
}


/**
 * Applies a matrix to one part.
 *
 * @param {Object} part
 * @param {Matrix4} matrix
 * @returns {Object} A new part
 */
export function transformPart(part, matrix) {
    const m = matrix.elements, p = part.positions;
    const positions = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
        const x = p[i], y = p[i + 1], z = p[i + 2];
        positions[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
        positions[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        positions[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    let indices = part.indices;
    if (matrix.determinant() < 0) {
        indices = indices.slice();
        for (let i = 0; i < indices.length; i += 3) {
            [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
        }
    }
    return { ...part, positions, indices };
}


/**
 * Returns the smallest box around the model's triangles.
 *
 * @param {Object[]} parts
 * @returns {{min: number[], max: number[], size: number[], centre: number[]}}
 */
export function bounds(parts) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const { positions, indices } of parts) {
        for (let i = 0; i < indices.length; i++) {
            for (let k = 0; k < 3; k++) {
                const v = positions[indices[i] * 3 + k];
                if (v < min[k]) min[k] = v;
                if (v > max[k]) max[k] = v;
            }
        }
    }
    return {
        min, max,
        size: max.map((v, k) => v - min[k]),
        centre: max.map((v, k) => (v + min[k]) / 2)
    };
}


/**
 * Rounds tiny errors (such as cos 90° = 6e-17) in a matrix to 0.
 *
 * @param {Matrix4} matrix
 * @returns {Matrix4}
 */
function cleanMatrix(matrix) {
    matrix.elements = matrix.elements.map(v => Math.abs(v - Math.round(v)) < 1e-12 ? Math.round(v) : v);
    return matrix;
}


/**
 * Rotates, mirrors, scales and positions a model, in that order. Sizes are measured
 * after the rotation, so "height" is the height of the model as it ends up.
 *
 * @param {Object} model
 * @param {Object} options
 * @param {number[]} options.rotate - Degrees around X, then Y, then Z
 * @param {string} options.mirror - "None", "X", "Y" or "Z"
 * @param {string} options.scaleTo - "percent", "longest", "x", "y" or "z"
 * @param {number} options.scaleValue - Per cent, or millimetres
 * @param {string} options.scaleAxes - "xyz", "x", "y" or "z"
 * @param {string} options.position - "keep", "centre" or "bed"
 * @returns {Object} A new model
 */
export function transformModel(model, { rotate, mirror, scaleTo, scaleValue, scaleAxes, position }) {
    const { centre } = bounds(model.parts);
    const radians = rotate.map(d => d * Math.PI / 180);
    const turn = new Matrix4().makeRotationZ(radians[2])
        .multiply(new Matrix4().makeRotationY(radians[1]))
        .multiply(new Matrix4().makeRotationX(radians[0]));
    const flip = new Matrix4().makeScale(...["X", "Y", "Z"].map(axis => axis === mirror ? -1 : 1));

    // Turn around the model's own centre
    model = applyMatrix(model, cleanMatrix(flip.multiply(turn))
        .multiply(new Matrix4().makeTranslation(-centre[0], -centre[1], -centre[2])));

    let box = bounds(model.parts);
    let factor = scaleValue / 100;
    if (scaleTo !== "percent") {
        const current = scaleTo === "longest" ? Math.max(...box.size) : box.size["xyz".indexOf(scaleTo)];
        if (!(current > 0)) throw new RangeError("The model has no size in that direction, so it cannot be scaled to a length.");
        factor = scaleValue / current;
    }
    const resize = new Matrix4().makeScale(...["x", "y", "z"].map(axis => scaleAxes.includes(axis) ? factor : 1));
    model = applyMatrix(model, resize);

    box = bounds(model.parts);
    const target = position === "keep" ? centre :
        position === "bed" ? [0, 0, box.size[2] / 2] : [0, 0, 0];
    return applyMatrix(model, new Matrix4().makeTranslation(...target.map((v, k) => v - box.centre[k])));
}


/**
 * Measures one part and checks whether its surface is closed.
 *
 * @param {Object} part
 * @returns {Object} {area, volume, bodies, openEdges, sharedEdges, flippedEdges}, in mm² and mm³
 */
export function measurePart(part) {
    // Colours can split a vertex in two, so join by position alone
    const { positions, indices } = weld(part.positions, null, part.indices);
    const vertices = positions.length / 3;
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
    const origin = new Vector3(...bounds([part]).centre);

    // Connected bodies: union-find over the vertices
    const parent = new Uint32Array(vertices).map((_, i) => i);
    const find = i => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    };

    let area = 0, volume = 0, edgeCount = 0;
    // One number per triangle side: which two vertices, and in which direction
    const edges = new Float64Array(indices.length);
    for (let i = 0; i < indices.length; i += 3) {
        const tri = [indices[i], indices[i + 1], indices[i + 2]];
        if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) continue; // No area
        a.fromArray(positions, tri[0] * 3).sub(origin);
        b.fromArray(positions, tri[1] * 3).sub(origin);
        c.fromArray(positions, tri[2] * 3).sub(origin);
        volume += a.dot(n.crossVectors(b, c)) / 6;
        area += b.sub(a).cross(c.sub(a)).length() / 2;
        for (let k = 0; k < 3; k++) {
            const from = tri[k], to = tri[(k + 1) % 3];
            edges[edgeCount++] = (Math.min(from, to) * vertices + Math.max(from, to)) * 2 + (from < to ? 0 : 1);
            parent[find(from)] = find(to);
        }
    }

    const roots = new Set();
    for (const i of indices) roots.add(find(i));

    // In a closed surface every edge is used by two triangles, once in each direction
    const sorted = edges.subarray(0, edgeCount).sort();
    let openEdges = 0, sharedEdges = 0, flippedEdges = 0;
    for (let i = 0; i < edgeCount;) {
        const edge = Math.floor(sorted[i] / 2);
        let j = i, forwards = 0;
        for (; j < edgeCount && Math.floor(sorted[j] / 2) === edge; j++) forwards += 1 - sorted[j] % 2;
        if (j - i === 1) openEdges++;
        else if (j - i > 2) sharedEdges++;
        else if (forwards !== 1) flippedEdges++;
        i = j;
    }
    return { area, volume, bodies: roots.size, openEdges, sharedEdges, flippedEdges };
}


/**
 * Converts one sRGB channel (0-1) to linear light.
 *
 * @param {number} v
 * @returns {number}
 */
export function toLinear(v) {
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}


/**
 * Converts one linear channel to an sRGB byte.
 *
 * @param {number} v
 * @returns {number} 0-255
 */
export function toSRGBByte(v) {
    v = Math.min(1, Math.max(0, v));
    return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
}


/**
 * Converts a linear RGB colour to #RRGGBB.
 *
 * @param {number[]} colour
 * @returns {string}
 */
export function toHexColour(colour) {
    return "#" + Array.from(colour, v => toSRGBByte(v).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * Recognises 3D model files.
 *
 * Most of these formats have no fixed signature at the start: binary STL is only recognised by
 * its length, OBJ by its lines of text, and 3MF by a file inside a zip. So this looks at the
 * content, which the byte patterns in FileSignatures.mjs cannot do.
 *
 * Kept apart from Model3D.mjs so that FileType.mjs, which most of the app uses, does not load three.js.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Utils from "../Utils.mjs";

export const STL_BINARY = "STL (binary)", STL_ASCII = "STL (ASCII)", OBJ = "OBJ", PLY = "PLY", THREEMF = "3MF",
    GLB = "GLB (binary glTF)", GLTF = "glTF";

/** The name of these file types in 'Detect File Type'. */
export const MODEL_CATEGORY = "3D models";

/** File type details, in the same form as the entries in FileSignatures.mjs. */
export const MODEL_FILE_TYPES = {
    [STL_BINARY]: { name: "STL 3D model (binary)", extension: "stl", mime: "model/stl", description: "" },
    [STL_ASCII]: { name: "STL 3D model (ASCII)", extension: "stl", mime: "model/stl", description: "" },
    [OBJ]: { name: "Wavefront OBJ 3D model", extension: "obj", mime: "model/obj", description: "" },
    [PLY]: { name: "Polygon File Format 3D model", extension: "ply", mime: "model/ply", description: "" },
    [THREEMF]: { name: "3D Manufacturing Format model", extension: "3mf", mime: "model/3mf", description: "" },
    [GLB]: { name: "glTF 3D model (binary)", extension: "glb", mime: "model/gltf-binary", description: "" },
    [GLTF]: { name: "glTF 3D model (JSON)", extension: "gltf", mime: "model/gltf+json", description: "" }
};

/** How much of each end of the file to look at. */
const SAMPLE = 65536;

/**
 * Returns how many triangles a binary STL file says it has.
 *
 * @param {Uint8Array|byteArray} data
 * @returns {number} 0 if the data is too short
 */
export function binarySTLCount(data) {
    return data.length < 134 ? 0 : (data[80] | data[81] << 8 | data[82] << 16 | data[83] << 24) >>> 0;
}


/**
 * Recognises a 3D model file.
 *
 * @param {Uint8Array|byteArray} data
 * @returns {string|null} One of the formats above, or null if it is not a 3D model
 */
export function detectModelFormat(data) {
    const head = Utils.byteArrayToChars(data.slice(0, SAMPLE));
    if (head.startsWith("glTF")) return GLB;
    if (/^ply\r?\n(?:(?:comment|obj_info)[^\n]*\n)*format /.test(head)) return PLY;

    // A zip lists its files at the end, and names each one before its data
    const ends = () => head + "\n" + Utils.byteArrayToChars(data.slice(Math.max(SAMPLE, data.length - SAMPLE)));
    if (head.startsWith("PK\x03\x04")) return /3D\/[\w./-]*\.model/i.test(ends()) ? THREEMF : null;

    // Check the length before the text, because a binary STL's title may start with "solid"
    const count = binarySTLCount(data);
    if (count && data.length === 84 + count * 50) return STL_BINARY;
    if (/^\s*solid\b[^\r\n]*[\r\n]\s*(?:facet\s+normal|endsolid)\b/i.test(head)) return STL_ASCII;
    if (/^\s*\{/.test(head)) return /"asset"\s*:\s*\{[^{}]*"version"/.test(ends()) ? GLTF : null;

    // Vertices: at least the three that one triangle needs
    const vertices = head.match(/^[ \t]*v(?:[ \t]+[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?){3}/gim);
    return vertices?.length >= 3 ? OBJ : null;
}

/**
 * Reads, writes and displays 3D model files (STL, OBJ, PLY, 3MF, glTF/GLB).
 *
 * three.js loaders read every format except 3MF (see Model3MF.mjs). Files are written
 * from the shared structure described in Model3DGeometry.mjs.
 *
 * Design, formats and limits: docs/Model3DOperations.md
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import { Matrix4, Vector3 } from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import OperationError from "../errors/OperationError.mjs";
import Utils from "../Utils.mjs";
import { binarySTLCount, detectModelFormat, GLB, GLTF, OBJ, PLY, STL_ASCII, STL_BINARY, THREEMF } from "./Model3DDetect.mjs";
import { toSRGBByte, transformPart, weld } from "./Model3DGeometry.mjs";
import { format, read3MF, write3MF } from "./Model3MF.mjs";

/** The formats that can be written. All of them, and .gltf files, can be read. */
export const OUTPUT_FORMATS = [STL_BINARY, STL_ASCII, OBJ, PLY, THREEMF, GLB];

/** Shown in operation descriptions. */
export const READS = "Reads STL, OBJ, PLY, 3MF and glTF (.glb, or .gltf with its data embedded). The format is detected from the data.";

const ASSUMED_MM = "millimetres (assumed: this format does not record units)";

// glTF is in metres with Y up; models here are in millimetres with Z up
const FROM_GLTF = new Matrix4().set(1000, 0, 0, 0, 0, 0, -1000, 0, 0, 1000, 0, 0, 0, 0, 0, 1);


/**
 * Works out the format of a 3D model file. Files that are only nearly right are let through
 * where the reader can cope or gives a more helpful error.
 *
 * @param {Uint8Array} bytes
 * @returns {string} One of OUTPUT_FORMATS, or GLTF for the JSON form
 */
export function identifyModel(bytes) {
    const found = detectModelFormat(bytes);
    if (found) return found;
    const head = Utils.byteArrayToChars(bytes.subarray(0, 4096));
    if (head.startsWith("PK")) return THREEMF;
    if (/^\s*\{/.test(head)) return GLTF;
    if (/^\s*ISO-10303-21/.test(head)) {
        throw new OperationError("This is a STEP file. STEP stores exact CAD surfaces rather than triangles, and is not supported. Export it as STL or 3MF from the CAD program first.");
    }
    if (/^\s*<svg|^\s*<\?xml[\s\S]*<svg/i.test(head)) {
        throw new OperationError("This is an SVG image, not a 3D model. Use 'Render Image' to display it.");
    }
    const count = binarySTLCount(bytes);
    if (count && bytes.length > 84 + count * 50) return STL_BINARY; // Extra bytes at the end
    throw new OperationError("The input is not a 3D model in a supported format (STL, OBJ, PLY, 3MF, glTF or GLB). If it is encoded, for example as Base64, decode it first.");
}


/**
 * Reads a 3D model file.
 *
 * @param {ArrayBuffer} input
 * @returns {Promise<Object>} The model; see Model3DGeometry.mjs
 */
export async function readModel(input) {
    const bytes = new Uint8Array(input);
    if (!bytes.length) throw new OperationError("There is no input. Open a 3D model file as the input.");
    const format = identifyModel(bytes);
    let model;
    try {
        switch (format) {
            case THREEMF:
                model = read3MF(bytes);
                break;
            case GLB:
            case GLTF:
                model = { unitNote: "metres (glTF is always in metres)", parts: await readGLTF(embedGLTF(bytes, false)) };
                break;
            case OBJ:
                model = { unitNote: ASSUMED_MM, parts: partsOf(new OBJLoader().parse(new TextDecoder().decode(bytes)), false) };
                break;
            case PLY:
                model = { unitNote: ASSUMED_MM, parts: [partOf(new PLYLoader().parse(input))] };
                // The loader gives a point cloud three points per "triangle" if it has no faces
                if (!/element\s+(face|tristrips)\s+[1-9]/.test(Utils.byteArrayToChars(bytes.subarray(0, 65536)))) model.parts = [];
                break;
            default:
                model = { unitNote: ASSUMED_MM, parts: [partOf(new STLLoader().parse(input))] };
        }
    } catch (err) {
        if (err instanceof OperationError) throw err;
        throw new OperationError(`The input looks like ${format}, but could not be read: ${err.message || err}`);
    }

    model.parts = model.parts.filter(part => part.indices.length >= 3);
    if (!model.parts.length) throw new OperationError(`This ${format} file has no triangles. Point clouds, lines and empty files are not supported.`);
    for (const { positions, indices } of model.parts) {
        for (let i = 0; i < positions.length; i++) {
            if (!Number.isFinite(positions[i])) throw new OperationError(`This ${format} file has a coordinate that is not a number, so it is damaged.`);
        }
        const vertices = positions.length / 3;
        for (let i = 0; i < indices.length; i++) {
            if (indices[i] >= vertices) throw new OperationError(`This ${format} file has a triangle that uses a vertex that does not exist, so it is damaged.`);
        }
    }
    model.format = format === GLTF ? GLB : format;
    return model;
}


/**
 * Turns a three.js geometry into a part.
 *
 * @param {BufferGeometry} geometry
 * @param {string} [name]
 * @param {number[]|null} [colour]
 * @returns {Object}
 */
function partOf(geometry, name = "", colour = null) {
    const { position, color } = geometry.attributes;
    const unpack = attribute => {
        const out = new Float32Array(attribute.count * 3), v = new Vector3();
        for (let i = 0; i < attribute.count; i++) v.fromBufferAttribute(attribute, i).toArray(out, i * 3);
        return out;
    };
    if (!position) return { name, colour, positions: new Float32Array(), colours: null, indices: new Uint32Array() };
    const { positions, colours, indices } = weld(unpack(position), color ? unpack(color) : null, geometry.index?.array);
    return { name, colour, positions, colours, indices };
}


/**
 * Turns every mesh in a three.js scene into a part.
 *
 * @param {Object3D} scene
 * @param {boolean} useColour - Whether the materials' colours come from the file
 * @returns {Object[]}
 */
function partsOf(scene, useColour) {
    const parts = [];
    scene.updateMatrixWorld(true);
    scene.traverse(object => {
        if (!object.isMesh) return;
        const colour = useColour ? object.material.color.toArray() : null;
        // White is what a material without a colour gives, so it is left as "no colour"
        const part = partOf(object.geometry, object.name, colour?.every(v => v === 1) ? null : colour);
        parts.push(transformPart(part, object.matrixWorld));
    });
    return parts;
}


/**
 * Reads the geometry and plain colours of a GLB file.
 *
 * @param {Uint8Array} glb - From embedGLTF
 * @returns {Promise<Object[]>}
 */
async function readGLTF(glb) {
    const { scene } = await new GLTFLoader().parseAsync(glb.buffer, "");
    return partsOf(scene, true).map(part => transformPart(part, FROM_GLTF));
}


/**
 * Repacks a .glb or .gltf file as one GLB. Data URIs become binary, because the loader
 * would fetch them, which the page's Content Security Policy blocks.
 *
 * @param {Uint8Array} bytes
 * @param {boolean} keepTextures - Images need the browser's DOM, so they are left out when only reading
 * @returns {Uint8Array}
 */
function embedGLTF(bytes, keepTextures) {
    const decoder = new TextDecoder();
    let json, bin = null;
    if (bytes[0] === 0x67) { // "g" of glTF: a GLB
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (view.getUint32(4, true) !== 2) throw new OperationError("This is a glTF version 1 file. Only version 2 is supported.");
        for (let at = 12; at + 8 <= bytes.length;) {
            const length = view.getUint32(at, true), type = view.getUint32(at + 4, true);
            const chunk = bytes.subarray(at + 8, at + 8 + length);
            if (type === 0x4E4F534A) json = JSON.parse(decoder.decode(chunk));
            else if (type === 0x004E4942) bin ??= chunk;
            at += 8 + length;
        }
    } else {
        json = JSON.parse(decoder.decode(bytes));
    }
    if (!json?.asset) throw new OperationError("The input is JSON, but not a glTF file.");

    const unsupported = (json.extensionsRequired || []).find(e => /draco|meshopt/i.test(e)) ||
        (json.extensionsUsed || []).find(e => e === "EXT_mesh_gpu_instancing");
    if (unsupported) throw new OperationError(`This glTF file uses ${unsupported}, which is not supported. Export it again without mesh compression or instancing.`);

    // Join all buffers into one
    const buffers = (json.buffers || []).map((buffer, i) => {
        if (buffer.uri === undefined) return bin || new Uint8Array();
        const m = /^data:[^,]*;base64,/.exec(buffer.uri);
        if (!m) throw new OperationError(`This glTF file keeps its data in a separate file ('${buffer.uri.slice(0, 100)}'). Export it as a single .glb file instead.`);
        return Uint8Array.from(atob(buffer.uri.slice(m[0].length)), c => c.charCodeAt(0));
    });
    const starts = [];
    let total = 0;
    for (const buffer of buffers) {
        starts.push(total);
        total += Math.ceil(buffer.length / 4) * 4;
    }
    const joined = new Uint8Array(total);
    buffers.forEach((buffer, i) => joined.set(buffer, starts[i]));
    for (const view of json.bufferViews || []) {
        view.byteOffset = (view.byteOffset || 0) + starts[view.buffer];
        view.buffer = 0;
    }
    if (total) json.buffers = [{ byteLength: total }];

    if (!keepTextures) {
        for (const key of ["images", "textures", "samplers", "animations", "extensions"]) delete json[key];
        const keepsGeometry = e => e === "KHR_mesh_quantization";
        json.extensionsUsed = (json.extensionsUsed || []).filter(keepsGeometry);
        json.extensionsRequired = (json.extensionsRequired || []).filter(keepsGeometry);
        json.materials = (json.materials || []).map(({ name, pbrMetallicRoughness }) => ({
            name, pbrMetallicRoughness: { baseColorFactor: pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1] }
        }));
    }
    return packGLB(json, joined);
}


/**
 * Puts glTF JSON and binary data together as a GLB file.
 *
 * @param {Object} json
 * @param {Uint8Array} bin - Its length must be a multiple of 4
 * @returns {Uint8Array}
 */
function packGLB(json, bin) {
    let text = new TextEncoder().encode(JSON.stringify(json));
    if (text.length % 4) {
        const padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20);
        padded.set(text);
        text = padded;
    }
    const out = new Uint8Array(20 + text.length + (bin.length ? 8 + bin.length : 0));
    const view = new DataView(out.buffer);
    [0x46546C67, 2, out.length, text.length, 0x4E4F534A].forEach((v, i) => view.setUint32(i * 4, v, true));
    out.set(text, 20);
    if (bin.length) {
        view.setUint32(20 + text.length, bin.length, true);
        view.setUint32(24 + text.length, 0x004E4942, true);
        out.set(bin, 28 + text.length);
    }
    return out;
}


/**
 * Writes a model as a file.
 *
 * @param {Object} model
 * @param {string} outputFormat - One of OUTPUT_FORMATS
 * @returns {ArrayBuffer}
 */
export function writeModel(model, outputFormat) {
    const writers = {
        [STL_BINARY]: writeBinarySTL, [STL_ASCII]: writeAsciiSTL, [OBJ]: writeOBJ,
        [PLY]: writePLY, [THREEMF]: write3MF, [GLB]: writeGLB
    };
    if (!writers[outputFormat]) throw new OperationError(`Unknown output format '${outputFormat}'.`);
    const bytes = writers[outputFormat](model);
    return bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
}


/**
 * Calls back with the outward direction and corners of every triangle.
 *
 * @param {Object} model
 * @param {function(Vector3, Vector3[])} callback
 */
function forEachTriangle(model, callback) {
    const corners = [new Vector3(), new Vector3(), new Vector3()];
    const normal = new Vector3(), side = new Vector3();
    for (const { positions, indices } of model.parts) {
        for (let i = 0; i < indices.length; i += 3) {
            corners.forEach((corner, k) => corner.fromArray(positions, indices[i + k] * 3));
            normal.subVectors(corners[1], corners[0]).cross(side.subVectors(corners[2], corners[0])).normalize();
            callback(normal, corners);
        }
    }
}


/**
 * @param {Object} model
 * @returns {Uint8Array}
 */
function writeBinarySTL(model) {
    const count = countTriangles(model);
    const out = new Uint8Array(84 + count * 50), view = new DataView(out.buffer);
    out.set(new TextEncoder().encode("Binary STL written by CyberChefCloud"));
    view.setUint32(80, count, true);
    let at = 84;
    forEachTriangle(model, (normal, corners) => {
        for (const v of [normal, ...corners]) {
            view.setFloat32(at, v.x, true);
            view.setFloat32(at + 4, v.y, true);
            view.setFloat32(at + 8, v.z, true);
            at += 12;
        }
        at += 2;
    });
    return out;
}


/**
 * @param {Object} model
 * @returns {Uint8Array}
 */
function writeAsciiSTL(model) {
    const lines = ["solid CyberChefCloud"];
    const xyz = v => `${format(v.x)} ${format(v.y)} ${format(v.z)}`;
    forEachTriangle(model, (normal, corners) => {
        lines.push(`facet normal ${xyz(normal)}\n outer loop\n${corners.map(v => `  vertex ${xyz(v)}\n`).join("")} endloop\nendfacet`);
    });
    lines.push("endsolid CyberChefCloud\n");
    return new TextEncoder().encode(lines.join("\n"));
}


/**
 * Returns a function that gives the sRGB bytes of a vertex's colour.
 *
 * @param {Object} part
 * @returns {function(number): number[]}
 */
function vertexColour({ colour, colours }) {
    if (colours) return v => [toSRGBByte(colours[v * 3]), toSRGBByte(colours[v * 3 + 1]), toSRGBByte(colours[v * 3 + 2])];
    const bytes = (colour || [1, 1, 1]).map(toSRGBByte);
    return () => bytes;
}


/**
 * @param {Object} part
 * @returns {boolean} Whether the part has any colour
 */
function hasColour({ colour, colours }) {
    return !!(colour || colours);
}


/**
 * @param {Object} model
 * @returns {Uint8Array}
 */
function writeOBJ(model) {
    const lines = ["# OBJ written by CyberChefCloud", "# Units: millimetres, Z up"];
    let first = 1;
    model.parts.forEach((part, n) => {
        const { positions, indices, name } = part;
        const colourOf = vertexColour(part);
        lines.push(`o ${(name || `Part ${n + 1}`).replace(/\s+/g, "_")}`);
        for (let i = 0; i < positions.length; i += 3) {
            // Colour after the position is a common extension; readers that don't know it skip it
            const colour = hasColour(part) ? " " + colourOf(i / 3).map(v => Number((v / 255).toFixed(4))).join(" ") : "";
            lines.push(`v ${format(positions[i])} ${format(positions[i + 1])} ${format(positions[i + 2])}${colour}`);
        }
        for (let i = 0; i < indices.length; i += 3) {
            lines.push(`f ${indices[i] + first} ${indices[i + 1] + first} ${indices[i + 2] + first}`);
        }
        first += positions.length / 3;
    });
    return new TextEncoder().encode(lines.join("\n") + "\n");
}


/**
 * @param {Object} model
 * @returns {Uint8Array}
 */
function writePLY(model) {
    const vertices = model.parts.reduce((sum, p) => sum + p.positions.length / 3, 0);
    const triangles = countTriangles(model), coloured = model.parts.some(hasColour);
    const header = new TextEncoder().encode([
        "ply", "format binary_little_endian 1.0", "comment Written by CyberChefCloud", "comment Units: millimetres, Z up",
        `element vertex ${vertices}`, "property float x", "property float y", "property float z",
        ...(coloured ? ["property uchar red", "property uchar green", "property uchar blue"] : []),
        `element face ${triangles}`, "property list uchar int vertex_indices", "end_header", ""
    ].join("\n"));
    const out = new Uint8Array(header.length + vertices * (coloured ? 15 : 12) + triangles * 13);
    const view = new DataView(out.buffer);
    out.set(header);
    let at = header.length;
    for (const part of model.parts) {
        const colourOf = vertexColour(part);
        for (let i = 0; i < part.positions.length; i++) {
            view.setFloat32(at, part.positions[i], true);
            at += 4;
            if (coloured && i % 3 === 2) {
                out.set(colourOf((i - 2) / 3), at);
                at += 3;
            }
        }
    }
    let first = 0;
    for (const { positions, indices } of model.parts) {
        for (let i = 0; i < indices.length; i++) {
            if (i % 3 === 0) out[at++] = 3;
            view.setInt32(at, indices[i] + first, true);
            at += 4;
        }
        first += positions.length / 3;
    }
    return out;
}


/**
 * @param {Object} model
 * @returns {Uint8Array}
 */
function writeGLB(model) {
    const toGLTF = FROM_GLTF.clone().invert();
    const chunks = [];
    let length = 0;
    const json = {
        asset: { version: "2.0", generator: "CyberChefCloud" },
        scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: []
    };
    const add = (data, accessor, target) => {
        json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.byteLength, target });
        json.accessors.push({ bufferView: json.bufferViews.length - 1, ...accessor });
        chunks.push([length, data]);
        length += data.byteLength;
        return json.accessors.length - 1;
    };
    model.parts.forEach((part, n) => {
        const { positions, indices } = transformPart(part, toGLTF);
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        positions.forEach((v, i) => {
            min[i % 3] = Math.min(min[i % 3], v);
            max[i % 3] = Math.max(max[i % 3], v);
        });
        const float3 = data => ({ componentType: 5126, type: "VEC3", count: data.length / 3 });
        const primitive = { attributes: { POSITION: add(positions, { ...float3(positions), min, max }, 34962) } };
        if (part.colours) primitive.attributes.COLOR_0 = add(part.colours, float3(part.colours), 34962);
        primitive.indices = add(indices, { componentType: 5125, type: "SCALAR", count: indices.length }, 34963);
        if (hasColour(part)) {
            json.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...(part.colour || [1, 1, 1]), 1], metallicFactor: 0, roughnessFactor: 0.7 } });
            primitive.material = json.materials.length - 1;
        }
        const name = part.name || `Part ${n + 1}`;
        json.meshes.push({ name, primitives: [primitive] });
        json.nodes.push({ name, mesh: n });
        json.scenes[0].nodes.push(n);
    });
    if (!json.materials.length) delete json.materials; // glTF does not allow empty lists
    json.buffers.push({ byteLength: length });
    const bin = new Uint8Array(length);
    for (const [at, data] of chunks) bin.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at);
    return packGLB(json, bin);
}


/**
 * @param {Object} model
 * @returns {number}
 */
export function countTriangles(model) {
    return model.parts.reduce((sum, p) => sum + p.indices.length / 3, 0);
}


/**
 * Encodes bytes as Base64 in blocks, as models can be many megabytes.
 *
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function base64(bytes) {
    const blocks = [];
    for (let i = 0; i < bytes.length; i += 24576) { // A multiple of 3, so that blocks join up
        blocks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
    }
    return blocks.join("");
}


/**
 * Returns the HTML that shows a model file in the output pane. The viewer itself runs on
 * the page (src/web/Model3DViewer.mjs) and is only downloaded the first time it is needed.
 * It is always given GLB; for a glTF input that is the original file, with its textures.
 *
 * @param {ArrayBuffer} data - The model file
 * @returns {Promise<string>}
 */
export async function presentModel(data) {
    if (!data.byteLength) return "";
    let glb;
    try {
        const bytes = new Uint8Array(data), model = await readModel(data);
        glb = model.format === GLB ? embedGLTF(bytes, true) : writeGLB(model);
    } catch (err) {
        // Errors thrown while presenting are not shown to the user
        return `<p>${Utils.escapeHtml(err.message)}</p>`;
    }
    return `<div id="model3d-viewer" data-model="${base64(glb)}">Loading the 3D viewer…</div>
<script type="application/javascript">
(function () {
    var container = document.getElementById("model3d-viewer");
    function show() { window.Model3DViewer.show(container); }
    if (window.Model3DViewer) return show();
    var script = document.createElement("script");
    script.src = "modules/Model3DViewer.js?v=" + encodeURIComponent(window.compileTime);
    script.onload = show;
    script.onerror = function () {
        container.textContent = "Could not load the 3D viewer. The model itself is not affected: use the save button to download it.";
    };
    document.body.appendChild(script);
})();
</script>`;
}

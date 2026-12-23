/**
 * Reads and writes 3MF, the zipped XML format used by 3D printing slicers.
 *
 * three.js has a 3MF loader, but it needs the browser's DOM, which does not exist in the
 * ChefWorker, and there is no exporter. The core of the format is small, so both directions
 * are written out here, with three.js's copy of fflate for the zip.
 *
 * Reads the core specification, the production extension (parts in separate files, as saved
 * by Bambu Studio and OrcaSlicer), and colours from base materials and colour groups.
 * https://github.com/3MFConsortium/spec_core
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import { Matrix4 } from "three";
import { unzipSync, zipSync } from "three/addons/libs/fflate.module.js";
import { toHexColour, toLinear, transformPart, weld } from "./Model3DGeometry.mjs";
import OperationError from "../errors/OperationError.mjs";
import Utils from "../Utils.mjs";

const MILLIMETRES = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
const MODEL_PATH = "3D/3dmodel.model";
/** Real files nest two or three deep; this stops files whose objects contain themselves. */
const MAX_DEPTH = 32;

const attributePatterns = {};

/**
 * Lists the tags in an XML document. A 3MF mesh can hold millions of elements, for which
 * building a DOM tree would run out of memory.
 *
 * @param {string} xml
 * @yields {{name: string, attributes: string, open: boolean, close: boolean}}
 */
function* tags(xml) {
    const re = /<!--[\s\S]*?-->|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
    let m;
    while ((m = re.exec(xml))) {
        if (m[2]) yield { name: m[2], attributes: m[3], open: !m[1], close: !!(m[1] || m[4]) };
    }
}


/**
 * Reads one attribute.
 *
 * @param {string} attributes
 * @param {string} name - Without the namespace prefix
 * @returns {string|undefined}
 */
function attr(attributes, name) {
    // Kept, because a mesh can need millions of lookups
    attributePatterns[name] ??= new RegExp(`(?:^|[\\s:])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
    const m = attributePatterns[name].exec(attributes);
    return m ? decodeEntities(m[1] ?? m[2]) : undefined;
}


/**
 * Decodes the XML entities that can occur in a name or path.
 *
 * @param {string} text
 * @returns {string}
 */
function decodeEntities(text) {
    return text.includes("&") ? Utils.unescapeHtml(text) : text;
}


/**
 * Reads a 3MF transform: 12 numbers, a 4x3 matrix for row vectors.
 *
 * @param {string|undefined} text
 * @returns {Matrix4}
 */
function readTransform(text) {
    const m = (text || "").trim().split(/\s+/).map(Number);
    if (m.length !== 12 || m.some(v => !Number.isFinite(v))) return new Matrix4();
    return new Matrix4().set(
        m[0], m[3], m[6], m[9],
        m[1], m[4], m[7], m[10],
        m[2], m[5], m[8], m[11],
        0, 0, 0, 1);
}


/**
 * Reads #RRGGBB or #RRGGBBAA as linear RGB.
 *
 * @param {string|undefined} text
 * @returns {number[]|null}
 */
function readColour(text) {
    const m = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(text || "");
    return m ? m.slice(1, 4).map(v => toLinear(parseInt(v, 16) / 255)) : null;
}


/**
 * Reads the objects, colours and build list of one .model file.
 *
 * @param {string} xml
 * @returns {{scale: number, unit: string, objects: Map, colours: Map, items: Object[]}}
 */
function parseModelFile(xml) {
    const file = { scale: 1, unit: "millimeter", objects: new Map(), colours: new Map(), items: [] };
    let object = null, group = null;
    for (const { name, attributes, open, close } of tags(xml)) {
        if (open) {
            const get = key => attr(attributes, key);
            switch (name) {
                case "model":
                    file.unit = get("unit") || "millimeter";
                    file.scale = MILLIMETRES[file.unit] || 1;
                    break;
                case "basematerials":
                case "colorgroup":
                    group = [];
                    file.colours.set(get("id"), group);
                    break;
                case "base":
                    group?.push(readColour(get("displaycolor")));
                    break;
                case "color":
                    group?.push(readColour(get("color")));
                    break;
                case "object":
                    object = {
                        name: get("name") || "", pid: get("pid"), pindex: get("pindex"),
                        vertices: [], triangles: [], properties: [], components: []
                    };
                    file.objects.set(get("id"), object);
                    break;
                case "vertex":
                    object?.vertices.push(Number(get("x")), Number(get("y")), Number(get("z")));
                    break;
                case "triangle": {
                    if (!object) break;
                    object.triangles.push(Number(get("v1")), Number(get("v2")), Number(get("v3")));
                    const p1 = get("p1");
                    object.properties.push(p1 === undefined ? null : [get("pid") ?? object.pid, p1, get("p2") ?? p1, get("p3") ?? p1]);
                    break;
                }
                case "component":
                    object?.components.push({ id: get("objectid"), path: get("path"), transform: readTransform(get("transform")) });
                    break;
                case "item":
                    file.items.push({ id: get("objectid"), path: get("path"), transform: readTransform(get("transform")) });
                    break;
            }
        }
        if (close) {
            if (name === "object") object = null;
            if (name === "basematerials" || name === "colorgroup") group = null;
        }
    }
    return file;
}


/**
 * Builds a part from an object's own mesh.
 *
 * @param {Object} object
 * @param {Map<string, Array>} colours
 * @returns {Object}
 */
function buildPart(object, colours) {
    const positions = Float32Array.from(object.vertices);
    const indices = Uint32Array.from(object.triangles);
    const vertices = positions.length / 3;
    if (indices.some(i => i >= vertices)) {
        throw new OperationError("This 3MF file has a triangle that uses a vertex that does not exist.");
    }
    const lookup = (pid, index) => colours.get(pid)?.[Number(index)] ?? null;
    const colour = object.pid === undefined ? null : lookup(object.pid, object.pindex ?? 0);

    if (!object.properties.some(p => p && lookup(p[0], p[1]))) {
        return { name: object.name, positions, indices, colour, colours: null };
    }
    // Colours per triangle: give each triangle its own corners, then join the equal ones
    const corners = new Float32Array(indices.length * 3), cornerColours = new Float32Array(indices.length * 3);
    for (let i = 0; i < indices.length; i++) {
        const property = object.properties[Math.floor(i / 3)];
        corners.set(positions.subarray(indices[i] * 3, indices[i] * 3 + 3), i * 3);
        cornerColours.set((property && lookup(property[0], property[1 + i % 3])) || colour || [1, 1, 1], i * 3);
    }
    return { name: object.name, colour: null, ...weld(corners, cornerColours) };
}


/**
 * Reads a 3MF file.
 *
 * @param {Uint8Array} bytes
 * @returns {{unitNote: string, parts: Object[]}}
 */
export function read3MF(bytes) {
    const wanted = name => /\.model$|\.rels$/i.test(name);
    const zip = {};
    for (const [name, data] of Object.entries(unzipSync(bytes, { filter: f => wanted(f.name) }))) {
        zip[name.replace(/^\/+/, "").toLowerCase()] = data;
    }

    const decoder = new TextDecoder();
    // The package's relationships name the main model file
    let root = MODEL_PATH;
    for (const { name, attributes } of tags(decoder.decode(zip["_rels/.rels"] || new Uint8Array()))) {
        if (name === "Relationship" && /\/3dmodel$/.test(attr(attributes, "Type") || "")) root = attr(attributes, "Target");
    }

    const files = new Map();
    const load = path => {
        const key = path.replace(/^\/+/, "").toLowerCase();
        if (!files.has(key)) {
            if (!zip[key]) throw new OperationError(`This is a zip file without the 3D model '${path}', so it is not a complete 3MF file.`);
            files.set(key, parseModelFile(decoder.decode(zip[key])));
        }
        return files.get(key);
    };

    const main = load(root), parts = [];
    const place = (file, { id, path, transform }, outer, depth, parentName) => {
        if (depth > MAX_DEPTH) throw new OperationError("This 3MF file has an object that contains itself.");
        if (path) file = load(path);
        const object = file.objects.get(id);
        if (!object) return;
        const matrix = outer.clone().multiply(transform);
        if (object.triangles.length) {
            const part = transformPart(buildPart(object, file.colours), matrix);
            parts.push({ ...part, name: object.name || parentName });
        }
        for (const component of object.components) place(file, component, matrix, depth + 1, object.name || parentName);
    };
    const toMillimetres = new Matrix4().makeScale(main.scale, main.scale, main.scale);
    for (const item of main.items) place(main, item, toMillimetres, 0, "");
    return { unitNote: `${main.unit} (from the file)`, parts };
}


/**
 * Writes a 3MF file.
 *
 * @param {Object} model
 * @returns {Uint8Array}
 */
export function write3MF(model) {
    const resources = [], build = [];
    let nextId = 1;
    model.parts.forEach((part, n) => {
        const { positions, indices, colour, colours } = part;
        let properties = "", corner = null;
        if (colours) {
            const palette = new Map();
            corner = Array.from({ length: colours.length / 3 }, (_, v) => {
                const hex = toHexColour(colours.subarray(v * 3, v * 3 + 3));
                if (!palette.has(hex)) palette.set(hex, palette.size);
                return palette.get(hex);
            });
            const list = [...palette.keys()].map(hex => `<m:color color="${hex}"/>`).join("");
            resources.push(`<m:colorgroup id="${nextId}">${list}</m:colorgroup>`);
            properties = ` pid="${nextId++}" pindex="0"`;
        } else if (colour) {
            const hex = toHexColour(colour);
            resources.push(`<basematerials id="${nextId}"><base name="${hex}" displaycolor="${hex}"/></basematerials>`);
            properties = ` pid="${nextId++}" pindex="0"`;
        }

        const xml = [`<object id="${nextId}" type="model" name="${Utils.escapeHtml(part.name || `Part ${n + 1}`)}"${properties}><mesh><vertices>`];
        for (let i = 0; i < positions.length; i += 3) {
            xml.push(`<vertex x="${format(positions[i])}" y="${format(positions[i + 1])}" z="${format(positions[i + 2])}"/>`);
        }
        xml.push("</vertices><triangles>");
        for (let i = 0; i < indices.length; i += 3) {
            const [a, b, c] = indices.subarray(i, i + 3);
            // The specification does not allow a triangle to use a vertex twice
            if (a === b || b === c || a === c) continue;
            xml.push(`<triangle v1="${a}" v2="${b}" v3="${c}"${corner ? ` p1="${corner[a]}" p2="${corner[b]}" p3="${corner[c]}"` : ""}/>`);
        }
        xml.push("</triangles></mesh></object>");
        resources.push(xml.join("\n"));
        build.push(`<item objectid="${nextId++}"/>`);
    });

    const header = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    const encoder = new TextEncoder();
    return zipSync({
        [MODEL_PATH]: encoder.encode(`${header}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">` +
            `<metadata name="Application">CyberChefCloud</metadata>\n<resources>${resources.join("\n")}</resources>\n<build>${build.join("")}</build></model>`),
        "[Content_Types].xml": encoder.encode(`${header}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
            `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
            `<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
        "_rels/.rels": encoder.encode(`${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
            `<Relationship Target="/${MODEL_PATH}" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`)
    });
}


/**
 * Writes a coordinate as short as a 32-bit float allows.
 *
 * @param {number} v
 * @returns {string}
 */
export function format(v) {
    return String(Number(v.toPrecision(7)));
}

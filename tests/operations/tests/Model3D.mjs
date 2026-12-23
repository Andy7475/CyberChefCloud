/**
 * 3D model operation tests.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */
import { zipSync, strToU8 } from "three/addons/libs/fflate.module.js";
import TestRegister from "../../lib/TestRegister.mjs";

/** Corners and outward triangles of a box with one corner at the origin. */
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const FACES = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4],
    [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]
];

/**
 * @param {number[]} size
 * @param {number[][]} [faces]
 * @returns {string} ASCII STL
 */
function boxSTL(size, faces = FACES) {
    return "solid box\n" + faces.map(f => "facet normal 0 0 0\nouter loop\n" +
        f.map(i => `vertex ${CORNERS[i].map((v, k) => v * size[k]).join(" ")}\n`).join("") + "endloop\nendfacet\n").join("") + "endsolid box\n";
}

/**
 * @param {number[]} size
 * @returns {string} OBJ with quads
 */
function boxOBJ(size) {
    return "# box\no lid\n" + CORNERS.map(c => `v ${c.map((v, k) => v * size[k]).join(" ")}\n`).join("") +
        "f 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n";
}

const toBase64 = bytes => Buffer.from(bytes).toString("base64");

const meshXML = (attributes = () => "") => "<mesh><vertices>" +
    CORNERS.map(c => `<vertex x="${c[0]}" y="${c[1]}" z="${c[2]}" />`).join("") + "</vertices><triangles>" +
    FACES.map((f, i) => `<triangle v1="${f[0]}" v2="${f[1]}" v3="${f[2]}"${attributes(i)} />`).join("") + "</triangles></mesh>";

/**
 * A 3MF as Bambu Studio lays it out: the meshes are in a second file. In inches, with one
 * plain box, and one that is mirrored, moved and coloured per triangle.
 */
const SPLIT_3MF = toBase64(zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "_rels/.rels": strToU8(`<Relationships><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    "3D/3dmodel.model": strToU8(`<?xml version="1.0"?><!-- <object id="9"> --><model unit="inch" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources>
        <object id="3" type="model" name="Nuts &amp; bolts"><components>
            <component p:path="/3D/Objects/parts.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
            <component p:path="/3D/Objects/parts.model" objectid="2" transform="-2 0 0 0 1 0 0 0 1 5 0 0"/>
        </components></object></resources><build><item objectid="3" transform="1 0 0 0 1 0 0 0 1 0 0 10"/></build></model>`),
    "3D/Objects/parts.model": strToU8(`<model unit="inch"><resources>
        <m:colorgroup id="7"><m:color color="#FF0000FF"/><m:color color="#0000FF"/></m:colorgroup>
        <basematerials id="8"><base name="green" displaycolor="#00FF00"/></basematerials>
        <object id="1" pid="8" pindex="0">${meshXML()}</object>
        <object id="2">${meshXML(i => ` pid="7" p1="${i % 2}"`)}</object></resources></model>`)
}));

/** A 3MF object that is a component of itself. */
const LOOPING_3MF = toBase64(zipSync({
    "3D/3dmodel.model": strToU8(`<model><resources><object id="1"><components><component objectid="1"/></components></object></resources><build><item objectid="1"/></build></model>`)
}));

/** A glTF (JSON) with embedded data: one triangle 2 m wide and 1 m high, facing the viewer, in red. */
const GLTF_JSON = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "flag", translation: [0, 1, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ uri: "https://example.com/tracker.png" }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [2, 1, 0] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36, uri: "data:application/octet-stream;base64," + toBase64(new Uint8Array(new Float32Array([0, 0, 0, 2, 0, 0, 0, 1, 0]).buffer)) }]
});

const BOX = boxSTL([40, 30, 20]);
const analyse = { op: "Analyse 3D Model", args: [] };
const jpath = query => ({ op: "JPath expression", args: [query, " "] });
const convert = format => ({ op: "Convert 3D Model", args: [format] });
const transform = (...args) => ({ op: "Transform 3D Model", args: Object.assign(["Percentage", 100, "All (keep proportions)", 0, 0, 0, "None", "Keep in place"], args) });
const fromBase64 = { op: "From Base64", args: ["A-Za-z0-9+/=", true] };
const detect = { op: "Detect File Type", args: [true, true, true, true, true, true, true, true] };

const SIZE = jpath("$.sizeMm.*"), PLACE = jpath("$.minMm.*");

TestRegister.addTests([
    {
        name: "Analyse 3D Model: ASCII STL box",
        input: BOX,
        expectedOutput: JSON.stringify({
            format: "STL (ASCII)",
            fileUnits: "millimetres (assumed: this format does not record units)",
            sizeMm: { x: 40, y: 30, z: 20 },
            minMm: { x: 0, y: 0, z: 0 },
            maxMm: { x: 40, y: 30, z: 20 },
            volumeCm3: 24,
            surfaceAreaCm2: 52,
            triangles: 12,
            separateBodies: 1,
            watertight: true,
            problems: [],
            parts: [{ name: "Part 1", triangles: 12, sizeMm: { x: 40, y: 30, z: 20 }, volumeCm3: 24 }]
        }, null, 4),
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: a missing triangle is a hole",
        input: boxSTL([1, 1, 1], FACES.slice(1)),
        expectedMatch: /"watertight": false,\s+"problems": \[\s+"Not watertight: 3 edges have/,
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: a triangle facing the wrong way",
        input: boxSTL([1, 1, 1], [[0, 1, 2], ...FACES.slice(1)]),
        expectedMatch: /"watertight": true,\s+"problems": \[\s+"3 edges are between triangles that face opposite ways/,
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: inside out",
        input: boxSTL([1, 1, 1], FACES.map(f => [...f].reverse())),
        expectedMatch: /"problems": \[\s+"1 of 1 parts are inside out/,
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: 3MF with parts in another file, units, transforms and colours",
        input: SPLIT_3MF,
        // 1 inch box, and a 2 inch wide box from x = 3 to 5 inches, both 10 inches up
        expectedMatch: /"fileUnits": "inch \(from the file\)",\s+"sizeMm": \{\s+"x": 127,\s+"y": 25.4,\s+"z": 25.4\s+\},\s+"minMm": \{\s+"x": 0,\s+"y": 0,\s+"z": 254\s+\}[\s\S]*"volumeCm3": 49.161,[\s\S]*"separateBodies": 2,\s+"watertight": true,\s+"problems": \[\],[\s\S]*"name": "Nuts & bolts"[\s\S]*"colour": "#00FF00"/,
        recipeConfig: [fromBase64, analyse]
    },
    {
        name: "Convert 3D Model: 3MF colours per triangle survive a 3MF round trip",
        input: SPLIT_3MF,
        // The first box is green; the second has red and blue corners
        expectedMatch: /^v [\d. ]+ 0 1 0$[\s\S]*^v [\d. ]+ 1 0 0$[\s\S]*^v [\d. ]+ 0 0 1$/m,
        recipeConfig: [fromBase64, convert("3MF"), convert("OBJ"), { op: "Remove null bytes", args: [] }]
    },
    {
        name: "Analyse 3D Model: 3MF object that contains itself",
        input: LOOPING_3MF,
        expectedOutput: "This 3MF file has an object that contains itself.",
        recipeConfig: [fromBase64, analyse]
    },
    {
        name: "Analyse 3D Model: glTF is turned Z up and into millimetres",
        input: GLTF_JSON,
        expectedMatch: /"sizeMm": \{\s+"x": 2000,\s+"y": 0,\s+"z": 1000\s+\},\s+"minMm": \{\s+"x": 0,\s+"y": 0,\s+"z": 1000[\s\S]*"name": "flag"[\s\S]*"colour": "#FF0000"/,
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: glTF with a separate data file",
        input: GLTF_JSON.replace(/data:[^"]*/, "scene.bin"),
        expectedOutput: "This glTF file keeps its data in a separate file ('scene.bin'). Export it as a single .glb file instead.",
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: STEP is explained",
        input: "ISO-10303-21;\nHEADER;\n",
        expectedMatch: /^This is a STEP file\./,
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: not a model",
        input: "hello",
        expectedMatch: /^The input is not a 3D model in a supported format/,
        recipeConfig: [analyse]
    },
    {
        name: "Analyse 3D Model: PLY point cloud",
        input: "ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n1 0 0\n0 1 0\n",
        expectedMatch: /^This PLY file has no triangles/,
        recipeConfig: [analyse]
    },
    {
        name: "Convert 3D Model: OBJ to ASCII STL",
        input: "o t\nv 0 0 0\nv 1.5 0 0\nv 0 1 0\nf 1 2 3\n",
        expectedOutput: "solid CyberChefCloud\nfacet normal 0 0 1\n outer loop\n  vertex 0 0 0\n  vertex 1.5 0 0\n  vertex 0 1 0\n endloop\nendfacet\nendsolid CyberChefCloud\n",
        recipeConfig: [convert("STL (ASCII)"), { op: "Remove null bytes", args: [] }]
    },
    {
        name: "Convert 3D Model: STL to OBJ joins shared corners",
        input: "solid s\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 1 1 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 1 0\nvertex 0 1 -0\nendloop\nendfacet\nendsolid s\n",
        expectedOutput: "# OBJ written by CyberChefCloud\n# Units: millimetres, Z up\no Part_1\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3\nf 1 3 4\n",
        recipeConfig: [convert("OBJ"), { op: "Remove null bytes", args: [] }]
    },
    ...["STL (binary)", "STL (ASCII)", "OBJ", "PLY", "3MF", "GLB (binary glTF)"].flatMap(format => [
        {
            name: `Convert 3D Model: ${format} keeps size, place and volume`,
            input: boxOBJ([40, 30, 20]),
            expectedMatch: new RegExp(`"format": "${format.replace(/[()]/g, "\\$&")}"[\\s\\S]*"x": 40,\\s+"y": 30,\\s+"z": 20\\s+\\},\\s+"minMm": \\{\\s+"x": 0,\\s+"y": 0,\\s+"z": 0[\\s\\S]*"volumeCm3": 24,[\\s\\S]*"watertight": true,\\s+"problems": \\[\\]`),
            recipeConfig: [convert(format), analyse]
        },
        {
            name: `Detect File Type: ${format}`,
            input: boxOBJ([40, 30, 20]),
            expectedMatch: { "STL (binary)": /^File type: {3}STL 3D model \(binary\)\nExtension: {3}stl\n/, "STL (ASCII)": /Extension: {3}stl\n/, "OBJ": /Extension: {3}obj\n/,
                "PLY": /Extension: {3}ply\n/, "3MF": /Extension: {3}3mf\n/, "GLB (binary glTF)": /Extension: {3}glb\n/ }[format],
            recipeConfig: [convert(format), detect]
        }
    ]),
    {
        name: "Detect File Type: a 3MF from a slicer is not an Office document",
        input: SPLIT_3MF,
        expectedOutput: "File type:   3D Manufacturing Format model\nExtension:   3mf\nMIME type:   model/3mf\n\nFile type:   PKZIP archive\nExtension:   zip\nMIME type:   application/zip\n",
        recipeConfig: [fromBase64, detect]
    },
    {
        name: "Detect File Type: a recipe saved before 3D models were added",
        input: BOX,
        expectedMatch: /^Unknown file type/,
        recipeConfig: [{ op: "Detect File Type", args: [true, true, true, true, true, true, true] }]
    },
    {
        name: "Detect File Type: text that is only a little like a model",
        input: "solid advice\nv 1 is out\nf 2\nply\n",
        expectedMatch: /^Unknown file type/,
        recipeConfig: [detect]
    },
    {
        name: "Transform 3D Model: percentage, in place",
        input: BOX,
        expectedOutput: "20 15 10",
        recipeConfig: [transform("Percentage", 50), analyse, SIZE]
    },
    {
        name: "Transform 3D Model: percentage keeps the centre",
        input: BOX,
        expectedOutput: "10 7.5 5",
        recipeConfig: [transform("Percentage", 50), analyse, PLACE]
    },
    {
        name: "Transform 3D Model: rotate, then height, on the bed",
        input: BOX,
        // Turned on its side the box is 40 x 20 x 30, so a height of 60 doubles it
        expectedOutput: "80 40 60",
        recipeConfig: [transform("Height (Z) in mm", 60, "All (keep proportions)", 90, 0, 0, "None", "Centre on the print bed"), analyse, SIZE]
    },
    {
        name: "Transform 3D Model: centred on the bed",
        input: BOX,
        expectedOutput: "-20 -15 0",
        recipeConfig: [transform("Percentage", 100, "All (keep proportions)", 0, 0, 0, "None", "Centre on the print bed"), analyse, PLACE]
    },
    {
        name: "Transform 3D Model: one axis only",
        input: BOX,
        expectedOutput: "40 30 5",
        recipeConfig: [transform("Height (Z) in mm", 5, "Z only"), analyse, SIZE]
    },
    {
        name: "Transform 3D Model: mirroring keeps the model the right way out",
        input: BOX,
        expectedMatch: /"problems": \[\]/,
        recipeConfig: [transform("Percentage", 100, "All (keep proportions)", 0, 0, 0, "X"), analyse]
    },
    {
        name: "Transform 3D Model: positive X rotation turns Y up into Z up",
        input: "v 0 0 0\nv 1 0 0\nv 0 5 0\nf 1 2 3\n",
        expectedMatch: /v 0 2.5 -2.5\nv 1 2.5 -2.5\nv 0 2.5 2.5\n/,
        recipeConfig: [transform("Percentage", 100, "All (keep proportions)", 90), { op: "Remove null bytes", args: [] }]
    },
    {
        name: "Transform 3D Model: scale must be positive",
        input: BOX,
        expectedOutput: "The scale value must be more than 0.",
        recipeConfig: [transform("Percentage", 0)]
    },
    {
        name: "View 3D Model: passes the data on unchanged",
        input: BOX,
        expectedOutput: BOX,
        recipeConfig: [{ op: "View 3D Model", args: [] }, { op: "Remove null bytes", args: [] }]
    },
    {
        name: "View 3D Model: presents a viewer",
        input: BOX,
        expectedMatch: /^<div id="model3d-viewer" data-model="Z2xURg[\w+/=]+">/,
        recipeConfig: [{ op: "View 3D Model", args: [] }]
    },
    {
        name: "View 3D Model: nothing",
        input: "",
        expectedOutput: "",
        recipeConfig: [{ op: "View 3D Model", args: [] }]
    },
    {
        name: "Render Image: SVG",
        input: "<?xml version=\"1.0\"?>\n<!-- é --><svg xmlns=\"http://www.w3.org/2000/svg\"><text>é</text></svg>",
        expectedOutput: `<img style="max-width: 100%" src="data:image/svg+xml;base64,${Buffer.from("<?xml version=\"1.0\"?>\n<!-- é --><svg xmlns=\"http://www.w3.org/2000/svg\"><text>é</text></svg>").toString("base64")}">`,
        recipeConfig: [{ op: "Render Image", args: ["Raw"] }]
    },
    {
        name: "Render Image: SVG without a namespace",
        input: "<svg width=\"5\"><path xmlns=\"\"/></svg>",
        expectedOutput: `<img style="max-width: 100%" src="data:image/svg+xml;base64,${Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"5\"><path xmlns=\"\"/></svg>").toString("base64")}">`,
        recipeConfig: [{ op: "Render Image", args: ["Raw"] }]
    },
    {
        name: "Render Image: HTML is not SVG",
        input: "<p><svg></svg></p>",
        expectedOutput: "Invalid file type",
        recipeConfig: [{ op: "Render Image", args: ["Raw"] }]
    }
]);

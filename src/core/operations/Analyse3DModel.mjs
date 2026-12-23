/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import { bounds, measurePart, toHexColour } from "../lib/Model3DGeometry.mjs";
import { countTriangles, readModel, READS } from "../lib/Model3D.mjs";

/**
 * Analyse 3D Model operation
 */
class Analyse3DModel extends Operation {

    /**
     * Analyse3DModel constructor
     */
    constructor() {
        super();

        this.name = "Analyse 3D Model";
        this.module = "Model3D";
        this.description = `Reports the size, volume, surface area, triangle count and parts of a 3D model as JSON, and checks it for problems that affect 3D printing: holes, edges shared by more than two triangles, and triangles that face the wrong way.<br><br>${READS}<br><br>Sizes are in millimetres. The volume is only exact if the model is watertight, and counts parts that overlap more than once.`;
        this.infoURL = "https://wikipedia.org/wiki/Polygon_mesh";
        this.inputType = "ArrayBuffer";
        this.outputType = "JSON";
        this.args = [];
    }

    /**
     * @param {ArrayBuffer} input
     * @param {Object[]} args
     * @returns {Promise<Object>}
     */
    async run(input, args) {
        const model = await readModel(input);
        const round = (v, digits = 3) => Number(v.toFixed(digits));
        const xyz = v => ({ x: round(v[0]), y: round(v[1]), z: round(v[2]) });

        const box = bounds(model.parts);
        const total = { area: 0, volume: 0, bodies: 0, openEdges: 0, sharedEdges: 0, flippedEdges: 0 };
        let insideOut = 0;
        const parts = model.parts.map((part, i) => {
            const m = measurePart(part);
            if (m.volume < 0 && !m.openEdges && !m.flippedEdges) insideOut++;
            m.volume = Math.abs(m.volume);
            for (const key in total) total[key] += m[key];
            return {
                name: part.name || `Part ${i + 1}`,
                triangles: part.indices.length / 3,
                sizeMm: xyz(bounds([part]).size),
                volumeCm3: round(m.volume / 1000),
                ...(part.colour ? { colour: toHexColour(part.colour) } : {})
            };
        });

        const problems = [];
        if (total.openEdges) problems.push(`Not watertight: ${total.openEdges} edges have a triangle on one side only (holes or gaps).`);
        if (total.sharedEdges) problems.push(`${total.sharedEdges} edges are shared by more than two triangles.`);
        if (total.flippedEdges) problems.push(`${total.flippedEdges} edges are between triangles that face opposite ways.`);
        if (insideOut) problems.push(`${insideOut} of ${parts.length} parts are inside out.`);

        return {
            format: model.format,
            fileUnits: model.unitNote,
            sizeMm: xyz(box.size),
            minMm: xyz(box.min),
            maxMm: xyz(box.max),
            volumeCm3: round(total.volume / 1000),
            surfaceAreaCm2: round(total.area / 100),
            triangles: countTriangles(model),
            separateBodies: total.bodies,
            watertight: !total.openEdges && !total.sharedEdges,
            problems,
            parts
        };
    }

}

export default Analyse3DModel;

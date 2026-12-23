/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import { identifyModel, presentModel, READS } from "../lib/Model3D.mjs";

/**
 * View 3D Model operation
 */
class View3DModel extends Operation {

    /**
     * View3DModel constructor
     */
    constructor() {
        super();

        this.name = "View 3D Model";
        this.module = "Model3D";
        this.description = `Shows a 3D model, such as a 3D printing file, in the output pane. Drag to turn it, scroll or pinch to zoom, and drag with the right mouse button or two fingers to move it.<br><br>${READS}<br><br>Click <b>Measure</b> and then two points on the model to get the distance between them. Clicks near a corner use the exact corner.<br><br>Sizes are in millimetres. STL, OBJ and PLY files do not record their units, so millimetres are assumed; use <b>Transform 3D Model</b> to change the scale. The data is passed on unchanged.`;
        this.infoURL = "https://wikipedia.org/wiki/STL_(file_format)";
        this.inputType = "ArrayBuffer";
        this.outputType = "ArrayBuffer";
        this.presentType = "html";
        this.args = [];
        this.checks = [
            {
                pattern: "^(?:glTF\\x02\\x00\\x00\\x00|ply\\r?\\nformat |\\s*solid\\b[^\\n]*\\s+facet\\s+normal\\s)",
                flags: "i",
                args: [],
                useful: true
            }
        ];
    }

    /**
     * @param {ArrayBuffer} input
     * @param {Object[]} args
     * @returns {ArrayBuffer}
     */
    run(input, args) {
        // Only the format is checked here, because Magic tries this operation on the start of a file
        if (input.byteLength) identifyModel(new Uint8Array(input));
        return input;
    }

    /**
     * Displays the model in the 3D viewer.
     *
     * @param {ArrayBuffer} data
     * @returns {Promise<html>}
     */
    present(data) {
        return presentModel(data);
    }

}

export default View3DModel;

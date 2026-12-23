/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import { OUTPUT_FORMATS, presentModel, readModel, READS, writeModel } from "../lib/Model3D.mjs";

/**
 * Convert 3D Model operation
 */
class Convert3DModel extends Operation {

    /**
     * Convert3DModel constructor
     */
    constructor() {
        super();

        this.name = "Convert 3D Model";
        this.module = "Model3D";
        this.description = `Converts a 3D model to another file format, and shows the result. Use the save button of the output pane to download it.<br><br>${READS}<br><br>Shapes, part names and plain colours are kept where the output format has them: STL has only the shape, and PLY joins all parts. Textures and animations are not kept.<br><br>glTF uses metres with Y up, while 3D printing formats use millimetres with Z up; the model is scaled and turned to match.`;
        this.infoURL = "https://wikipedia.org/wiki/3D_Manufacturing_Format";
        this.inputType = "ArrayBuffer";
        this.outputType = "ArrayBuffer";
        this.presentType = "html";
        this.args = [
            {
                name: "Output format",
                type: "option",
                value: OUTPUT_FORMATS
            }
        ];
    }

    /**
     * @param {ArrayBuffer} input
     * @param {Object[]} args
     * @returns {Promise<ArrayBuffer>}
     */
    async run(input, args) {
        if (!input.byteLength) return input;
        return writeModel(await readModel(input), args[0]);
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

export default Convert3DModel;

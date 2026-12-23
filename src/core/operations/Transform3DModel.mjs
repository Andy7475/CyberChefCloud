/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import { transformModel } from "../lib/Model3DGeometry.mjs";
import { presentModel, readModel, READS, writeModel } from "../lib/Model3D.mjs";

const SCALE_TO = {
    "Percentage": "percent",
    "Longest side in mm": "longest",
    "Width (X) in mm": "x",
    "Depth (Y) in mm": "y",
    "Height (Z) in mm": "z"
};
const SCALE_AXES = { "All (keep proportions)": "xyz", "X only": "x", "Y only": "y", "Z only": "z" };
const POSITIONS = { "Keep in place": "keep", "Centre on the print bed": "bed", "Centre on the origin": "centre" };

/**
 * Transform 3D Model operation
 */
class Transform3DModel extends Operation {

    /**
     * Transform3DModel constructor
     */
    constructor() {
        super();

        this.name = "Transform 3D Model";
        this.module = "Model3D";
        this.description = `Scales, rotates, mirrors and positions a 3D model, and shows the result. The output is in the same format as the input (.gltf becomes .glb).<br><br>${READS}<br><br>The model is rotated first, then mirrored, scaled and positioned, so 'Height (Z)' means the height after rotation. Rotation is around the centre of the model.<br><br>Useful percentages: <b>2540</b> for a model made in inches, <b>1000</b> for centimetres, <b>100000</b> for metres. Use an <b>X rotation of 90</b> to stand up a model made with Y up.<br><br>Textures and animations are not kept.`;
        this.infoURL = "https://wikipedia.org/wiki/Transformation_matrix";
        this.inputType = "ArrayBuffer";
        this.outputType = "ArrayBuffer";
        this.presentType = "html";
        this.args = [
            {
                name: "Scale to",
                type: "option",
                value: Object.keys(SCALE_TO)
            },
            {
                name: "Scale value",
                type: "number",
                value: 100,
                min: 0
            },
            {
                name: "Scale axes",
                type: "option",
                value: Object.keys(SCALE_AXES)
            },
            {
                name: "Rotate X (degrees)",
                type: "number",
                value: 0
            },
            {
                name: "Rotate Y (degrees)",
                type: "number",
                value: 0
            },
            {
                name: "Rotate Z (degrees)",
                type: "number",
                value: 0
            },
            {
                name: "Mirror",
                type: "option",
                value: ["None", "X", "Y", "Z"]
            },
            {
                name: "Position",
                type: "option",
                value: Object.keys(POSITIONS)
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
        const [scaleTo, scaleValue, scaleAxes, rotateX, rotateY, rotateZ, mirror, position] = args;
        if (!(scaleValue > 0)) throw new OperationError("The scale value must be more than 0.");
        const rotate = [rotateX, rotateY, rotateZ].map(v => Number(v) || 0);

        const model = await readModel(input);
        let result;
        try {
            result = transformModel(model, {
                rotate, mirror, scaleValue,
                scaleTo: SCALE_TO[scaleTo],
                scaleAxes: SCALE_AXES[scaleAxes],
                position: POSITIONS[position]
            });
        } catch (err) {
            throw new OperationError(err.message);
        }
        return writeModel(result, model.format);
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

export default Transform3DModel;

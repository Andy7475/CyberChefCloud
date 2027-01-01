/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import { isImage } from "../lib/FileType.mjs";
import { toBase64 } from "../lib/Base64.mjs";
import { MATTE_MODELS, removeBackground } from "../lib/localai/BackgroundRemoval.mjs";
import { DEVICES } from "../lib/localai/TransformersRuntime.mjs";

const OUTPUTS = ["Transparent image", "Mask"];

/**
 * Remove Image Background operation
 */
class RemoveImageBackground extends Operation {

    /**
     * RemoveImageBackground constructor
     */
    constructor() {
        super();

        this.name = "Remove Image Background";
        this.module = "LocalAI";
        this.description = [
            "Removes the background of an image with a model that runs in this browser. The image is not sent anywhere, and no <code>Authenticate Google Cloud</code> step is needed.",
            "<br><br>",
            "The first use of a model downloads it from Hugging Face and keeps it in this browser. Later uses need no download.",
            "<br><br>",
            "<b>Model:</b>",
            "<ul>",
            ...MATTE_MODELS.map(m => `<li><b>${m.label}</b>: ${m.description}</li>`),
            "</ul>",
            "<b>Output:</b>",
            "<ul>",
            "<li><b>Transparent image</b>: a PNG the same size as the input with the background made transparent.</li>",
            "<li><b>Mask</b>: a greyscale PNG in which white is kept and black is removed.</li>",
            "</ul>",
            "<b>Device:</b> the CPU takes roughly 5 to 15 seconds an image. The GPU can be faster, but ORMBG then needs a larger download (176 MB).",
            "<br><br>",
            "Results are best when the image has one clear subject. Check the result before you rely on it to hide something: the model can leave parts of the background in."
        ].join("\n");
        this.infoURL = "https://wikipedia.org/wiki/Image_matting";
        this.inputType = "ArrayBuffer";
        this.outputType = "ArrayBuffer";
        this.presentType = "html";
        this.manualBake = true;
        this.args = [
            {
                "name": "Model",
                "type": "option",
                "value": MATTE_MODELS.map(m => m.label)
            },
            {
                "name": "Output",
                "type": "option",
                "value": OUTPUTS
            },
            {
                "name": "Device",
                "type": "option",
                "value": DEVICES,
                // CPU: a small download, and quick enough for one image
                "defaultIndex": DEVICES.indexOf("CPU (WebAssembly)")
            }
        ];
    }

    /**
     * @param {ArrayBuffer} input
     * @param {Object[]} args
     * @returns {ArrayBuffer}
     */
    async run(input, args) {
        const [modelLabel, output, device] = args;

        const mimeType = input && input.byteLength ? isImage(input) : false;
        if (!mimeType) throw new OperationError("The input is not an image. Open a PNG, JPEG, WebP or other image file as the input.");

        const model = MATTE_MODELS.find(m => m.label === modelLabel);
        if (!model) throw new OperationError(`Unknown model '${modelLabel}'.`);

        return removeBackground(input, {
            mimeType,
            model,
            device,
            maskOnly: output === "Mask"
        });
    }

    /**
     * Displays the image using HTML for web apps
     *
     * @param {ArrayBuffer} data
     * @returns {html}
     */
    present(data) {
        if (!data.byteLength) return "";
        return `<img src="data:image/png;base64,${toBase64(new Uint8Array(data))}">`;
    }

}

export default RemoveImageBackground;

/**
 * Background removal with a matting model that runs in the browser.
 *
 * The model gives one opacity value per pixel (a matte); ImageMatte.mjs applies
 * it to the image. See docs/BackgroundRemoval.md, including the reasons for the
 * choice of models and their licences.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../../errors/OperationError.mjs";
import { loadModel, sendStatus } from "./TransformersRuntime.mjs";
import { applyMatte, matteToBytes, matteToRGBA } from "../ImageMatte.mjs";

/**
 * The models the operation offers. Each is pinned to one revision, so that a
 * change on Hugging Face cannot change what runs here. Only add models whose
 * licence allows any use: several well-known ones (RMBG-1.4, RMBG-2.0) are for
 * non-commercial use only.
 */
export const MATTE_MODELS = [
    {
        label: "ORMBG (general, 44 MB)",
        description: "trained mostly on people, but also works on many animals, vehicles and objects. Licence: Apache-2.0.",
        model: "onnx-community/ormbg-ONNX",
        revision: "034e2d884afbab897e10e78fc5bb566b29533fd6",
        // Not fp16 on the GPU: it is half the size, but fails on GPUs without "shader-f16"
        dtype: { webgpu: "fp32", wasm: "q8" },
        input: "pixel_values",
        output: "alphas"
    },
    {
        label: "MODNet (portraits, 26 MB)",
        description: "faster, for photos of people only. Licence: Apache-2.0.",
        model: "Xenova/modnet",
        revision: "fa2fa546052fba4c08921230a26cc69a333fca12",
        dtype: { webgpu: "fp32", wasm: "fp32" },
        input: "input",
        output: "output"
    }
];

/**
 * Decodes an image to RGBA pixels, turned the right way up if it has an EXIF orientation.
 *
 * @param {ArrayBuffer} bytes
 * @param {string} mimeType
 * @returns {Promise<ImageData>}
 */
async function decodeImage(bytes, mimeType) {
    let bitmap;
    try {
        bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }), { imageOrientation: "from-image" });
    } catch (e) {
        throw new OperationError(`This browser could not open the image (${mimeType}): ${e.message}`);
    }
    try {
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    } catch (e) {
        throw new OperationError(`The image (${bitmap.width} x ${bitmap.height}) could not be read, most likely because it is too large: ${e.message}`);
    } finally {
        bitmap.close();
    }
}

/**
 * Encodes RGBA pixels as a PNG.
 *
 * @param {Uint8ClampedArray} rgba
 * @param {number} width
 * @param {number} height
 * @returns {Promise<ArrayBuffer>}
 */
async function encodePng(rgba, width, height) {
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d").putImageData(new ImageData(rgba, width, height), 0, 0);
    return (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
}

/**
 * Runs the model and returns its matte at the size of the image.
 *
 * @param {ImageData} image
 * @param {Object} model - An entry of MATTE_MODELS.
 * @param {string} device - One of DEVICES.
 * @returns {Promise<Uint8ClampedArray>} One byte per pixel, 255 = subject.
 */
async function findMatte(image, model, device) {
    const { instance, transformers } = await loadModel({ ...model, device }, "background-removal", async (t, id, options) => {
        const net = await t.AutoModel.from_pretrained(id, options);
        const processor = await t.AutoProcessor.from_pretrained(id, options);
        return { net, processor, dispose: () => net.dispose() };
    });

    sendStatus("Finding the background...");
    const { RawImage } = transformers;
    const { width, height } = image;
    let result;
    try {
        const pixels = await instance.processor(new RawImage(image.data, width, height, 4).rgb());
        result = (await instance.net({ [model.input]: pixels.pixel_values }))[model.output];
    } catch (e) {
        throw new OperationError(`The model '${model.label}' failed on this image: ${e.message || e}`);
    }
    const [, , matteHeight, matteWidth] = result.dims;
    const small = new RawImage(matteToBytes(result.data), matteWidth, matteHeight, 1);
    return (await small.resize(width, height)).grayscale().data;
}

/**
 * Removes the background of an image.
 *
 * @param {ArrayBuffer} bytes
 * @param {Object} options
 * @param {string} options.mimeType
 * @param {Object} options.model - An entry of MATTE_MODELS.
 * @param {string} options.device - One of DEVICES.
 * @param {boolean} options.maskOnly - Return the matte as a greyscale image instead of the cut-out.
 * @returns {Promise<ArrayBuffer>} A PNG the size of the input.
 */
export async function removeBackground(bytes, { mimeType, model, device, maskOnly }) {
    if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
        throw new OperationError("Remove Image Background only works in the CyberChefCloud web app, in a browser with OffscreenCanvas (recent Chrome, Edge, Firefox or Safari).");
    }
    const image = await decodeImage(bytes, mimeType);
    const matte = await findMatte(image, model, device);
    const rgba = maskOnly ? matteToRGBA(matte) : applyMatte(image.data, matte);
    return encodePng(rgba, image.width, image.height);
}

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

import OperationError from "../errors/OperationError.mjs";
import { applyMatte, matteToBytes, matteToRGBA } from "./ImageMatte.mjs";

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
        repo: "onnx-community/ormbg-ONNX",
        revision: "034e2d884afbab897e10e78fc5bb566b29533fd6",
        dtype: "q8",
        input: "pixel_values",
        output: "alphas"
    },
    {
        label: "MODNet (portraits, 26 MB)",
        description: "faster, for photos of people only. Licence: Apache-2.0.",
        repo: "Xenova/modnet",
        revision: "fa2fa546052fba4c08921230a26cc69a333fca12",
        dtype: "fp32",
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

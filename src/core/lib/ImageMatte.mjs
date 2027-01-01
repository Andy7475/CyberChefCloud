/**
 * Pixel work for background removal: turns a model's matte (one opacity value
 * per pixel) into a cut-out image. No model or browser code here, so it can be
 * tested in Node. See docs/BackgroundRemoval.md.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

/**
 * Converts a model's matte values (0 = background, 1 = subject) to bytes,
 * clamping values slightly outside the range.
 *
 * @param {ArrayLike<number>} values
 * @returns {Uint8ClampedArray}
 */
export function matteToBytes(values) {
    const out = new Uint8ClampedArray(values.length);
    for (let i = 0; i < values.length; i++) out[i] = values[i] * 255;
    return out;
}

/**
 * Applies a matte to RGBA pixels, in place.
 *
 * The matte is multiplied with the image's own opacity, so areas that were
 * already transparent stay transparent. The colour of fully transparent pixels
 * is cleared: otherwise the removed background would still be in the file and
 * could be recovered by resetting the alpha channel.
 *
 * @param {Uint8ClampedArray} rgba
 * @param {Uint8ClampedArray} matte - One byte per pixel.
 * @returns {Uint8ClampedArray} The same array.
 */
export function applyMatte(rgba, matte) {
    if (rgba.length !== matte.length * 4) {
        throw new RangeError(`The matte has ${matte.length} pixels but the image has ${rgba.length / 4}.`);
    }
    for (let i = 0; i < matte.length; i++) {
        const p = i * 4;
        const alpha = Math.round(rgba[p + 3] * matte[i] / 255);
        rgba[p + 3] = alpha;
        if (alpha === 0) rgba[p] = rgba[p + 1] = rgba[p + 2] = 0;
    }
    return rgba;
}

/**
 * Draws a matte as opaque greyscale RGBA pixels (white = kept).
 *
 * @param {Uint8ClampedArray} matte
 * @returns {Uint8ClampedArray}
 */
export function matteToRGBA(matte) {
    const rgba = new Uint8ClampedArray(matte.length * 4);
    for (let i = 0; i < matte.length; i++) {
        const p = i * 4;
        rgba[p] = rgba[p + 1] = rgba[p + 2] = matte[i];
        rgba[p + 3] = 255;
    }
    return rgba;
}

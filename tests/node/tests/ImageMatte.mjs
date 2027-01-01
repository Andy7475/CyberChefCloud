/**
 * Tests for the pixel work behind Remove Image Background.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import { applyMatte, matteToBytes, matteToRGBA } from "../../../src/core/lib/ImageMatte.mjs";

TestRegister.addApiTests([
    it("ImageMatte: matte values become bytes and are clamped", () => {
        assert.deepStrictEqual([...matteToBytes([0, 0.5, 1, -0.1, 1.2])], [0, 128, 255, 0, 255]);
    }),

    it("ImageMatte: the matte sets the opacity and keeps the subject's colour", () => {
        const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
        assert.deepStrictEqual([...applyMatte(rgba, new Uint8ClampedArray([255, 128]))], [10, 20, 30, 255, 40, 50, 60, 128]);
    }),

    it("ImageMatte: removed background pixels keep no colour", () => {
        const rgba = new Uint8ClampedArray([10, 20, 30, 255]);
        assert.deepStrictEqual([...applyMatte(rgba, new Uint8ClampedArray([0]))], [0, 0, 0, 0]);
    }),

    it("ImageMatte: existing transparency is kept", () => {
        const rgba = new Uint8ClampedArray([10, 20, 30, 0, 10, 20, 30, 100]);
        assert.deepStrictEqual([...applyMatte(rgba, new Uint8ClampedArray([255, 128]))], [0, 0, 0, 0, 10, 20, 30, 50]);
    }),

    it("ImageMatte: a matte of the wrong size is refused", () => {
        assert.throws(() => applyMatte(new Uint8ClampedArray(8), new Uint8ClampedArray(1)), /matte has 1 pixels but the image has 2/);
    }),

    it("ImageMatte: a matte can be drawn as a greyscale image", () => {
        assert.deepStrictEqual([...matteToRGBA(new Uint8ClampedArray([0, 200]))], [0, 0, 0, 255, 200, 200, 200, 255]);
    })
]);

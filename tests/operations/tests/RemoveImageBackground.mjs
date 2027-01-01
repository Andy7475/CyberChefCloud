/**
 * Remove Image Background operation tests.
 *
 * The model only runs in a browser, so these cover the argument checks. The
 * pixel work is tested in tests/node/tests/ImageMatte.mjs, and a real model in
 * tests/browser/RemoveImageBackground.js.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */
import TestRegister from "../../lib/TestRegister.mjs";
import { PNG_HEX } from "../../samples/Images.mjs";

const MODEL = "ORMBG (general, 44 MB)";
const NOT_IMAGE = "The input is not an image. Open a PNG, JPEG, WebP or other image file as the input.";

TestRegister.addTests([
    {
        name: "Remove Image Background: needs an input",
        input: "",
        expectedOutput: NOT_IMAGE,
        recipeConfig: [{ op: "Remove Image Background", args: [MODEL, "Transparent image", "Auto"] }]
    },
    {
        name: "Remove Image Background: refuses input that is not an image",
        input: "Hello",
        expectedOutput: NOT_IMAGE,
        recipeConfig: [{ op: "Remove Image Background", args: [MODEL, "Transparent image", "Auto"] }]
    },
    {
        name: "Remove Image Background: refuses an unknown model",
        input: PNG_HEX,
        expectedOutput: "Unknown model 'Nope'.",
        recipeConfig: [
            { op: "From Hex", args: ["None"] },
            { op: "Remove Image Background", args: ["Nope", "Transparent image", "Auto"] }
        ]
    },
    {
        name: "Remove Image Background: needs the web app",
        input: PNG_HEX,
        expectedOutput: "Remove Image Background only works in the CyberChefCloud web app, in a browser with OffscreenCanvas (recent Chrome, Edge, Firefox or Safari).",
        recipeConfig: [
            { op: "From Hex", args: ["None"] },
            { op: "Remove Image Background", args: [MODEL, "Transparent image", "Auto"] }
        ]
    }
]);

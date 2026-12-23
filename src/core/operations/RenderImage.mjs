/**
 * @author tlwr [toby@toby.codes]
 * @copyright Crown Copyright 2017
 * @license Apache-2.0
 */

import { fromBase64, toBase64 } from "../lib/Base64.mjs";
import { fromHex } from "../lib/Hex.mjs";
import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import Utils from "../Utils.mjs";
import {isImage} from "../lib/FileType.mjs";

/**
 * Checks whether bytes are an SVG image: an <svg> tag, after an optional XML declaration,
 * comments and document type.
 *
 * @param {byteArray} data
 * @returns {boolean}
 */
function isSVG(data) {
    const start = Utils.byteArrayToChars(data.slice(0, 4096));
    return /^(?:\xef\xbb\xbf)?\s*(?:(?:<\?[^>]*>|<!--(?:(?!-->)[\s\S])*-->|<!DOCTYPE[^>[]*(?:\[[^\]]*\])?[^>]*>)\s*)*<svg[\s>]/i.test(start);
}

/**
 * Render Image operation
 */
class RenderImage extends Operation {

    /**
     * RenderImage constructor
     */
    constructor() {
        super();

        this.name = "Render Image";
        this.module = "Image";
        this.description = "Displays the input as an image. Supports the following formats:<br><br><ul><li>jpg/jpeg</li><li>png</li><li>gif</li><li>webp</li><li>bmp</li><li>ico</li><li>svg</li></ul>SVG images are displayed without running any scripts or loading any links that they contain.";
        this.inputType = "string";
        this.outputType = "byteArray";
        this.presentType = "html";
        this.args = [
            {
                "name": "Input format",
                "type": "option",
                "value": ["Raw", "Base64", "Hex"]
            }
        ];
        this.checks = [
            {
                pattern: "^(?:\\xff\\xd8\\xff|\\x89\\x50\\x4e\\x47|\\x47\\x49\\x46|.{8}\\x57\\x45\\x42\\x50|\\x42\\x4d)",
                flags: "",
                args: ["Raw"],
                useful: true,
                output: {
                    mime: "image"
                }
            },
            {
                pattern: "^\\s*(?:<\\?xml[^>]*>\\s*)?<svg[\\s>]",
                flags: "i",
                args: ["Raw"],
                useful: true
            }
        ];
    }

    /**
     * @param {string} input
     * @param {Object[]} args
     * @returns {html}
     */
    run(input, args) {
        const inputFormat = args[0];

        if (!input.length) return [];

        // Convert input to raw bytes
        switch (inputFormat) {
            case "Hex":
                input = fromHex(input);
                break;
            case "Base64":
                // Don't trust the Base64 entered by the user.
                // Unwrap it first, then re-encode later.
                input = fromBase64(input, undefined, "byteArray");
                break;
            case "Raw":
            default:
                // The input was decoded from UTF-8 if it is text, so encode it again
                input = /^\ufeff?\s*</.test(input) ? Utils.strToUtf8ByteArray(input) : Utils.strToByteArray(input);
                break;
        }

        // Determine file type
        if (!isImage(input) && !isSVG(input)) {
            throw new OperationError("Invalid file type");
        }

        return input;
    }

    /**
     * Displays the image using HTML for web apps.
     *
     * @param {byteArray} data
     * @returns {html}
     */
    async present(data) {
        if (!data.length) return "";

        if (isSVG(data)) {
            // Browsers need the namespace to show an SVG as an image, but it is often left out
            // of SVG copied from a web page
            let svg = Utils.byteArrayToChars(data);
            const tag = /<svg(?:"[^"]*"|'[^']*'|[^>"'])*>/i.exec(svg)?.[0] || "";
            if (!/\sxmlns\s*=/.test(tag)) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
            // In an <img>, browsers do not run scripts or load anything that the SVG refers to
            return `<img style="max-width: 100%" src="data:image/svg+xml;base64,${toBase64(Utils.strToByteArray(svg))}">`;
        }

        let dataURI = "data:";

        // Determine file type
        const mime = isImage(data);
        if (mime) {
            dataURI += mime + ";";
        } else {
            throw new OperationError("Invalid file type");
        }

        // Add image data to URI
        dataURI += "base64," + toBase64(data);

        return "<img src='" + dataURI + "'>";
    }

}

export default RenderImage;

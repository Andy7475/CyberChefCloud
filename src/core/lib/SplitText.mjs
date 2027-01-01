/**
 * Cuts long text into parts at natural breaks.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

/**
 * Finds where to cut text: after the line, sentence or word break nearest the
 * middle, or at the middle if there is no break.
 *
 * @param {string} text
 * @returns {number}
 */
export function splitPoint(text) {
    const middle = text.length / 2;
    for (const pattern of [/\n+/g, /[.!?]\s+|[。！？]/g, /\s+/g]) {
        const cuts = [...text.matchAll(pattern)].map(m => m.index + m[0].length).filter(i => i < text.length);
        if (cuts.length) return cuts.reduce((a, b) => Math.abs(b - middle) < Math.abs(a - middle) ? b : a);
    }
    const cut = Math.floor(middle);
    // Do not cut a character made of two code units in half
    return /[\uDC00-\uDFFF]/.test(text[cut]) ? cut + 1 : cut;
}

/**
 * Cuts text into parts of at most `maxLength` characters.
 *
 * @param {string} text
 * @param {number} maxLength - At least 2.
 * @returns {string[]} Joined together, these are the text.
 */
export function splitText(text, maxLength) {
    if (text.length <= maxLength) return [text];
    const cut = splitPoint(text);
    return [...splitText(text.slice(0, cut), maxLength), ...splitText(text.slice(cut), maxLength)];
}

/**
 * Runs a function on each part of a text, without the white space at the part's ends, which
 * can confuse a translation model. The white space is put back in the result.
 *
 * @param {string} text
 * @param {number} maxLength
 * @param {function(string, number, number): (string|Promise<string>)} fn - Called with (part, index, number of parts).
 * @returns {Promise<string>}
 */
export async function mapParts(text, maxLength, fn) {
    const parts = splitText(text, maxLength);
    let output = "";
    for (let i = 0; i < parts.length; i++) {
        const [, before, body, after] = parts[i].match(/^(\s*)([\s\S]*?)(\s*)$/);
        output += before + (body && await fn(body, i, parts.length)) + after;
    }
    return output;
}

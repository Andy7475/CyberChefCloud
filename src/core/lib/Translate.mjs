/**
 * Text translation, in the browser (Chrome's built-in translator) or with the
 * Google Cloud Translation API. Used by 'Translate' and 'Google Translate'.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../errors/OperationError.mjs";
import { gcpFetch } from "./GoogleCloud.mjs";
import { requestMainThread } from "./MainThreadBridge.mjs";

export const AUTO_DETECT = "auto";

/** Languages Chrome's built-in translator supports. The Cloud API supports these and many more. */
export const LANGUAGES = [
    ["Arabic", "ar"], ["Bengali", "bn"], ["Bulgarian", "bg"], ["Chinese (Simplified)", "zh"],
    ["Chinese (Traditional)", "zh-Hant"], ["Croatian", "hr"], ["Czech", "cs"], ["Danish", "da"],
    ["Dutch", "nl"], ["English", "en"], ["Finnish", "fi"], ["French", "fr"], ["German", "de"],
    ["Greek", "el"], ["Hebrew", "he"], ["Hindi", "hi"], ["Hungarian", "hu"], ["Indonesian", "id"],
    ["Italian", "it"], ["Japanese", "ja"], ["Kannada", "kn"], ["Korean", "ko"], ["Lithuanian", "lt"],
    ["Marathi", "mr"], ["Norwegian", "no"], ["Polish", "pl"], ["Portuguese", "pt"], ["Romanian", "ro"],
    ["Russian", "ru"], ["Slovak", "sk"], ["Slovenian", "sl"], ["Spanish", "es"], ["Swedish", "sv"],
    ["Tamil", "ta"], ["Telugu", "te"], ["Thai", "th"], ["Turkish", "tr"], ["Ukrainian", "uk"],
    ["Vietnamese", "vi"]
].map(([name, value]) => ({ name: `${name} (${value})`, value }));

/** Languages the Cloud API knows by a different code from Chrome */
const GCLOUD_CODES = { "zh-Hant": "zh-TW" };

/**
 * Translates text with the Google Cloud Translation API.
 *
 * @param {string} text
 * @param {string} source - Language code, or AUTO_DETECT to let Google detect it.
 * @param {string} target - Language code.
 * @returns {Promise<string>}
 */
export async function translateWithGCloud(text, source, target) {
    const code = lang => GCLOUD_CODES[lang] || lang;
    const body = { q: text, target: code(target), format: "text" };
    if (source !== AUTO_DETECT) body.source = code(source);

    const response = await gcpFetch("https://translation.googleapis.com/language/translate/v2", {
        method: "POST",
        body
    });
    const translation = response?.data?.translations?.[0];
    if (!translation) {
        throw new OperationError("Error: Unexpected response format from Google Translation API.");
    }
    return translation.translatedText;
}

/**
 * Translates text on the user's device with the browser's built-in translator.
 *
 * @param {string} text
 * @param {string} source - Language code, or AUTO_DETECT to let the browser detect it.
 * @param {string} target - Language code.
 * @param {function(string)} [onStatus] - Progress messages for the UI.
 * @returns {Promise<string>}
 */
export function translateLocally(text, source, target, onStatus = () => {}) {
    return requestMainThread("chromeTranslator.translate", {
        text,
        source: source === AUTO_DETECT ? null : source,
        target
    }, {
        onProgress: p => onStatus(p.loaded === undefined ? p.status : `Downloading ${p.what}: ${Math.round(p.loaded * 100)}%`)
    });
}

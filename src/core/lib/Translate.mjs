/**
 * Text translation, in the browser (Chrome's built-in translator or downloaded
 * models) or with the Google Cloud Translation API. Used by 'Translate' and 'Google Translate'.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../errors/OperationError.mjs";
import { gcpFetch } from "./GoogleCloud.mjs";
import { translateWithFirefoxModels } from "./localai/FirefoxTranslation.mjs";
import { translateWithLargeModel } from "./localai/LargeTranslation.mjs";
import { requestMainThread } from "./MainThreadBridge.mjs";

export const AUTO_DETECT = "auto";

/** Values for the 'Local Translator' argument */
export const CHROME_TRANSLATOR = "Chrome built-in";
export const SMALL_MODELS = "Small (15 to 40 MB per language)";
export const LARGE_MODEL = "Large (1.3 GB, 100 languages)";
export const LOCAL_TRANSLATORS = ["Auto", CHROME_TRANSLATOR, SMALL_MODELS, LARGE_MODEL];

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
 * Translates text on the user's device.
 *
 * @param {string} text
 * @param {string} source - Language code, or AUTO_DETECT to let the browser detect it.
 * @param {string} target - Language code.
 * @param {string} [translator] - One of LOCAL_TRANSLATORS. Auto uses the browser's translator if it
 *     can translate this pair, and otherwise downloads a Small model.
 * @param {function(string)} [onStatus] - Progress messages for the UI.
 * @returns {Promise<string>}
 */
export async function translateLocally(text, source, target, translator = "Auto", onStatus = () => {}) {
    if (translator === LARGE_MODEL) return translateWithLargeModel(text, target, onStatus);

    const onProgress = p => onStatus(`Downloading the ${p.what}: ${Math.round(p.loaded * 100)}%`);

    if (source === AUTO_DETECT) {
        source = await requestMainThread("chromeTranslator.detect", { text }, { onProgress });
        onStatus(`Detected language: ${source}`);
    }
    if (source === target) return text;

    if (translator === CHROME_TRANSLATOR || (translator !== SMALL_MODELS &&
        await requestMainThread("chromeTranslator.canTranslate", { source, target }))) {
        return requestMainThread("chromeTranslator.translate", { text, source, target }, { onProgress });
    }
    return translateWithFirefoxModels(text, source, target, onStatus);
}

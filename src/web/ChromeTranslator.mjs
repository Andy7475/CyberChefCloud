/**
 * Main-thread service that translates text with the browser's built-in
 * Translator and LanguageDetector APIs. Neither is available in Web Workers,
 * so operations reach it through MainThreadHost.mjs.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import { splitPoint } from "../core/lib/SplitText.mjs";

/** How long to wait for the browser to say whether a language pack exists. Some Chromium builds never answer. */
const AVAILABILITY_TIMEOUT_MS = 10000;

const NO_DETECTION = "This browser cannot detect the language. Choose a Source Language.";

/**
 * Asks a Translator or LanguageDetector whether it can be used.
 *
 * @param {Object} API
 * @param {Object} options
 * @param {number} timeout
 * @returns {Promise<string>} The browser's answer, or "unavailable" if it gives none.
 */
async function getAvailability(API, options, timeout) {
    let timer;
    const noAnswer = new Promise(resolve => {
        timer = setTimeout(() => resolve("unavailable"), timeout);
    });
    try {
        return await Promise.race([API.availability(options), noAnswer]);
    } catch (e) {
        return "unavailable"; // For example, a language code the browser does not know
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Creates a Translator or LanguageDetector, downloading its model if needed.
 *
 * @param {Object} API - Translator or LanguageDetector.
 * @param {Object} options - Options for availability() and create().
 * @param {string} what - What is being loaded, for messages.
 * @param {string} unavailable - Message if the browser cannot supply it.
 * @param {function(Object)} progress
 * @param {number} timeout
 * @returns {Promise<Object>}
 */
async function createModel(API, options, what, unavailable, progress, timeout) {
    const availability = await getAvailability(API, options, timeout);
    if (availability === "unavailable") throw new Error(unavailable);
    if (availability !== "available") progress({ what, loaded: 0 });

    try {
        return await API.create({
            ...options,
            /**
             * Forwards download progress to the worker.
             *
             * @param {EventTarget} m
             */
            monitor(m) {
                m.addEventListener("downloadprogress", e => progress({ what, loaded: e.loaded }));
            }
        });
    } catch (e) {
        if (e.name === "NotAllowedError") {
            throw new Error(`The browser needs to download the ${what}, and only allows that just after a click. Click Bake again.`);
        }
        if (e.name === "NotSupportedError") throw new Error(unavailable);
        throw new Error(`Could not load the ${what}: ${e.message}`);
    }
}

/**
 * Translates text, in parts if it is over the translator's input limit.
 * White space at the ends of each part is kept as it was.
 *
 * @param {Object} translator
 * @param {string} text
 * @returns {Promise<string>}
 */
async function translateText(translator, text) {
    const [, before, body, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!body) return text;
    if (body.length > 2 && await translator.measureInputUsage(body) > translator.inputQuota) {
        const cut = splitPoint(body);
        const first = await translateText(translator, body.slice(0, cut));
        return before + first + await translateText(translator, body.slice(cut)) + after;
    }
    return before + await translator.translate(body) + after;
}

export const TRANSLATOR_SERVICES = {
    /**
     * Whether the browser's translator can translate between two languages on this device.
     *
     * @param {Object} payload - {source, target}
     * @param {function(Object)} [progress] - Not used.
     * @param {number} [timeout]
     * @returns {Promise<boolean>}
     */
    async "chromeTranslator.canTranslate"({ source, target }, progress, timeout = AVAILABILITY_TIMEOUT_MS) {
        const { Translator } = globalThis;
        if (!Translator) return false;
        return await getAvailability(Translator, { sourceLanguage: source, targetLanguage: target }, timeout) !== "unavailable";
    },

    /**
     * Detects the language of text on the device.
     *
     * @param {Object} payload - {text}
     * @param {function(Object)} progress - Sends {what, loaded} to the worker.
     * @param {number} [timeout]
     * @returns {Promise<string>} Language code.
     */
    async "chromeTranslator.detect"({ text }, progress, timeout = AVAILABILITY_TIMEOUT_MS) {
        const { LanguageDetector } = globalThis;
        if (!LanguageDetector) throw new Error(NO_DETECTION);
        const detector = await createModel(LanguageDetector, {}, "language detector", NO_DETECTION, progress, timeout);
        try {
            // The start of the text is enough to recognise the language
            const [best] = await detector.detect(text.slice(0, 2000));
            if (!best || best.detectedLanguage === "und" || best.confidence < 0.5) {
                throw new Error("Could not tell what language the input is in. Choose a Source Language.");
            }
            return best.detectedLanguage;
        } finally {
            detector.destroy();
        }
    },

    /**
     * Translates text on the device.
     *
     * @param {Object} payload - {text, source, target}
     * @param {function(Object)} progress - Sends {what, loaded} to the worker.
     * @param {number} [timeout]
     * @returns {Promise<string>}
     */
    async "chromeTranslator.translate"({ text, source, target }, progress, timeout = AVAILABILITY_TIMEOUT_MS) {
        const { Translator } = globalThis;
        if (!Translator) {
            throw new Error("This browser has no built-in translator. Set 'Local Translator' to Auto or Small.");
        }
        const translator = await createModel(Translator, { sourceLanguage: source, targetLanguage: target },
            `${source} to ${target} language pack`,
            `The browser's built-in translator cannot translate '${source}' to '${target}' on this device. Check the language codes, or set 'Local Translator' to Small.`,
            progress, timeout);
        try {
            return await translateText(translator, text);
        } finally {
            translator.destroy();
        }
    }
};

/**
 * Main-thread service that translates text with the browser's built-in
 * Translator and LanguageDetector APIs. Neither is available in Web Workers,
 * so operations reach it through MainThreadHost.mjs.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

/** How long to wait for the browser to say whether a language pack exists. Some Chromium builds never answer. */
const AVAILABILITY_TIMEOUT_MS = 10000;

const USE_OTHER = "Use a recent Chrome, or set 'Run On' to GCloud.";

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
    let timer;
    const availability = await Promise.race([
        API.availability(options),
        new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new Error(`The browser's built-in translator did not respond. ${USE_OTHER}`)), timeout);
        })
    ]).finally(() => clearTimeout(timer));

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
 * Finds where to cut text that is too long: after the line, sentence or word
 * break nearest the middle, or at the middle if there is no break.
 *
 * @param {string} text
 * @returns {number}
 */
function splitPoint(text) {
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
     * Translates text on the device.
     *
     * @param {Object} payload - {text, source, target}; source is null to detect it.
     * @param {function(Object)} progress - Sends {what, loaded} or {status} to the worker.
     * @param {number} [timeout]
     * @returns {Promise<string>}
     */
    async "chromeTranslator.translate"({ text, source, target }, progress, timeout = AVAILABILITY_TIMEOUT_MS) {
        const { Translator, LanguageDetector } = globalThis;
        if (!Translator) {
            throw new Error(`This browser has no built-in translator. ${USE_OTHER}`);
        }

        if (!source) {
            if (!LanguageDetector) {
                throw new Error("This browser cannot detect the language. Choose a Source Language.");
            }
            const detector = await createModel(LanguageDetector, {}, "language detector",
                "This browser cannot detect the language. Choose a Source Language.", progress, timeout);
            try {
                // The start of the text is enough to recognise the language
                const [best] = await detector.detect(text.slice(0, 2000));
                if (!best || best.detectedLanguage === "und" || best.confidence < 0.5) {
                    throw new Error("Could not tell what language the input is in. Choose a Source Language.");
                }
                source = best.detectedLanguage;
            } finally {
                detector.destroy();
            }
            progress({ status: `Detected language: ${source}` });
        }
        if (source === target) return text;

        const translator = await createModel(Translator, { sourceLanguage: source, targetLanguage: target },
            `${source} to ${target} language pack`,
            `The browser's built-in translator cannot translate '${source}' to '${target}' on this device. Check the language codes, or set 'Run On' to GCloud.`,
            progress, timeout);
        try {
            return await translateText(translator, text);
        } finally {
            translator.destroy();
        }
    }
};

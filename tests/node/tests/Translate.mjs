/**
 * Offline tests for 'Translate': Chrome's built-in translator (with the browser APIs
 * stubbed), choosing and preparing local models, and the Cloud Translation API (with the
 * relay stubbed). The models themselves only run in a browser: tests/browser/Translate.js.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import { TRANSLATOR_SERVICES } from "../../../src/web/ChromeTranslator.mjs";
import { modelPairs, pickModel } from "../../../src/core/lib/localai/FirefoxTranslation.mjs";
import { largeModelKnows, translationPrompt } from "../../../src/core/lib/localai/LargeTranslation.mjs";
import { mapParts, splitText } from "../../../src/core/lib/SplitText.mjs";
import { translateWithGCloud } from "../../../src/core/lib/Translate.mjs";
import { setGcpCredentials, getGcpCredentials } from "../../../src/core/lib/GoogleCloud.mjs";

const CHROME = {
    translate: TRANSLATOR_SERVICES["chromeTranslator.translate"],
    detect: TRANSLATOR_SERVICES["chromeTranslator.detect"],
    canTranslate: TRANSLATOR_SERVICES["chromeTranslator.canTranslate"]
};

/**
 * Runs one of Chrome's services with stubbed browser APIs that upper-case the text.
 *
 * @param {string} service - Key of CHROME.
 * @param {Object} payload
 * @param {Object} [stub]
 * @param {string} [stub.availability]
 * @param {Error} [stub.createError]
 * @param {number} [stub.quota] - Most characters one translate() call accepts.
 * @param {Object[]} [stub.detected] - LanguageDetector result; omit for a browser without one.
 * @param {boolean} [stub.hang] - availability() never answers.
 * @returns {Promise<Object>} {output, calls, pairs, progress}
 */
async function runChrome(service, payload, { availability = "available", createError, quota = Infinity, detected, hang } = {}) {
    const calls = [], pairs = [], progress = [];
    let open = 0;
    /**
     * Builds a stubbed browser API.
     *
     * @param {Object} methods
     * @returns {Object}
     */
    const api = methods => ({
        availability: () => hang ? new Promise(() => {}) : Promise.resolve(availability),
        create: async options => {
            if (createError) throw createError;
            pairs.push([options.sourceLanguage, options.targetLanguage]);
            open++;
            options.monitor({ addEventListener: (name, fn) => availability === "downloadable" && fn({ loaded: 0.5 }) });
            return { ...methods, destroy: () => open-- };
        }
    });
    globalThis.Translator = api({
        inputQuota: quota,
        measureInputUsage: async text => text.length,
        translate: async text => {
            assert(text.length <= quota, "input is over the quota");
            calls.push(text);
            return text.toUpperCase();
        }
    });
    if (detected) globalThis.LanguageDetector = api({ detect: async () => detected });
    try {
        const output = await CHROME[service](payload, p => progress.push(p), 20);
        assert.strictEqual(open, 0, "models were not released");
        return { output, calls, pairs, progress };
    } finally {
        delete globalThis.Translator;
        delete globalThis.LanguageDetector;
    }
}

/**
 * Creates an error with the given DOMException name.
 *
 * @param {string} name
 * @returns {Error}
 */
const domError = name => Object.assign(new Error("browser message"), { name });

const EN_ES = { source: "en", target: "es" };

TestRegister.addApiTests([
    it("Translate with Chrome: translates and keeps white space at the ends", async () => {
        const { output, calls } = await runChrome("translate", { text: "\n hello there \n\n", ...EN_ES });
        assert.strictEqual(output, "\n HELLO THERE \n\n");
        assert.deepStrictEqual(calls, ["hello there"]);
    }),

    it("Translate with Chrome: splits long text at breaks and loses nothing", async () => {
        const text = "First line.\n\nSecond line is longer. It has two sentences.\nwordswithoutanybreaksatall 😀😀😀😀😀😀😀😀😀😀";
        const { output, calls } = await runChrome("translate", { text, ...EN_ES }, { quota: 15 });
        assert.strictEqual(output, text.toUpperCase());
        assert(calls.includes("First line."));
        calls.forEach(encodeURIComponent); // throws if an emoji was cut in half
    }),

    it("Translate with Chrome: detects the source language", async () => {
        const payload = { text: "Hej" };
        assert.strictEqual((await runChrome("detect", payload, { detected: [{ detectedLanguage: "sv", confidence: 0.9 }] })).output, "sv");
        await assert.rejects(runChrome("detect", payload, { detected: [{ detectedLanguage: "sv", confidence: 0.2 }] }), /Choose a Source Language/);
        await assert.rejects(runChrome("detect", payload, { detected: [], hang: true }), /cannot detect the language/);
        await assert.rejects(runChrome("detect", payload), /cannot detect the language/);
    }),

    it("Translate with Chrome: says whether it can translate a pair", async () => {
        assert.strictEqual(await CHROME.canTranslate(EN_ES), false); // No Translator in this browser
        assert.strictEqual((await runChrome("canTranslate", EN_ES)).output, true);
        assert.strictEqual((await runChrome("canTranslate", EN_ES, { availability: "unavailable" })).output, false);
        assert.strictEqual((await runChrome("canTranslate", EN_ES, { hang: true })).output, false);
    }),

    it("Translate with Chrome: reports the download", async () => {
        const { progress } = await runChrome("translate", { text: "hello", ...EN_ES }, { availability: "downloadable" });
        assert.deepStrictEqual(progress.map(p => p.loaded), [0, 0.5]);
    }),

    it("Translate with Chrome: explains why it cannot run", async () => {
        const payload = { text: "hello", ...EN_ES };
        await assert.rejects(CHROME.translate(payload, () => {}), /no built-in translator/);
        await assert.rejects(runChrome("translate", payload, { availability: "unavailable" }), /cannot translate 'en' to 'es'/);
        await assert.rejects(runChrome("translate", payload, { createError: domError("NotAllowedError") }), /Click Bake again/);
        await assert.rejects(runChrome("translate", payload, { createError: domError("NetworkError") }), /Could not load the en to es language pack: browser message/);
    }),

    it("Translate with Small models: goes through English when needed", () => {
        assert.deepStrictEqual(modelPairs("sv", "en"), [["sv", "en"]]);
        assert.deepStrictEqual(modelPairs("en-GB", "no"), [["en", "nb"]]);
        assert.deepStrictEqual(modelPairs("ro", "zh-TW"), [["ro", "en"], ["en", "zh_hant"]]);
        assert.deepStrictEqual(modelPairs("hr", "sr"), [["hbs", "en"], ["en", "sr"]]);
        assert.deepStrictEqual(modelPairs("zh", "zh-CN"), []);
    }),

    it("Translate with Small models: picks the released version, the Android one first", () => {
        const version = (releaseStatus, name) => ({ releaseStatus, files: { model: { path: name, uncompressedHash: "h" }, vocab: { path: "v" }, other: { path: "o" } } });
        const models = {
            "sv-en": [version(null, "old"), version("Nightly", "test"), version("Release", "new")],
            "en-ru": [version("Release Desktop", "big"), version("Release Android", "small")],
            "en-xx": [version("Nightly", "test")]
        };
        assert.deepStrictEqual(pickModel(models, "sv", "en"), [{ type: "model", path: "new", hash: "h" }, { type: "vocab", path: "v", hash: undefined }]);
        assert.strictEqual(pickModel(models, "en", "ru")[0].path, "small");
        assert.strictEqual(pickModel(models, "en", "xx"), null);
        assert.strictEqual(pickModel(models, "en", "sv"), null);
    }),

    it("Translate with the Large model: knows its languages and names them in the prompt", () => {
        assert(["pa", "so", "cy", "zh-TW", "nb"].every(largeModelKnows));
        assert(!largeModelKnows("bs") && !largeModelKnows("xx"));
        assert.match(translationPrompt("hello", "pa"), /^Translate the following text into Punjabi\..*:\n\nhello$/s);
    }),

    it("Translate: text is split without losing any of it", async () => {
        const text = "One two three. Four five six.\n\n  Seven eight nine ten.\n";
        assert(splitText(text, 12).every(p => p.length <= 12));
        assert.strictEqual(splitText(text, 12).join(""), text);
        assert.strictEqual(await mapParts(text, 12, part => part), text);
    }),

    it("Translate with GCloud: sends the languages, or leaves the source out to detect it", async () => {
        const savedFetch = globalThis.fetch, savedHeaders = globalThis.Headers, savedCreds = getGcpCredentials();
        const bodies = [];
        // The tests run without Node's fetch classes; a Map has the methods that are used
        globalThis.Headers = Map;
        globalThis.fetch = async (url, config) => {
            bodies.push(JSON.parse(JSON.parse(config.body).body));
            const reply = JSON.stringify({ data: { translations: [{ translatedText: "hola" }] } });
            return { ok: true, status: 200, text: async () => JSON.stringify({ status: 200, contentType: "application/json", bodyBase64: btoa(reply) }) };
        };
        setGcpCredentials({ authType: "Access Token", authString: "tok" });
        try {
            assert.strictEqual(await translateWithGCloud("hello", "en", "es"), "hola");
            await translateWithGCloud("hello", "auto", "zh-Hant");
        } finally {
            globalThis.fetch = savedFetch;
            globalThis.Headers = savedHeaders;
            setGcpCredentials(savedCreds);
        }
        assert.deepStrictEqual(bodies, [
            { q: "hello", target: "es", format: "text", source: "en" },
            { q: "hello", target: "zh-TW", format: "text" }
        ]);
    })
]);

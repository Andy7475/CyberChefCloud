/**
 * Offline tests for the two ways 'Translate' works: Chrome's built-in translator
 * (with the browser APIs stubbed) and the Cloud Translation API (with the relay stubbed).
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import { TRANSLATOR_SERVICES } from "../../../src/web/ChromeTranslator.mjs";
import { translateWithGCloud } from "../../../src/core/lib/Translate.mjs";
import { setGcpCredentials, getGcpCredentials } from "../../../src/core/lib/GoogleCloud.mjs";

const translate = TRANSLATOR_SERVICES["chromeTranslator.translate"];

/**
 * Runs the local service with stubbed browser APIs that upper-case the text.
 *
 * @param {Object} payload
 * @param {Object} [stub]
 * @param {string} [stub.availability]
 * @param {Error} [stub.createError]
 * @param {number} [stub.quota] - Most characters one translate() call accepts.
 * @param {Object[]} [stub.detected] - LanguageDetector result; omit for a browser without one.
 * @param {boolean} [stub.hang] - availability() never answers.
 * @returns {Promise<Object>} {output, calls, pairs, progress}
 */
async function runLocal(payload, { availability = "available", createError, quota = Infinity, detected, hang } = {}) {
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
        const output = await translate(payload, p => progress.push(p), 20);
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
    it("Translate locally: translates and keeps white space at the ends", async () => {
        const { output, calls } = await runLocal({ text: "\n hello there \n\n", ...EN_ES });
        assert.strictEqual(output, "\n HELLO THERE \n\n");
        assert.deepStrictEqual(calls, ["hello there"]);
    }),

    it("Translate locally: splits long text at breaks and loses nothing", async () => {
        const text = "First line.\n\nSecond line is longer. It has two sentences.\nwordswithoutanybreaksatall 😀😀😀😀😀😀😀😀😀😀";
        const { output, calls } = await runLocal({ text, ...EN_ES }, { quota: 15 });
        assert.strictEqual(output, text.toUpperCase());
        assert(calls.includes("First line."));
        calls.forEach(encodeURIComponent); // throws if an emoji was cut in half
    }),

    it("Translate locally: detects the source language", async () => {
        const { pairs, progress } = await runLocal({ text: "Hej", source: null, target: "en" },
            { detected: [{ detectedLanguage: "sv", confidence: 0.9 }] });
        assert.deepStrictEqual(pairs[1], ["sv", "en"]);
        assert.deepStrictEqual(progress, [{ status: "Detected language: sv" }]);
    }),

    it("Translate locally: text already in the target language is unchanged", async () => {
        const { output, calls } = await runLocal({ text: "hello", source: null, target: "en" },
            { detected: [{ detectedLanguage: "en", confidence: 0.9 }] });
        assert.strictEqual(output, "hello");
        assert.strictEqual(calls.length, 0);
    }),

    it("Translate locally: an unclear source language is an error", async () => {
        await assert.rejects(runLocal({ text: "x", source: null, target: "en" },
            { detected: [{ detectedLanguage: "sv", confidence: 0.2 }] }), /Choose a Source Language/);
        await assert.rejects(runLocal({ text: "x", source: null, target: "en" }), /cannot detect the language/);
    }),

    it("Translate locally: reports the download", async () => {
        const { progress } = await runLocal({ text: "hello", ...EN_ES }, { availability: "downloadable" });
        assert.deepStrictEqual(progress.map(p => p.loaded), [0, 0.5]);
    }),

    it("Translate locally: explains why it cannot run", async () => {
        const payload = { text: "hello", ...EN_ES };
        await assert.rejects(translate(payload, () => {}), /no built-in translator/);
        await assert.rejects(runLocal(payload, { availability: "unavailable" }), /cannot translate 'en' to 'es'/);
        await assert.rejects(runLocal(payload, { hang: true }), /did not respond/);
        await assert.rejects(runLocal(payload, { createError: domError("NotAllowedError") }), /Click Bake again/);
        await assert.rejects(runLocal(payload, { createError: domError("NetworkError") }), /Could not load the en to es language pack: browser message/);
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

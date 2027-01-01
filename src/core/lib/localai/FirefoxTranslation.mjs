/**
 * Translates text in the browser with the translation models made for Firefox.
 *
 * The models are small (about 15 to 40 MB to download for each direction) and quick on a phone's CPU. They
 * run on Mozilla's Bergamot engine, not on ONNX Runtime, so they do not use
 * TransformersRuntime.mjs. They are kept in the same model store. See docs/Translate.md.
 *
 * Every model translates to or from English. Any other pair goes through English with two models.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../../errors/OperationError.mjs";
import { isWorkerEnvironment } from "../../Utils.mjs";
import { formatBytes, getRepoFile, saveRepoFile } from "../LocalModelStore.mjs";
import { mapParts } from "../SplitText.mjs";
import { languageCode } from "../TranslateLanguages.mjs";
import { largeModelKnows } from "./LargeTranslation.mjs";

/**
 * Mozilla's public bucket of models. It is read through the JSON API, because only that allows
 * requests from web pages. Firefox itself uses another server, which refuses other browsers.
 */
const BUCKET_URL = "https://storage.googleapis.com/storage/v1/b/moz-fx-translations-data--303e-prod-translations-data/o/";
const REGISTRY = "db/models.json";

/** Written after all of a model's files, so a model without it is an unfinished download */
const MANIFEST = "manifest.json";

/** Kinds of model file, and the memory alignment the engine needs for each */
const ALIGNMENTS = { model: 256, lexicalShortlist: 64, vocab: 64, srcVocab: 64, trgVocab: 64 };

/** Which of Mozilla's versions to use, best first. The Android ones are smaller. */
const RELEASES = ["Release Android", "Release", "Release Desktop"];

/** Codes that Mozilla writes differently */
const MODEL_CODES = { "no": "nb", "zh-Hant": "zh_hant" };

/** Languages read by one shared model: Serbo-Croatian. There are separate models for writing them. */
const SOURCE_CODES = { "bs": "hbs", "hr": "hbs", "sr": "hbs" };

/** Most characters to translate in one step, so that progress can be shown between steps */
const PART_LENGTH = 2000;

let registry = null; // Promise for Mozilla's list of models
let loaded = null;   // {key, translate}: the engine and models kept between bakes

/**
 * Lists the models needed for a pair of languages: one, or two when going through English.
 *
 * @param {string} source
 * @param {string} target
 * @returns {string[][]} [[from, to], ...]; empty if the languages are the same.
 */
export function modelPairs(source, target) {
    const sourceCode = languageCode(source), targetCode = languageCode(target);
    if (sourceCode === targetCode) return [];
    const from = SOURCE_CODES[sourceCode] || MODEL_CODES[sourceCode] || sourceCode;
    const to = MODEL_CODES[targetCode] || targetCode;
    if (from === "en" || to === "en") return [[from, to]];
    return [[from, "en"], ["en", to]];
}

/**
 * Picks the released model for a pair. Mozilla also lists test versions and retired ones.
 *
 * @param {Object} models - From Mozilla's registry: {"sv-en": [{releaseStatus, files}], ...}
 * @param {string} from
 * @param {string} to
 * @returns {Object[]|null} [{type, path, hash}], or null if there is no such model.
 */
export function pickModel(models, from, to) {
    const versions = models[`${from}-${to}`] || [];
    const status = RELEASES.find(r => versions.some(v => v.releaseStatus === r));
    if (!status) return null;
    const { files } = versions.find(v => v.releaseStatus === status);
    return Object.entries(files)
        .filter(([type]) => type in ALIGNMENTS)
        .map(([type, f]) => ({ type, path: f.path, hash: f.uncompressedHash }));
}

/**
 * Requests a file from Mozilla's bucket, with an error the user can act on.
 *
 * @param {string} path
 * @returns {Promise<Response>}
 */
async function request(path) {
    let response;
    try {
        response = await fetch(`${BUCKET_URL}${encodeURIComponent(path)}?alt=media`);
    } catch (e) {
        throw new OperationError("Could not download the translation model. The first time you use a language you need an internet connection.");
    }
    if (!response.ok) throw new OperationError(`Could not download the translation model: the server answered ${response.status}.`);
    return response;
}

/**
 * Checks bytes against a SHA-256 hash.
 *
 * @param {ArrayBuffer} bytes
 * @param {string} hash - In hexadecimal.
 * @returns {Promise<boolean>}
 */
async function matchesHash(bytes, hash) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return [...digest].map(b => b.toString(16).padStart(2, "0")).join("") === hash;
}

/**
 * Downloads the models that are not stored yet.
 *
 * @param {string[][]} pairs
 * @param {function(string)} onStatus
 */
async function storeModels(pairs, onStatus) {
    const stored = await Promise.all(pairs.map(pair => getRepoFile(storeName(pair), MANIFEST)));
    const missing = pairs.filter((pair, i) => !stored[i]);
    if (!missing.length) return;

    onStatus("Looking for a translation model...");
    if (!registry) {
        registry = request(REGISTRY).then(r => r.json()).catch(e => {
            registry = null;
            throw e;
        });
    }
    const { models } = await registry;
    // Find every model before downloading, so that an unsupported language stops it at once
    const choices = missing.map(pair => {
        const files = pickModel(models, ...pair);
        if (files) return { pair, files };
        const lang = pair.find(l => l !== "en");
        throw new OperationError(largeModelKnows(lang) ?
            `There is no Small translation model for '${pair.join("' to '")}'. Set 'Local Translator' to Large, which is a 1.3 GB download, or set 'Run On' to GCloud.` :
            `There is no local translation model for '${lang}'. Check the language code, or set 'Run On' to GCloud.`);
    });

    for (const { pair, files } of choices) {
        const responses = await Promise.all(files.map(f => request(f.path)));
        const total = responses.reduce((sum, r) => sum + Number(r.headers.get("content-length")), 0);
        let done = 0, reported = -Infinity;
        await Promise.all(files.map(async (file, i) => {
            const bytes = await unzip(responses[i], n => {
                done += n;
                if (done - reported < 1e6 && done < total) return;
                reported = done;
                onStatus(`Downloading the ${pair.join(" to ")} translation model (kept for next time): ${formatBytes(done)} of ${formatBytes(total)}`);
            });
            if (file.hash && !await matchesHash(bytes, file.hash)) {
                throw new OperationError("The translation model was damaged while downloading. Bake again to retry.");
            }
            await saveRepoFile(storeName(pair), file.type, bytes);
        }));
        await saveRepoFile(storeName(pair), MANIFEST, new TextEncoder().encode(JSON.stringify(files)).buffer);
    }
}

/**
 * Returns the name of a pair's model in the model store.
 *
 * @param {string[]} pair
 * @returns {string}
 */
function storeName(pair) {
    return `mozilla/${pair.join("-")}`;
}

/**
 * Reads a gzip file into memory and decompresses it.
 *
 * @param {Response} response
 * @param {function(number)} onBytes - Called with the size of each piece that arrives.
 * @returns {Promise<ArrayBuffer>}
 */
async function unzip(response, onBytes) {
    const counter = new TransformStream({
        /**
         * @param {Uint8Array} chunk
         * @param {TransformStreamDefaultController} controller
         */
        transform(chunk, controller) {
            onBytes(chunk.byteLength);
            controller.enqueue(chunk);
        }
    });
    try {
        return await new Response(response.body.pipeThrough(counter).pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    } catch (e) {
        throw new OperationError("The download of the translation model stopped before it was complete. Bake again to retry.");
    }
}

/**
 * Starts the translation engine.
 *
 * @returns {Promise<Object>} The Bergamot module.
 */
async function startEngine() {
    const base = `${self.docURL}/assets/bergamot`;
    if (!self.loadBergamot) self.importScripts(`${base}/bergamot-translator.js`);
    const response = await fetch(`${base}/bergamot-translator.wasm`);
    if (!response.ok) throw new Error(`the engine's file is missing (${response.status})`);
    const wasmBinary = await response.arrayBuffer();
    return new Promise((resolve, reject) => {
        const engine = self.loadBergamot({
            wasmBinary,
            // Firefox's setting: memory starts small and grows with the models
            INITIAL_MEMORY: 41943040,
            print: () => {},
            onAbort: reason => reject(new Error(String(reason))),
            // Waits a step, because this can be called before loadBergamot returns
            onRuntimeInitialized: () => Promise.resolve().then(() => resolve(engine))
        });
    });
}

/**
 * Loads one stored model into the engine.
 *
 * @param {Object} engine
 * @param {string[]} pair
 * @returns {Promise<Object>}
 */
async function loadModel(engine, [from, to]) {
    const name = storeName([from, to]);
    const files = JSON.parse(await (await getRepoFile(name, MANIFEST)).text());
    const memory = {};
    for (const file of files) {
        const stored = await getRepoFile(name, file.type);
        if (!stored) throw new OperationError(`Part of the stored model '${name}' is missing. Delete it with 'Local LLM Models' and bake again.`);
        memory[file.type] = new engine.AlignedMemory(stored.size, ALIGNMENTS[file.type]);
        memory[file.type].getByteArrayView().set(new Uint8Array(await stored.arrayBuffer()));
    }
    const vocabularies = new engine.AlignedMemoryList();
    for (const type of ["vocab", "srcVocab", "trgVocab"]) {
        if (memory[type]) vocabularies.push_back(memory[type]);
    }

    // The same settings as Firefox. The engine reads them as YAML.
    const config = Object.entries({
        "beam-size": "1",
        "normalize": "1.0",
        "word-penalty": "0",
        "max-length-break": "128",
        "mini-batch-words": "1024",
        "workspace": "128",
        "max-length-factor": "2.0",
        "skip-cost": "true",
        "cpu-threads": "0",
        "quiet": "true",
        "quiet-translation": "true",
        "gemm-precision": files.find(f => f.type === "model").path.endsWith("intgemm8.bin.gz") ? "int8shiftAll" : "int8shiftAlphaAll",
        "alignment": "soft"
    }).map(([key, value]) => `${key}: ${value}\n`).join("");
    return new engine.TranslationModel(from, to, config, memory.model, memory.lexicalShortlist || null, vocabularies, null);
}

/**
 * Loads the engine with the models for a translation.
 *
 * @param {string[][]} pairs
 * @returns {Promise<function(string): string>} Translates one piece of text.
 */
async function loadTranslator(pairs) {
    const engine = await startEngine();
    const models = [];
    for (const pair of pairs) models.push(await loadModel(engine, pair));
    const service = new engine.BlockingService({ cacheSize: 0 });

    return text => {
        const messages = new engine.VectorString();
        const options = new engine.VectorResponseOptions();
        let responses;
        try {
            messages.push_back(text);
            options.push_back({ qualityScores: false, alignment: false, html: false });
            responses = models.length === 1 ?
                service.translate(models[0], messages, options) :
                service.translateViaPivoting(models[0], models[1], messages, options);
            return responses.get(0).getTranslatedText();
        } finally {
            messages.delete();
            options.delete();
            if (responses) responses.delete();
        }
    };
}

/**
 * Translates text on the user's device. The models are downloaded the first time.
 *
 * @param {string} text
 * @param {string} source - Language code.
 * @param {string} target - Language code.
 * @param {function(string)} [onStatus] - Progress messages for the UI.
 * @returns {Promise<string>}
 */
export async function translateWithFirefoxModels(text, source, target, onStatus = () => {}) {
    const pairs = modelPairs(source, target);
    if (!pairs.length) return text;
    if (!isWorkerEnvironment()) throw new OperationError("Local models only run in the CyberChefCloud web app.");

    await storeModels(pairs, onStatus);
    const key = pairs.join(" ");
    if (!loaded || loaded.key !== key) {
        loaded = null; // Frees the old engine first, because a phone may not have room for both
        onStatus("Loading the translation model...");
        try {
            loaded = { key, translate: await loadTranslator(pairs) };
        } catch (e) {
            if (e instanceof OperationError) throw e;
            throw new OperationError(`Could not start the local translator: ${e && e.message || e}`);
        }
    }

    return mapParts(text, PART_LENGTH, (part, i, total) => {
        if (total > 1) onStatus(`Translating: ${Math.round(i * 100 / total)}%`);
        try {
            return loaded.translate(part.replace(/\u00AD/g, "")); // Soft hyphens split words
        } catch (e) {
            loaded = null; // The engine cannot be used again after it stops
            throw new OperationError(`The local translator stopped, perhaps because the device ran out of memory: ${e && e.message || e}`);
        }
    });
}

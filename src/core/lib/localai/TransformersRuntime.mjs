/**
 * Runs ONNX models from Hugging Face in the browser, for any task, with Transformers.js.
 *
 * Every local model operation except the LLM ones is built on this file. An operation says which
 * model it wants and how to build it; this file does the parts that are the same for all of them:
 * loading the library, choosing GPU or CPU, downloading the model's files once into the model
 * store (LocalModelStore.mjs), reporting progress, and keeping the model loaded between bakes.
 *
 * Transformers.js is not imported normally, because Node would load its native build in tests and
 * every user would download it with the LocalAI module. Webpack copies its browser build to
 * assets/transformers/, and it is imported from there the first time a model is used.
 *
 * How to add an operation: docs/LocalModels.md
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../../errors/OperationError.mjs";
import { isWorkerEnvironment } from "../../Utils.mjs";
import { formatBytes, getRepoFile, repoModelName, saveRepoFile } from "../LocalModelStore.mjs";

/** Values for an operation's 'Device' argument. */
export const DEVICES = ["Auto", "GPU (WebGPU)", "CPU (WebAssembly)"];

const REPO_RE = /^([\w.-]+\/[\w.-]+?)(?:@([\w.-]+))?$/;
const HUB_RE = /^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/([^/]+)\/([^?#]+)/;

let library = null;      // Promise for the Transformers.js module
let loaded = null;       // {key, instance}: the model kept between bakes
let fromStore = new Set(); // Files of the current load that were already stored

/**
 * Shows a progress message in the output pane while a bake is running.
 *
 * @param {string} message
 */
export function sendStatus(message) {
    if (isWorkerEnvironment()) self.sendStatusMessage(message);
}

/**
 * Splits a Hugging Face file URL into the store's model name and the path in the repository.
 *
 * @param {string} url
 * @returns {{model: string, path: string}|null} null if it is not a repository file.
 */
export function parseHubUrl(url) {
    const m = HUB_RE.exec(url);
    if (!m) return null;
    return { model: repoModelName(m[1], decodeURIComponent(m[2])), path: decodeURIComponent(m[3]) };
}

/**
 * The cache that Transformers.js reads and writes model files through: the model store.
 */
const storeCache = {
    /**
     * @param {string} url
     * @returns {Promise<Response|undefined>}
     */
    async match(url) {
        const file = parseHubUrl(url);
        if (!file) return undefined;
        const blob = await getRepoFile(file.model, file.path);
        if (!blob) return undefined;
        fromStore.add(file.path);
        return new Response(blob, { headers: { "content-length": String(blob.size) } });
    },

    /**
     * @param {string} url
     * @param {Response} response
     */
    async put(url, response) {
        const file = parseHubUrl(url);
        if (file) await saveRepoFile(file.model, file.path, response.body);
    }
};

/**
 * Returns the Transformers.js module, set up for CyberChefCloud. Use it for the classes that an
 * operation needs besides its model, such as RawImage and Tensor.
 *
 * @returns {Promise<Object>}
 */
export function getTransformers() {
    if (!isWorkerEnvironment()) {
        return Promise.reject(new OperationError("Local models only run in the CyberChefCloud web app."));
    }
    if (!library) {
        library = importTransformers().catch(e => {
            library = null;
            throw new OperationError(`Could not load the local model runtime: ${e.message}`);
        });
    }
    return library;
}

/**
 * Imports and configures Transformers.js.
 *
 * @returns {Promise<Object>}
 */
async function importTransformers() {
    const base = `${self.docURL}/assets/transformers`;
    // Babel and webpack would both rewrite a plain import(), so it is hidden from them.
    // The argument is always this site's own file.
    const nativeImport = new Function("url", "return import(url)");
    const transformers = await nativeImport(`${base}/transformers.min.js`);

    const { env } = transformers;
    env.allowLocalModels = false; // "Local" here means files served by this website
    env.useBrowserCache = false;
    env.useWasmCache = false;
    env.useCustomCache = true;
    env.customCache = storeCache;
    env.backends.onnx.wasm.wasmPaths = {
        mjs: `${base}/ort-wasm-simd-threaded.asyncify.js`,
        wasm: `${base}/ort-wasm-simd-threaded.asyncify.wasm`
    };
    return transformers;
}

/**
 * Chooses what to run a model on.
 *
 * @param {string} device - One of DEVICES.
 * @returns {Promise<string>} "webgpu" or "wasm", the names Transformers.js uses.
 */
export async function chooseDevice(device) {
    if (device === "CPU (WebAssembly)") return "wasm";
    let adapter = null;
    if (typeof navigator !== "undefined" && navigator.gpu) {
        adapter = await navigator.gpu.requestAdapter().catch(() => null);
    }
    if (adapter) return "webgpu";
    if (device === "GPU (WebGPU)") {
        throw new OperationError("This browser or device has no WebGPU. Set 'Device' to 'CPU (WebAssembly)'.");
    }
    return "wasm";
}

/**
 * Finds the model an operation's 'Model' argument names: a label from the operation's catalogue,
 * or any Hugging Face repository typed in as `org/name` or `org/name@revision`.
 *
 * @param {Object[]} catalogue - [{label, model, revision, dtype: {webgpu, wasm}}]
 * @param {string} value
 * @param {Object} defaults - Settings such as dtype for a repository that is not in the catalogue.
 * @returns {Object} A catalogue entry.
 */
export function resolveModel(catalogue, value, defaults) {
    const wanted = (value || "").trim();
    const entry = catalogue.find(m => m.label === wanted || m.model === wanted);
    if (entry) return entry;
    const m = REPO_RE.exec(wanted);
    if (!m) {
        throw new OperationError(`'${wanted}' is not a model. Choose one from the list, or enter a Hugging Face repository such as '${catalogue[0].model}'.`);
    }
    return { ...defaults, label: wanted, model: m[1], revision: m[2] || "main" };
}

/**
 * Makes a Transformers.js progress callback that reports one line for all of a model's files.
 *
 * @param {string} name - Model name to show.
 * @param {function(string)} onStatus
 * @returns {function(Object)}
 */
export function progressReporter(name, onStatus) {
    const files = new Map();
    let last = "";
    return p => {
        if (p.status !== "progress") return;
        // Decided at a file's first event: once downloaded, it is in the store as well
        const stored = files.has(p.file) ? files.get(p.file).stored : fromStore.has(p.file);
        files.set(p.file, { loaded: p.loaded, total: p.total, stored });
        let done = 0, total = 0;
        files.forEach(f => {
            if (f.stored) return;
            done += f.loaded;
            total += f.total;
        });
        // Small configuration files are not worth a message, and would show 100% too early
        const message = total > 1e6 ?
            `Downloading ${name} (kept for next time): ${formatBytes(done)} of ${formatBytes(total)} (${Math.floor(done * 100 / total)}%)` :
            `Loading ${name}...`;
        if (message !== last) onStatus(message);
        last = message;
    };
}

/**
 * Explains why a model did not load.
 *
 * @param {Error|number} e - ONNX Runtime can throw plain numbers.
 * @param {string} name
 * @param {string} device - "webgpu" or "wasm"
 * @returns {string}
 */
export function loadErrorMessage(e, name, device) {
    const reason = String(e && e.message || e);
    if (reason.includes("(429)")) {
        return `Hugging Face is limiting downloads from your network at the moment. Wait a few minutes and bake again: the files of '${name}' that already arrived are kept.`;
    }
    if (reason.startsWith("Unauthorized access")) {
        return `There is no public Hugging Face repository '${name}'. Check the name.`;
    }
    return `Could not load the model '${name}' on ${device === "webgpu" ? "the GPU" : "the CPU"}: ${reason}`;
}

/**
 * Loads a model, or returns the one already loaded. One model is kept in memory at a time.
 *
 * @param {Object} spec
 * @param {string} spec.model - Hugging Face repository id.
 * @param {string} [spec.revision] - Commit, tag or branch. Use a commit in catalogues, so that a
 *     change to the repository cannot change results.
 * @param {Object} spec.dtype - Weight precision per device: {webgpu, wasm}. Each is a dtype name
 *     or, for models in several parts, an object of them.
 * @param {string} [spec.device] - One of DEVICES.
 * @param {string} [spec.label] - Name to show in progress messages.
 * @param {function(string)} [spec.onStatus] - Defaults to sendStatus.
 * @param {string} kind - Names what `build` makes, e.g. the pipeline task, so that two operations
 *     using one repository in different ways do not get each other's model.
 * @param {function(Object, string, Object): Promise<Object>} build - Called with (transformers,
 *     model id, options); pass both on to `pipeline` or `from_pretrained`. Returns any object
 *     with a `dispose()` method.
 * @returns {Promise<{instance: Object, transformers: Object, device: string}>}
 */
export async function loadModel(spec, kind, build) {
    const { model, revision = "main", label = model, onStatus = sendStatus } = spec;
    const transformers = await getTransformers();
    const device = await chooseDevice(spec.device);
    const dtype = spec.dtype[device];
    const key = JSON.stringify([kind, model, revision, device, dtype]);
    if (loaded && loaded.key === key) return { instance: loaded.instance, transformers, device };

    if (loaded) {
        const old = loaded.instance;
        loaded = null;
        await old.dispose();
    }

    fromStore = new Set();
    onStatus(`Loading ${label}...`);
    let instance;
    try {
        instance = await build(transformers, model, {
            revision, device, dtype,
            // eslint-disable-next-line camelcase
            progress_callback: progressReporter(label, onStatus)
        });
    } catch (e) {
        throw new OperationError(loadErrorMessage(e, repoModelName(model, revision), device));
    }
    loaded = { key, instance };
    return { instance, transformers, device };
}

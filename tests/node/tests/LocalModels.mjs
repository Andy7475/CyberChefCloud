/**
 * Offline tests for the code that local model operations share: the model store's repository
 * folders, and the parts of TransformersRuntime that do not need a browser.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import { deleteModel, getRepoFile, listModels, repoModelName, saveModelFile, saveRepoFile } from "../../../src/core/lib/LocalModelStore.mjs";
import { loadErrorMessage, loadModel, parseHubUrl, progressReporter, resolveModel } from "../../../src/core/lib/localai/TransformersRuntime.mjs";

const COMMIT = "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c";

/**
 * An in-memory stand-in for an OPFS folder.
 *
 * @returns {Object}
 */
function fakeDirectory() {
    const children = new Map();
    const get = (name, create, make) => {
        if (!children.has(name)) {
            if (!create) throw Object.assign(new Error("Not found"), { name: "NotFoundError" });
            children.set(name, make());
        }
        return children.get(name);
    };
    return {
        kind: "directory",
        getDirectoryHandle: async (name, { create } = {}) => get(name, create, fakeDirectory),
        getFileHandle: async (name, { create } = {}) => get(name, create, fakeFile),
        removeEntry: async name => children.delete(name),
        entries: () => children.entries()
    };
}

/**
 * An in-memory stand-in for an OPFS file. Like the real one, it exists, empty, before the first
 * write completes.
 *
 * @returns {Object}
 */
function fakeFile() {
    let size = 0, pending = 0;
    return {
        kind: "file",
        getFile: async () => ({ size }),
        createWritable: async () => ({
            write: async data => {
                pending += data.byteLength;
            },
            close: async () => {
                size = pending;
            },
            abort: async () => {}
        })
    };
}

/**
 * Runs a test with an empty model store.
 *
 * @param {function(Object): Promise} test - Called with the OPFS root.
 */
async function withStore(test) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const root = fakeDirectory();
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { storage: { getDirectory: async () => root } } });
    try {
        await test(root);
    } finally {
        if (saved) Object.defineProperty(globalThis, "navigator", saved);
        else delete globalThis.navigator;
    }
}

TestRegister.addApiTests([
    it("Local models: a repository is stored as one model, next to single-file models", () => withStore(async () => {
        await saveModelFile("chat-00001-of-00002.gguf", new ArrayBuffer(5));
        await saveModelFile("chat-00002-of-00002.gguf", new ArrayBuffer(6));
        await saveRepoFile("org/net@27a07b4b", "config.json", new ArrayBuffer(1));
        await saveRepoFile("org/net@27a07b4b", "onnx/model.onnx", new ArrayBuffer(10));
        const models = (await listModels()).map(m => [m.name, m.format, m.size, m.files.length]);
        assert.deepStrictEqual(models, [["chat.gguf", "gguf", 11, 2], ["org/net@27a07b4b", "onnx", 11, 2]]);

        assert.strictEqual((await getRepoFile("org/net@27a07b4b", "onnx/model.onnx")).size, 10);
        assert.strictEqual(await getRepoFile("org/net@27a07b4b", "onnx/other.onnx"), undefined);
        assert.strictEqual(await getRepoFile("org/net", "config.json"), undefined);

        assert.strictEqual(await deleteModel("org/net@27a07b4b"), 2);
        assert.deepStrictEqual((await listModels()).map(m => m.name), ["chat.gguf"]);
    })),

    it("Local models: a file whose download was cut off counts as not stored", () => withStore(async root => {
        const store = await root.getDirectoryHandle("ccc-local-models", { create: true });
        const folder = await store.getDirectoryHandle("org--net", { create: true });
        await folder.getFileHandle("config.json", { create: true });
        assert.strictEqual(await getRepoFile("org/net", "config.json"), undefined);
        assert.deepStrictEqual(await listModels(), []);
    })),

    it("Local models: paths cannot leave the store", () => withStore(async () => {
        await assert.rejects(() => saveRepoFile("org/net", "../../x", new ArrayBuffer(1)), /Invalid model file name/);
    })),

    it("Local models: Hugging Face URLs map to stored files", () => {
        assert.strictEqual(repoModelName("org/net"), "org/net");
        assert.deepStrictEqual(parseHubUrl("https://huggingface.co/org/net/resolve/main/onnx/model.onnx"),
            { model: "org/net", path: "onnx/model.onnx" });
        // Transformers.js adds a version to some cache keys
        assert.deepStrictEqual(parseHubUrl(`https://huggingface.co/org/net/resolve/${COMMIT}/tokenizer_config.json?__transformersjs_cache_version=1`),
            { model: "org/net@27a07b4b", path: "tokenizer_config.json" });
        assert.strictEqual(parseHubUrl("https://example.com/org/net/resolve/main/x"), null);
    }),

    it("Local models: the Model argument takes a listed model or any repository", () => {
        const catalogue = [{ label: "Net", model: "org/net", revision: COMMIT, dtype: "a" }];
        assert.strictEqual(resolveModel(catalogue, "org/net", {}), catalogue[0]);
        assert.strictEqual(resolveModel(catalogue, "Net", {}), catalogue[0]);
        assert.deepStrictEqual(resolveModel(catalogue, " me/mine@v2 ", { dtype: "b" }),
            { label: "me/mine@v2", model: "me/mine", revision: "v2", dtype: "b" });
        assert.throws(() => resolveModel(catalogue, "mine", {}), /'mine' is not a model/);
    }),

    it("Local models: progress covers all files of a model", () => {
        const messages = [];
        const report = progressReporter("Net", m => messages.push(m));
        report({ status: "progress", file: "config.json", loaded: 10, total: 10 });
        report({ status: "progress", file: "a.onnx", loaded: 1048566, total: 2097132 });
        report({ status: "done", file: "a.onnx" });
        report({ status: "progress", file: "a.onnx", loaded: 2097132, total: 2097132 });
        assert.deepStrictEqual(messages, [
            "Loading Net...",
            "Downloading Net (kept for next time): 1.0 MB of 2.0 MB (50%)",
            "Downloading Net (kept for next time): 2.0 MB of 2.0 MB (100%)"
        ]);
    }),

    it("Local models: load errors say what to do", () => {
        assert.match(loadErrorMessage(new Error("Error (429) occurred"), "org/net", "wasm"), /limiting downloads.*bake again/);
        assert.match(loadErrorMessage(new Error("Unauthorized access to file"), "org/net", "wasm"), /no public Hugging Face repository 'org\/net'/);
        assert.strictEqual(loadErrorMessage(new Error("boom"), "org/net", "webgpu"), "Could not load the model 'org/net' on the GPU: boom");
    }),

    it("Local models: outside a browser, loading is refused", () =>
        assert.rejects(() => loadModel({ model: "org/net", dtype: {} }, "test", () => {}), /only run in the CyberChefCloud web app/)),
]);

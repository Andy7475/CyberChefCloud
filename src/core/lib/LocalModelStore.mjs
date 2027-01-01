/**
 * Browser-local model file store, backed by the Origin Private File System (OPFS).
 *
 * OPFS is per-origin storage that works in both the UI thread and Web Workers,
 * handles multi-GB files, and can be written as a stream, so a model never has
 * to sit in memory in one piece while it is downloaded. Files persist across
 * page reloads until deleted (or evicted by the browser under storage pressure,
 * unless persistent storage has been granted).
 *
 * The store holds two kinds of model:
 * - Single-file models (e.g. GGUF): files directly in the store folder. Split GGUF
 *   files (`name-00001-of-00003.gguf`) are grouped into one model.
 * - Repository models (ONNX): one folder per Hugging Face repository, with the
 *   repository's own file layout inside it. `org/name` at revision `main` is kept in
 *   `org--name`, and any other revision in `org--name@<revision>`.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../errors/OperationError.mjs";

const STORE_DIR = "ccc-local-models";
const SHARD_RE = /-(\d{5})-of-(\d{5})(\.[^.]+)$/;

/**
 * Model file extensions and the format each one implies.
 * Only formats with a registered provider can be prompted; the rest can still
 * be stored so that a future provider can use them.
 */
export const MODEL_FORMATS = {
    ".gguf": "gguf",
    ".task": "litert",
    ".litertlm": "litert",
    ".onnx": "onnx",
    ".bin": "binary"
};

/**
 * Returns the format name for a model file name, or "unknown".
 *
 * @param {string} fileName
 * @returns {string}
 */
export function formatForFile(fileName) {
    const lower = fileName.toLowerCase();
    const ext = Object.keys(MODEL_FORMATS).find(e => lower.endsWith(e));
    return ext ? MODEL_FORMATS[ext] : "unknown";
}

/**
 * Returns the model name for a file name (strips the split-GGUF shard suffix).
 *
 * @param {string} fileName
 * @returns {string}
 */
export function modelNameForFile(fileName) {
    return fileName.replace(SHARD_RE, "$3");
}

/**
 * Returns the store's name for a repository model: `org/name`, or `org/name@<revision>`
 * when the revision is not `main`. Commit hashes are shortened to 8 characters.
 *
 * @param {string} repo - Hugging Face repository id.
 * @param {string} [revision]
 * @returns {string}
 */
export function repoModelName(repo, revision = "main") {
    if (revision === "main") return repo;
    return `${repo}@${/^[0-9a-f]{40}$/.test(revision) ? revision.slice(0, 8) : revision}`;
}

/**
 * Returns the folder name for a repository model name. Hugging Face names never contain "--".
 *
 * @param {string} modelName - As returned by repoModelName().
 * @returns {string}
 */
export function folderForModel(modelName) {
    return modelName.replace(/\//g, "--");
}

/**
 * Returns the repository model name for a folder name (the reverse of folderForModel).
 *
 * @param {string} folder
 * @returns {string}
 */
export function modelNameForFolder(folder) {
    return folder.replace(/--/g, "/");
}

/**
 * Rejects file names that could escape the store directory or are empty.
 *
 * @param {string} fileName
 * @returns {string}
 */
function checkFileName(fileName) {
    const name = (fileName || "").trim();
    if (!name || name.includes("/") || name.includes("\\") || name === "." || name === "..") {
        throw new OperationError(`Invalid model file name '${fileName}'. Use a plain file name such as 'gemma-3-1b-it-Q4_K_M.gguf'.`);
    }
    return name;
}

/**
 * Opens (creating if needed) the model directory in OPFS.
 *
 * @returns {Promise<FileSystemDirectoryHandle>}
 */
async function getStoreDir() {
    if (typeof navigator === "undefined" || !navigator.storage || !navigator.storage.getDirectory) {
        throw new OperationError("Local model storage needs a browser with the Origin Private File System (recent Chrome, Edge, Firefox or Safari).");
    }
    const root = await navigator.storage.getDirectory();
    return root.getDirectoryHandle(STORE_DIR, { create: true });
}

/**
 * Opens a file by its path below a directory.
 *
 * @param {FileSystemDirectoryHandle} dir
 * @param {string} path - e.g. "onnx/model.onnx"
 * @param {boolean} [create] - Create the file and its folders if they are missing.
 * @returns {Promise<FileSystemFileHandle>}
 */
async function getFileHandleAt(dir, path, create = false) {
    const parts = path.split("/").map(checkFileName);
    const fileName = parts.pop();
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create });
    return dir.getFileHandle(fileName, { create });
}

/**
 * Lists every file below a directory. Empty files are left out: see getRepoFile.
 *
 * @param {FileSystemDirectoryHandle} dir
 * @param {string} [prefix]
 * @returns {Promise<Object[]>} [{name: path, size}]
 */
async function listFilesIn(dir, prefix = "") {
    const files = [];
    for await (const [name, handle] of dir.entries()) {
        if (handle.kind === "directory") {
            files.push(...await listFilesIn(handle, `${prefix}${name}/`));
        } else if (!name.endsWith(".crswap")) {
            const { size } = await handle.getFile();
            if (size) files.push({ name: `${prefix}${name}`, size });
        }
    }
    return files;
}

/**
 * Lists stored models, grouping split GGUF shards and the files of a repository model.
 *
 * @returns {Promise<Object[]>} [{name, format, size, files: [{name, size}], folder}]
 *     `folder` is set for repository models, and their file names are paths below the store.
 */
export async function listModels() {
    const dir = await getStoreDir();
    const models = new Map();
    for await (const [fileName, handle] of dir.entries()) {
        if (handle.kind === "directory") {
            const files = await listFilesIn(handle, `${fileName}/`);
            // A download that was cut off on its first file leaves a folder with nothing in it
            if (!files.length) continue;
            models.set(fileName, {
                name: modelNameForFolder(fileName),
                format: "onnx",
                size: files.reduce((sum, f) => sum + f.size, 0),
                files,
                folder: fileName
            });
            continue;
        }
        if (fileName.endsWith(".crswap")) continue;
        const file = await handle.getFile();
        const name = modelNameForFile(fileName);
        if (!models.has(name)) {
            models.set(name, { name, format: formatForFile(fileName), size: 0, files: [] });
        }
        const model = models.get(name);
        model.size += file.size;
        model.files.push({ name: fileName, size: file.size });
    }
    const list = [...models.values()];
    list.forEach(m => m.files.sort((a, b) => a.name.localeCompare(b.name)));
    return list.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Writes one single-file model (or one part of a split GGUF) into the store.
 *
 * @param {string} fileName
 * @param {ArrayBuffer|ReadableStream<Uint8Array>} data
 * @param {function(number)} [onProgress] - Called with bytes written so far.
 * @returns {Promise<number>} Bytes written.
 */
export async function saveModelFile(fileName, data, onProgress) {
    return writeFile(checkFileName(fileName), data, onProgress);
}

/**
 * Writes one file of a repository model into the store.
 *
 * @param {string} modelName - As returned by repoModelName().
 * @param {string} path - Path in the repository, e.g. "onnx/model.onnx".
 * @param {ArrayBuffer|ReadableStream<Uint8Array>} data
 * @returns {Promise<number>} Bytes written.
 */
export async function saveRepoFile(modelName, path, data) {
    return writeFile(`${folderForModel(modelName)}/${path}`, data);
}

/**
 * Reads one file of a repository model.
 *
 * The browser creates a file empty and fills it in when the write completes, so an empty file
 * is a download that was cut off (for example by Cancel), and counts as not stored.
 *
 * @param {string} modelName - As returned by repoModelName().
 * @param {string} path
 * @returns {Promise<File|undefined>} undefined if it is not stored.
 */
export async function getRepoFile(modelName, path) {
    const dir = await getStoreDir();
    try {
        const file = await (await getFileHandleAt(dir, `${folderForModel(modelName)}/${path}`)).getFile();
        return file.size ? file : undefined;
    } catch (e) {
        if (e.name === "NotFoundError") return undefined;
        throw e;
    }
}

/**
 * Writes a file at a path below the store folder. The file only appears under its name once
 * it is complete; a failed write removes it.
 *
 * @param {string} path
 * @param {ArrayBuffer|ReadableStream<Uint8Array>} data
 * @param {function(number)} [onProgress] - Called with bytes written so far.
 * @returns {Promise<number>} Bytes written.
 */
async function writeFile(path, data, onProgress) {
    const handle = await getFileHandleAt(await getStoreDir(), path, true);
    const writable = await handle.createWritable();
    let written = 0;
    try {
        if (data instanceof ArrayBuffer) {
            await writable.write(data);
            written = data.byteLength;
        } else {
            const reader = data.getReader();
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                await writable.write(value);
                written += value.byteLength;
                if (onProgress) onProgress(written);
            }
        }
        await writable.close();
    } catch (e) {
        await writable.abort().catch(() => {});
        await removeFile(path).catch(() => {});
        throw e;
    }
    return written;
}

/**
 * Deletes one file at a path below the store folder.
 *
 * @param {string} path
 */
async function removeFile(path) {
    const parts = path.split("/");
    const fileName = parts.pop();
    let dir = await getStoreDir();
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    await dir.removeEntry(fileName);
}

/**
 * Returns the stored files of a model, in shard order, as Blobs.
 *
 * @param {string} modelName - Model name as returned by listModels().
 * @returns {Promise<File[]>}
 */
export async function getModelFiles(modelName) {
    const model = (await listModels()).find(m => m.name === modelName);
    if (!model) {
        throw new OperationError(`No local model named '${modelName}'. Use 'Local LLM Models' to list, import or download models.`);
    }
    const dir = await getStoreDir();
    return Promise.all(model.files.map(async f => (await getFileHandleAt(dir, f.name)).getFile()));
}

/**
 * Deletes every file of a model.
 *
 * @param {string} modelName
 * @returns {Promise<number>} Number of files removed.
 */
export async function deleteModel(modelName) {
    const model = (await listModels()).find(m => m.name === modelName);
    if (!model) throw new OperationError(`No local model named '${modelName}'.`);
    const dir = await getStoreDir();
    if (model.folder) {
        await dir.removeEntry(model.folder, { recursive: true });
    } else {
        for (const f of model.files) await dir.removeEntry(f.name);
    }
    return model.files.length;
}

/**
 * Returns browser storage usage and quota for this origin.
 *
 * @returns {Promise<{usage: number, quota: number, persisted: boolean}>}
 */
export async function storageInfo() {
    if (typeof navigator === "undefined" || !navigator.storage || !navigator.storage.estimate) {
        return { usage: 0, quota: 0, persisted: false };
    }
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    return { usage, quota, persisted };
}

/**
 * Formats a byte count for display.
 *
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) {
        n /= 1024;
        i++;
    }
    return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

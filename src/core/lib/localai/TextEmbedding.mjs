/**
 * Turns text into vectors with a model in the browser, and compares them.
 *
 * Texts with similar meanings get vectors that point in similar directions, so the cosine of the
 * angle between two vectors is a similarity score. Ranking (rankBySimilarity) takes the function
 * that makes the vectors as an argument, so another source of vectors, such as a Google Cloud
 * model, can be used with it.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import { loadModel, resolveModel, sendStatus } from "./TransformersRuntime.mjs";

/**
 * Embedding models offered in the 'Model' argument. Both are Apache-2.0 and use mean pooling.
 * Compared in docs/TextSimilarity.md.
 */
export const EMBEDDING_MODELS = [
    {
        label: "English (MiniLM L6, 23 MB)",
        model: "Xenova/all-MiniLM-L6-v2",
        revision: "751bff37182d3f1213fa05d7196b954e230abad9",
        dtype: { wasm: "q8" }
    },
    {
        label: "Over 50 languages (Multilingual MiniLM L12, 118 MB)",
        model: "Xenova/paraphrase-multilingual-MiniLM-L12-v2",
        revision: "2c4055b12046f11709e9df2c122e59ffbdc2f900",
        dtype: { wasm: "q8" }
    }
];

// Vectors of the model in use, kept between bakes so that a new query does not redo every line
const MAX_CACHED = 20000;
const cache = { model: null, vectors: new Map() };

/**
 * Returns a unit-length vector for each text.
 *
 * Texts go through the model one at a time. Batches are no faster on the CPU, and with these
 * quantised models a text's vector would change slightly with the other texts in its batch.
 *
 * @param {string[]} texts
 * @param {string} modelName - A label from EMBEDDING_MODELS, or a Hugging Face repository.
 * @returns {Promise<Float32Array[]>}
 */
export async function embedTexts(texts, modelName) {
    const spec = resolveModel(EMBEDDING_MODELS, modelName, { dtype: { wasm: "q8" } });
    const key = `${spec.model}@${spec.revision}`;
    if (cache.model !== key) {
        cache.model = key;
        cache.vectors = new Map();
    }

    const missing = [...new Set(texts)].filter(t => !cache.vectors.has(t));
    const fresh = new Map();
    if (missing.length) {
        const { instance } = await loadModel({ ...spec, device: "CPU (WebAssembly)" }, "feature-extraction",
            (transformers, model, options) => transformers.pipeline("feature-extraction", model, options));
        let reported = 0;
        for (let i = 0; i < missing.length; i++) {
            if (Date.now() - reported > 250) {
                reported = Date.now();
                sendStatus(`Comparing text: ${i} of ${missing.length}`);
            }
            const output = await instance(missing[i], { pooling: "mean", normalize: true });
            fresh.set(missing[i], Float32Array.from(output.data));
        }
    }

    const result = texts.map(t => fresh.get(t) || cache.vectors.get(t));
    if (cache.vectors.size + fresh.size > MAX_CACHED) cache.vectors.clear();
    if (fresh.size <= MAX_CACHED) fresh.forEach((vector, text) => cache.vectors.set(text, vector));
    return result;
}

/**
 * Cosine similarity of two vectors: 1 for the same direction, about 0 for unrelated.
 *
 * @param {number[]|Float32Array} a
 * @param {number[]|Float32Array} b
 * @returns {number} 0 if either vector is all zeros.
 */
export function cosineSimilarity(a, b) {
    let dot = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        aa += a[i] * a[i];
        bb += b[i] * b[i];
    }
    return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

/**
 * Scores each text against a query and sorts them, most similar first. Equal scores keep the
 * order of the input.
 *
 * @param {string} query
 * @param {string[]} texts
 * @param {function(string[]): Promise<Array>} embed - Returns one vector per text.
 * @returns {Promise<Object[]>} [{text, score}]
 */
export async function rankBySimilarity(query, texts, embed) {
    const [queryVector, ...vectors] = await embed([query, ...texts].map(t => t.trim()));
    return texts
        .map((text, i) => ({ text, score: cosineSimilarity(queryVector, vectors[i]) }))
        .sort((a, b) => b.score - a.score);
}

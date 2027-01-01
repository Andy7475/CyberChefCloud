/**
 * Tests for comparing and ranking text vectors (src/core/lib/localai/TextEmbedding.mjs).
 * The vectors are made up, because the models only run in a browser.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */
import assert from "assert";
import it from "../assertionHandler.mjs";
import TestRegister from "../../lib/TestRegister.mjs";
import { cosineSimilarity, rankBySimilarity } from "../../../src/core/lib/localai/TextEmbedding.mjs";

const VECTORS = { query: [1, 0], close: [3, 1], far: [0, 2], opposite: [-1, 0], same: [5, 0] };
const embed = async texts => texts.map(t => VECTORS[t]);

TestRegister.addApiTests([
    it("TextEmbedding: cosine similarity ignores vector length", () => {
        assert.strictEqual(cosineSimilarity([1, 0], [5, 0]), 1);
        assert.strictEqual(cosineSimilarity([1, 0], [0, 2]), 0);
        assert.strictEqual(cosineSimilarity([1, 0], [-3, 0]), -1);
        assert.strictEqual(cosineSimilarity([0, 0], [1, 0]), 0);
    }),

    it("TextEmbedding: ranks the most similar text first", async () => {
        const ranked = await rankBySimilarity("query", ["far", "opposite", "close", "same"], embed);
        assert.deepStrictEqual(ranked.map(r => r.text), ["same", "close", "far", "opposite"]);
    }),

    it("TextEmbedding: compares trimmed text but returns it unchanged, in input order when equal", async () => {
        const ranked = await rankBySimilarity(" query ", ["far", "  same", "same\r"], embed);
        assert.deepStrictEqual(ranked.map(r => r.text), ["  same", "same\r", "far"]);
    })
]);

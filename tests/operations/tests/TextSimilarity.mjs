/**
 * Text Similarity operation tests.
 *
 * The models only run in a browser, so these cover the argument checks. Ranking is tested in
 * tests/node/tests/TextEmbedding.mjs and with a real model in tests/browser/TextSimilarity.js.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */
import TestRegister from "../../lib/TestRegister.mjs";

const MODEL = "English (MiniLM L6, 23 MB)";

TestRegister.addTests([
    {
        name: "Text Similarity: needs text to compare with",
        input: "one\ntwo",
        expectedOutput: "Enter the text to compare each line with in 'Compare With'.",
        recipeConfig: [{ op: "Text Similarity", args: [" ", "\\n", MODEL, true, 0, -1] }]
    },
    {
        name: "Text Similarity: needs a delimiter",
        input: "one\ntwo",
        expectedOutput: "Choose a delimiter, or type the text that separates the pieces to compare.",
        recipeConfig: [{ op: "Text Similarity", args: ["pets", "", MODEL, true, 0, -1] }]
    },
    {
        name: "Text Similarity: only empty lines gives no output",
        input: "\n  \n\n",
        expectedOutput: "",
        recipeConfig: [{ op: "Text Similarity", args: ["pets", "\\n", MODEL, true, 0, -1] }]
    },
    {
        name: "Text Similarity: unknown model",
        input: "one\ntwo",
        expectedOutput: "'nonsense' is not a model. Choose one from the list, or enter a Hugging Face repository such as 'Xenova/all-MiniLM-L6-v2'.",
        recipeConfig: [{ op: "Text Similarity", args: ["pets", "\\n", "nonsense", true, 0, -1] }]
    },
    {
        name: "Text Similarity: models need the web app",
        input: "one\ntwo",
        expectedOutput: "Local models only run in the CyberChefCloud web app.",
        recipeConfig: [{ op: "Text Similarity", args: ["pets", "\\n", MODEL, true, 0, -1] }]
    }
]);

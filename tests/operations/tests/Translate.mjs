/**
 * Translate operation tests: argument checks and the messages shown when
 * Google Cloud sign-in or the browser is missing. The translation code itself
 * is covered by tests/node/tests/Translate.mjs.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */
import TestRegister from "../../lib/TestRegister.mjs";

const NOT_SIGNED_IN = "You are not signed in to Google Cloud. Add the 'Authenticate Google Cloud' operation before this one, or set 'Run On' to Local.";

TestRegister.addTests([
    {
        name: "Translate: GCloud without signing in",
        input: "Hello world",
        expectedOutput: NOT_SIGNED_IN,
        recipeConfig: [{ op: "Translate", args: ["GCloud", "en", "es"] }]
    },
    {
        name: "Translate: GCloud without signing in, empty input",
        input: "",
        expectedOutput: NOT_SIGNED_IN,
        recipeConfig: [{ op: "Translate", args: ["GCloud", "en", "es"] }]
    },
    {
        name: "Translate: Local with empty input returns empty output",
        input: "",
        expectedOutput: "",
        recipeConfig: [{ op: "Translate", args: ["Local", "auto", "es"] }]
    },
    {
        name: "Translate: needs a target language",
        input: "Hello world",
        expectedOutput: "Choose a Target Language.",
        recipeConfig: [{ op: "Translate", args: ["Local", "en", ""] }]
    },
    {
        name: "Translate: Local needs the web app",
        input: "Hello world",
        expectedOutput: "This feature needs the browser UI thread (service 'chromeTranslator.canTranslate') and only works in the CyberChefCloud web app.",
        recipeConfig: [{ op: "Translate", args: ["Local", "en", "es"] }]
    },
    {
        name: "Translate: Small models need the web app",
        input: "Hello world",
        expectedOutput: "Local models only run in the CyberChefCloud web app.",
        recipeConfig: [{ op: "Translate", args: ["Local", "en", "es", "Small (15 to 40 MB per language)"] }]
    },
    {
        name: "Translate: Large model refuses a language it does not know",
        input: "Hello world",
        expectedOutput: "The Large translation model does not know the language 'xx'. Check the language code, or set 'Run On' to GCloud.",
        recipeConfig: [{ op: "Translate", args: ["Local", "auto", "xx", "Large (1.3 GB, 100 languages)"] }]
    }
]);

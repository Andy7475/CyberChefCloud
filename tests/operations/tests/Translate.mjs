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
        expectedOutput: "This feature needs the browser UI thread (service 'chromeTranslator.translate') and only works in the CyberChefCloud web app.",
        recipeConfig: [{ op: "Translate", args: ["Local", "en", "es"] }]
    }
]);

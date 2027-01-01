/**
 * End-to-end tests for the Translate operation. Headless Chromium has no
 * language packs, so Chrome's translator is tested with a stub. This still
 * covers the arguments and the worker-to-page messages.
 *
 * The test with real Small models downloads 30 MB, so it only runs with
 * CYBERCHEF_TEST_LOCAL_MODELS=1.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");
require("dotenv").config();

/**
 * Bakes, waits for the output to contain some text and checks it.
 *
 * @param {Browser} browser
 * @param {string} expected
 * @param {number} [timeout]
 * @returns {Promise<void>}
 */
async function bakeAndExpect(browser, expected, timeout = 20000) {
    browser.waitForElementNotVisible("#snackbar-container", 6000);
    browserUtils.bake(browser);
    await browser.waitUntil(async () => {
        const output = await browser.execute(function () {
            return window.app.manager.output.outputEditorView.state.doc.toString();
        });
        return output.includes(expected);
    }, timeout, 250, `Expected the output to include: ${expected}`);
}

module.exports = {

    before: browser => {
        browser
            .resizeWindow(1280, 800)
            .url(browser.launchUrl)
            .useCss()
            .waitForElementNotPresent("#preloader", 30000)
            .click("#auto-bake-label");
    },

    "Translate: GCloud without signing in shows a warning": async browser => {
        browserUtils.loadRecipeConfig(browser, [{ op: "Translate", args: ["GCloud", "en", "es"] }], "Hello");
        await bakeAndExpect(browser, "You are not signed in to Google Cloud.");
    },

    "Translate: Local uses the browser's translator": async browser => {
        browser.execute(function () {
            window.Translator = {
                availability: async () => "available",
                create: async o => ({
                    inputQuota: Infinity,
                    measureInputUsage: async () => 1,
                    translate: async t => `${o.sourceLanguage}>${o.targetLanguage}: ${t}`,
                    destroy: () => {}
                })
            };
        });
        browserUtils.loadRecipeConfig(browser, [{ op: "Translate", args: ["Local", "sv", "en"] }], "Hej");
        await bakeAndExpect(browser, "sv>en: Hej");
        browser.saveScreenshot("tests/browser/output/translate_local.png");
    },

    "Translate: Local uses a Small model when the browser has no translator": async browser => {
        if (!process.env.CYBERCHEF_TEST_LOCAL_MODELS) {
            console.log("Skipping local model test: set CYBERCHEF_TEST_LOCAL_MODELS=1 to run it.");
            return;
        }
        browser.execute(function () {
            delete window.Translator;
        });
        const input = "The train leaves tomorrow.";
        browserUtils.loadRecipeConfig(browser, [{ op: "Translate", args: ["Local", "en", "ro", "Auto"] }], input);
        await bakeAndExpect(browser, "Trenul", 60000);
        // And back again
        browserUtils.loadRecipeConfig(browser, [
            { op: "Translate", args: ["Local", "en", "ro", "Auto"] },
            { op: "Translate", args: ["Local", "ro", "en", "Auto"] }
        ], input);
        await bakeAndExpect(browser, "The train", 60000);
    },

    "Translate: GCloud translates with an access token": async browser => {
        const token = browserUtils.getTestPAT();
        if (!token) {
            console.log("Skipping live API test: No access token available.");
            return;
        }
        browserUtils.loadRecipeConfig(browser, [
            {
                op: "Authenticate Google Cloud",
                args: ["Access Token", { option: "UTF8", string: token }, "cyberchefcloud", "us-central1", { option: "UTF8", string: "" }, false]
            },
            { op: "Translate", args: ["GCloud", "auto", "es"] }
        ], "Good morning, how are you?");
        await bakeAndExpect(browser, "Buenos d");
    },

    after: browser => browser.end()
};

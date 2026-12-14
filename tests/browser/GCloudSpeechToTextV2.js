/**
 * End-to-end tests for GCloud Speech to Text V2 (Chirp 3) via Nightwatch, against the live API.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");
require("dotenv").config();

const GCS_URI = "gs://cyber-chef-cloud-examples/audio/she_achieves_great_results_f55548.mp3";

/**
 * Loads an Authenticate + Speech to Text V2 recipe, bakes it and checks the output.
 *
 * @param {Object} browser
 * @param {string} outputFormat
 * @param {Function} check - (output) => void
 */
function runRecipe(browser, outputFormat, check) {
    const testToken = browserUtils.getTestPAT();
    if (!testToken) {
        console.log("Skipping live API test: No access token available.");
        return;
    }
    browserUtils.loadRecipeConfig(browser, [
        {
            op: "Authenticate Google Cloud",
            args: ["Access Token", { option: "UTF8", string: testToken }, "cyberchefcloud", true]
        },
        {
            op: "GCloud Speech to Text V2",
            args: ["GCS URI (gs://...)", "auto", "chirp_3", "us", true, 0, 0, true, outputFormat,
                   "Return to CyberChef", "", 5]
        }
    ], GCS_URI);
    browser.waitForElementNotVisible("#snackbar-container", 6000);
    browserUtils.bake(browser);
    // Batch recognition of a short file usually finishes in well under a minute
    browser.pause(45000);
    browser.saveScreenshot("tests/browser/output/speech_to_text_v2.png");
    browser.execute(function () {
        return window.app.manager.output.outputEditorView.state.doc.toString();
    }, [], function ({ value }) {
        check(value);
    });
}

module.exports = {
    before: browser => {
        browser
            .resizeWindow(1280, 800)
            .url(browser.launchUrl)
            .useCss()
            .waitForElementNotPresent("#preloader", 10000)
            .click("#auto-bake-label");
    },

    "GCloud Speech to Text V2: Chirp 3 speaker transcript from GCS": function (browser) {
        runRecipe(browser, "Speaker transcript", value => {
            browser.assert.ok(value.toLowerCase().includes("achieves great results"), `Expected transcript, got: ${value}`);
            browser.assert.ok(/^\[\d\d:\d\d\]/.test(value), `Expected a timestamped line, got: ${value}`);
        });
    },

    "GCloud Speech to Text V2: JSON segments": function (browser) {
        runRecipe(browser, "JSON (segments)", value => {
            let json = null;
            try {
                json = JSON.parse(value);
            } catch (e) {
                /* reported below */
            }
            browser.assert.ok(json && Array.isArray(json.segments) && json.segments.length > 0, `Expected JSON segments, got: ${value}`);
        });
    },

    after: browser => browser.end()
};

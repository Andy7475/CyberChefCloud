/**
 * End-to-end tests for Speech to Text via Nightwatch.
 *
 * The test that runs a real Whisper model downloads 41 MB from Hugging Face, which can refuse
 * busy networks such as CI, so it only runs with CYBERCHEF_TEST_LOCAL_MODELS=1.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");

const AUDIO_URL = "https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/jfk.wav";

/**
 * Builds the recipe.
 *
 * @param {string} runOn
 * @returns {Object[]}
 */
function recipe(runOn) {
    return [{
        op: "Speech to Text",
        args: [runOn, "Text", "onnx-community/whisper-tiny", "Detect", "Transcribe", "CPU (WebAssembly)", "auto", "chirp_3", "us", false]
    }];
}

/**
 * Waits until the output contains some text.
 *
 * @param {Browser} browser
 * @param {string} text
 * @param {number} ms
 */
function waitForOutput(browser, text, ms) {
    browser.waitUntil(async function () {
        const output = await browser.execute(function () {
            return window.app.manager.output.outputEditorView.state.doc.toString();
        });
        return output.includes(text);
    }, ms, 500, `Output contains "${text}"`);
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

    "Speech to Text: shows the arguments of the chosen place only": browser => {
        browserUtils.loadRecipeConfig(browser, recipe("Local"), "not audio");
        browser.expect.element("#rec-list [arg-name='Local Model']").to.be.visible;
        browser.expect.element("#rec-list [arg-name='GCloud Model']").to.not.be.visible;
        browserUtils.loadRecipeConfig(browser, recipe("GCloud"), "not audio");
        browser.expect.element("#rec-list [arg-name='Local Model']").to.not.be.visible;
        browser.expect.element("#rec-list [arg-name='GCloud Model']").to.be.visible;
    },

    "Speech to Text: GCloud without signing in says so": browser => {
        browserUtils.bake(browser);
        waitForOutput(browser, "You are not signed in to Google Cloud", 10000);
    },

    "Speech to Text: input that is not audio is refused": browser => {
        browserUtils.loadRecipeConfig(browser, recipe("Local"), "not audio");
        browserUtils.bake(browser);
        waitForOutput(browser, "could not read the input as audio", 10000);
    },

    "Speech to Text: transcribes with a real local model": browser => {
        if (!process.env.CYBERCHEF_TEST_LOCAL_MODELS) {
            console.log("Skipping local model test: set CYBERCHEF_TEST_LOCAL_MODELS=1 to run it.");
            return;
        }
        browserUtils.loadRecipeConfig(browser, recipe("Local"), "");
        browser.executeAsync(function (url, done) {
            fetch(url).then(r => r.blob()).then(blob => {
                window.app.manager.input.loadUIFiles([new File([blob], "jfk.wav", { type: "audio/wav" })]);
                setTimeout(done, 2000);
            });
        }, [AUDIO_URL]);
        browserUtils.bake(browser);
        waitForOutput(browser, "ask what you can do for your country", 120000);
    },

    after: browser => {
        browser.end();
    }
};

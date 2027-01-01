/**
 * End-to-end test for Remove Image Background with a real model.
 *
 * It downloads a 26 MB model from Hugging Face, so it only runs when asked to:
 *   CYBERCHEF_TEST_LOCAL_MODELS=1 npx nightwatch tests/browser/RemoveImageBackground.js
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");

const MODEL = "MODNet (portraits, 26 MB)";

/**
 * Makes an image in the recipe's first steps, so that the test needs no photo: the QR code is
 * only a valid image for the model to work on, and its cut-out is not meaningful.
 *
 * @param {Object} browser
 * @param {string} output - Value of the Output argument.
 */
function load(browser, output) {
    browserUtils.loadRecipe(browser, ["Generate QR Code", "Remove Image Background"], "background", [
        ["PNG", 5, 4, "Medium"],
        [MODEL, output, "CPU (WebAssembly)"]
    ]);
}

/**
 * Bakes, then checks the output image's size and opacity in the page.
 *
 * @param {Object} browser
 * @param {function(Object)} check - Called with {width, height, transparent, pixels}.
 */
function bakeAndMeasure(browser, check) {
    browser.click("#bake");
    browser.waitForElementPresent("#output-html img", 120000);
    browser.executeAsync(function (done) {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0);
            const { data } = ctx.getImageData(0, 0, img.width, img.height);
            let transparent = 0;
            for (let i = 3; i < data.length; i += 4) if (data[i] < 255) transparent++;
            done({ width: img.width, height: img.height, transparent, pixels: data.length / 4 });
        };
        img.src = document.querySelector("#output-html img").src;
    }, [], ({ value }) => check(value));
}

module.exports = {
    "@disabled": !process.env.CYBERCHEF_TEST_LOCAL_MODELS,

    before: browser => {
        browser
            .resizeWindow(1280, 800)
            .url(browser.launchUrl)
            .useCss()
            .waitForElementNotPresent("#preloader", 20000)
            .click("#auto-bake-label");
    },

    "Remove Image Background: the background becomes transparent": browser => {
        load(browser, "Transparent image");
        bakeAndMeasure(browser, result => {
            browser.assert.equal(result.width, result.height, "the image keeps its shape");
            browser.assert.ok(result.transparent > 0, `${result.transparent} of ${result.pixels} pixels are see-through`);
        });
    },

    "Remove Image Background: the mask is opaque": browser => {
        load(browser, "Mask");
        bakeAndMeasure(browser, result => {
            browser.assert.equal(result.transparent, 0, "no pixel of the mask is see-through");
        });
    },

    after: browser => {
        browser.end();
    }
};

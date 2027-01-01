/**
 * End-to-end tests for Remove Image Background.
 *
 * The tests with the model download 26 MB from Hugging Face, so they only run when asked to:
 *   CYBERCHEF_TEST_LOCAL_MODELS=1 npx nightwatch tests/browser/RemoveImageBackground.js
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");

const MODEL = "MODNet (portraits, 26 MB)";

/** A 360 x 450 photo of a person against a plain wall, from the Transformers.js examples. */
const PHOTO_URL = "https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/portrait-of-woman_small.jpg";

/**
 * Loads the recipe with the photo as the input, bakes, then reads the output image's pixels.
 *
 * @param {Object} browser
 * @param {string} output - Value of the Output argument.
 * @param {function(Object)} check - Called with the image's width and height, and the RGBA values
 *     of a pixel in the top left corner (wall) and one in the middle (face).
 */
function removeBackground(browser, output, check) {
    browserUtils.loadRecipe(browser, "Remove Image Background", "", [MODEL, output, "CPU (WebAssembly)"]);
    browser.executeAsync(function (url, done) {
        fetch(url).then(r => r.blob()).then(blob => {
            window.app.manager.input.loadUIFiles([new File([blob], "photo.jpg", { type: "image/jpeg" })]);
            setTimeout(done, 2000);
        });
    }, [PHOTO_URL]);
    // browserUtils.bake only allows 5 seconds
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
            const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
            done({
                width: img.width,
                height: img.height,
                wall: pixel(5, 5),
                face: pixel(img.width / 2, img.height / 2)
            });
        };
        img.src = document.querySelector("#output-html img").src;
    }, [], ({ value }) => check(value));
}

/** Whether to run the tests that download a model. CI does not: Hugging Face limits shared networks. */
const REAL_MODEL = !!process.env.CYBERCHEF_TEST_LOCAL_MODELS;

module.exports = {

    before: browser => {
        browser
            .resizeWindow(1280, 800)
            .url(browser.launchUrl)
            .useCss()
            .waitForElementNotPresent("#preloader", 20000)
            .click("#auto-bake-label");
    },

    "Remove Image Background: input that is not an image is refused": browser => {
        browserUtils.loadRecipe(browser, "Remove Image Background", "not an image", [MODEL, "Mask", "CPU (WebAssembly)"]);
        browserUtils.bake(browser);
        browser.expect.element("#output-text .cm-content").text.to.contain("The input is not an image").before(10000);
    },

    "Remove Image Background: the background becomes transparent": browser => {
        if (!REAL_MODEL) {
            console.log("Skipping local model tests: set CYBERCHEF_TEST_LOCAL_MODELS=1 to run them.");
            return;
        }
        removeBackground(browser, "Transparent image", result => {
            browser.assert.deepStrictEqual([result.width, result.height], [360, 450], "the image keeps its size");
            browser.assert.deepStrictEqual(result.wall, [0, 0, 0, 0], "the wall is removed");
            browser.assert.ok(result.face[3] > 250, "the face is kept");
        });
    },

    "Remove Image Background: the mask is opaque": browser => {
        if (!REAL_MODEL) return;
        removeBackground(browser, "Mask", result => {
            browser.assert.deepStrictEqual(result.wall, [0, 0, 0, 255], "the wall is black");
            browser.assert.ok(result.face[0] > 250, "the face is white");
        });
    },

    after: browser => {
        browser.end();
    }
};

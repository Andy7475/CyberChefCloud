/**
 * End-to-end tests for the 3D model operations via Nightwatch.
 * These run offline: they check that the viewer loads and draws a model in the output pane,
 * and that clicking two points measures the distance between them.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");

/** A 40 x 30 x 20 mm box. */
const BOX_OBJ = `o box
v 0 0 0
v 40 0 0
v 40 30 0
v 0 30 0
v 0 0 20
v 40 0 20
v 40 30 20
v 0 30 20
f 1 4 3 2
f 5 6 7 8
f 1 2 6 5
f 2 3 7 6
f 3 4 8 7
f 4 1 5 8
`;

/**
 * Clicks the viewer at the place where a point of the model is drawn.
 *
 * @param {Object} browser
 * @param {number[]} point - In millimetres
 */
function clickModel(browser, point) {
    browser.execute(function (point) {
        const viewer = document.getElementById("model3d-viewer").model3DViewer;
        const canvas = viewer.renderer.domElement, rect = canvas.getBoundingClientRect();
        const [x, y] = viewer.toScreen(viewer.centre.clone().fromArray(point));
        const options = { clientX: rect.left + x, clientY: rect.top + y, isPrimary: true, button: 0, pointerId: 1, bubbles: true };
        // OrbitControls captures the pointer, which fails for made-up events
        canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
        canvas.dispatchEvent(new PointerEvent("pointerdown", options));
        canvas.dispatchEvent(new PointerEvent("pointerup", options));
    }, [point]);
}

/**
 * Waits for the viewer, then runs the checks. Some headless browsers have no WebGL; there,
 * checks that the viewer says so instead.
 *
 * @param {Object} browser
 * @param {function} checks
 */
function withViewer(browser, checks) {
    browser.waitForElementPresent("#model3d-viewer", 10000);
    browser.execute(function () {
        return !!document.createElement("canvas").getContext("webgl2");
    }, [], function ({ value }) {
        if (value) {
            browser.waitForElementPresent("#model3d-viewer canvas", 10000);
            checks();
        } else {
            browser.expect.element("#model3d-viewer").text.to.contain("could not start WebGL").before(10000);
        }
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

    "View 3D Model: shows the size and triangle count": function (browser) {
        browserUtils.loadRecipeConfig(browser, [{ op: "View 3D Model", args: [] }], BOX_OBJ);
        browserUtils.bake(browser);
        withViewer(browser, () => {
            browser.expect.element("#model3d-viewer .m3d-status").text.to.contain("40 × 30 × 20 mm");
            browser.expect.element("#model3d-viewer .m3d-status").text.to.contain("12 triangles");
        });
    },

    "View 3D Model: measures between two corners": function (browser) {
        withViewer(browser, () => {
            browser.click("xpath", "//div[@id='model3d-viewer']//button[text()='Top']");
            browser.click("xpath", "//div[@id='model3d-viewer']//button[text()='Measure']");
            // A little inside the corners, to check that the exact corners are used
            clickModel(browser, [0.3, 0.3, 20]);
            clickModel(browser, [39.7, 29.7, 20]);
            browser.expect.element("#model3d-viewer .m3d-label").text.to.equal("50 mm");
            browser.expect.element("#model3d-viewer .m3d-status").text.to.contain("X 40, Y 30, Z 0");
        });
    },

    "Transform and convert: the result is shown": function (browser) {
        browserUtils.loadRecipeConfig(browser, [
            { op: "Transform 3D Model", args: ["Longest side in mm", 100, "All (keep proportions)", 0, 0, 0, "None", "Centre on the print bed"] },
            { op: "Convert 3D Model", args: ["3MF"] }
        ], BOX_OBJ);
        browserUtils.bake(browser);
        withViewer(browser, () => {
            browser.expect.element("#model3d-viewer .m3d-status").text.to.contain("100 × 75 × 50 mm");
        });
    },

    after: browser => {
        browser.end();
    }
};

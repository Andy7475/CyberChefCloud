/**
 * End-to-end tests for the measuring tools on `Show on map` and `GCloud Show on Map` (with
 * OpenStreetMap) via Nightwatch. They need internet access for Leaflet, but no credentials.
 * Google Maps needs an API key, so it is checked by hand. See docs/MapMeasuring.md.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");

const STATUS = "#output-html .map-measure-status";
/** Metres to a screen pixel in the middle of the maps below: latitude 51.5, zoom level 13. */
const PIXEL = 156543.03 * Math.cos(51.5 * Math.PI / 180) / Math.pow(2, 13);

/**
 * Presses one of the buttons on the map.
 *
 * @param {Object} browser
 * @param {string} name
 */
function press(browser, name) {
    browser.click("xpath", `//*[@id='output-html']//*[@class='map-measure-bar']/button[text()='${name}']`);
}

/**
 * Clicks the map at places given in pixels from its middle, right and down.
 *
 * @param {Object} browser
 * @param {number[][]} places
 */
function clickMap(browser, places) {
    browser.execute(function (places) {
        const map = document.querySelector("#output-html .leaflet-container"), rect = map.getBoundingClientRect();
        for (const [x, y] of places) {
            const clientX = Math.round(rect.left + rect.width / 2) + x, clientY = Math.round(rect.top + rect.height / 2) + y;
            for (const type of ["mousedown", "mouseup", "click"]) {
                document.elementFromPoint(clientX, clientY).dispatchEvent(new MouseEvent(type, { clientX, clientY, bubbles: true }));
            }
        }
    }, [places]);
}

/**
 * Checks the first number in the result, to within 3%, as clicks are on whole pixels.
 *
 * @param {Object} browser
 * @param {number} expected
 */
function expectResult(browser, expected) {
    browser.getText(STATUS + " strong", ({ value }) => {
        const actual = parseFloat(value.replace(/,/g, ""));
        browser.assert.ok(Math.abs(actual / expected - 1) < 0.03, `${value} is about ${expected}`);
    });
}

module.exports = {

    before: browser => {
        browser
            .resizeWindow(1280, 1200) // Tall enough for all the places clicked below
            .url(browser.launchUrl)
            .useCss()
            .waitForElementNotPresent("#preloader", 10000)
            .click("#auto-bake-label");
    },

    "Show on map: distance, starting at the pin": function (browser) {
        browserUtils.loadRecipeConfig(browser, [{ op: "Show on map", args: [13, "Auto", "Auto"] }], "51.5, -0.12");
        browserUtils.bake(browser);
        browser.waitForElementVisible("#output-html .map-measure", 15000);
        browser.expect.element(STATUS).to.not.be.visible;

        press(browser, "Distance");
        browser.expect.element(STATUS).text.to.contain("Click the first point");
        browser.waitForElementNotPresent("#output-html .leaflet-popup", 2000); // It fades out
        // The top of the pin, which counts as the place it points at
        clickMap(browser, [[4, -30], [100, 0]]);
        expectResult(browser, 100 * PIXEL / 1000);
        browser.expect.element(STATUS).text.to.contain("bearing 9"); // About 90°
        clickMap(browser, [[100, 100], [100, 100]]); // A double click adds one point
        expectResult(browser, 200 * PIXEL / 1000);
        press(browser, "Undo");
        expectResult(browser, 100 * PIXEL / 1000);
    },

    "Show on map: angle": function (browser) {
        press(browser, "Angle");
        clickMap(browser, [[100, 0], [0, 0], [100, 100]]);
        expectResult(browser, 45);
        clickMap(browser, [[50, 50]]); // Starts the next one
        browser.expect.element(STATUS).text.to.contain("Click the corner");
    },

    "Show on map: area": function (browser) {
        press(browser, "Area");
        clickMap(browser, [[-100, 20], [100, 20], [100, 120], [-100, 120]]);
        expectResult(browser, 200 * 100 * PIXEL * PIXEL / 1e6);
        press(browser, "Clear");
        clickMap(browser, [[-100, 20], [100, 120], [100, 20], [-100, 120]]);
        browser.expect.element(STATUS).text.to.contain("crosses itself");
        press(browser, "Area");
        browser.expect.element(STATUS).to.not.be.visible;
    },

    "GCloud Show on Map: distance between two pins": function (browser) {
        browserUtils.loadRecipeConfig(browser, [{ op: "GCloud Show on Map", args: ["OpenStreetMap", 13] }],
            JSON.stringify([{ lat: 51.50073, lng: -0.12463, label: "Big Ben" }, { lat: 51.50771, lng: -0.12797, label: "Nelson's Column" }]));
        browserUtils.bake(browser);
        browser.waitForElementVisible("#output-html .map-measure", 15000);
        press(browser, "Distance");
        browser.expect.element(STATUS).to.be.visible;
        browser.execute(function () {
            for (const pin of document.querySelectorAll("#output-html .leaflet-marker-icon")) {
                const rect = pin.getBoundingClientRect(), clientX = rect.left + 12, clientY = rect.top + 15;
                document.elementFromPoint(clientX, clientY).dispatchEvent(new MouseEvent("click", { clientX, clientY, bubbles: true }));
            }
        });
        browser.expect.element(STATUS + " strong").text.to.equal("810.5 m (2,659 ft)");
        browser.expect.element("#output-html .leaflet-popup").to.not.be.present;
        press(browser, "Distance");
        browser.click("#output-html .leaflet-marker-icon");
        browser.expect.element("#output-html .leaflet-popup").to.be.present.before(2000);
    },

    after: browser => {
        browser.end();
    }
};

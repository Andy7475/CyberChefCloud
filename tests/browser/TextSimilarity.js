/**
 * End-to-end test for Text Similarity via Nightwatch, with the real models.
 * It downloads them from Hugging Face (about 140 MB), so it only runs when
 * CYBERCHEF_TEST_LOCAL_MODELS=1 is set.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const browserUtils = require("./browserUtils.js");

const ENGLISH = "English (MiniLM L6, 23 MB)";
const MULTILINGUAL = "Over 50 languages (Multilingual MiniLM L12, 118 MB)";
const LINES = [
    "Invoice 4471 is overdue, please pay within 7 days",
    "The cat slept all afternoon on the warm windowsill",
    "Disk usage has reached 95 percent on /var",
    "",
    "Die Rechnung ist noch nicht bezahlt"
];

/**
 * Bakes Text Similarity and checks the output.
 *
 * @param {Object} browser
 * @param {string} input
 * @param {Array} args
 * @param {function(string)} check
 */
function rank(browser, input, args, check) {
    browserUtils.loadRecipeConfig(browser, [{ op: "Text Similarity", args }], input);
    // The loader appears only after a delay, so wait in the page for a bake with a new id to finish
    browser.timeouts("script", 120000);
    browser.executeAsync(function (done) {
        const output = () => Object.values(window.app.manager.output.outputs)[0];
        const lastBake = output().bakeId;
        document.querySelector("#bake").click();
        const timer = setInterval(() => {
            const { bakeId, status } = output();
            // The status changes before the output pane shows the result, so wait for the text too
            const text = window.app.manager.output.outputEditorView.state.doc.toString();
            if (bakeId === lastBake || (status !== "baked" && status !== "error") || !text) return;
            clearInterval(timer);
            done(text);
        }, 100);
    }, [], ({ value }) => check(value));
}

module.exports = {

    "@disabled": process.env.CYBERCHEF_TEST_LOCAL_MODELS !== "1",

    before: browser => {
        browser
            .resizeWindow(1280, 800)
            .url(browser.launchUrl)
            .useCss()
            .waitForElementNotPresent("#preloader", 10000)
            .click("#auto-bake-label");
    },

    "Ranks lines by meaning, with scores": browser => {
        rank(browser, LINES.join("\n"), ["pets", "\\n", ENGLISH, true, 0, -1], value => {
            const rows = value.split("\n").map(row => row.split("\t"));
            browser.assert.equal(rows.length, 4, `The empty line is left out of: ${value}`);
            browser.assert.equal(rows[0][1], LINES[1]);
            browser.assert.ok(rows.every((r, i) => !i || Number(rows[i - 1][0]) >= Number(r[0])), "Scores go down");
        });
    },

    "Uses another delimiter and limits the results": browser => {
        rank(browser, "a red apple;the train to Leeds;a football match", ["rail travel", ";", ENGLISH, false, 1, -1], value => {
            browser.assert.equal(value, "the train to Leeds");
        });
    },

    "Matches across languages": browser => {
        rank(browser, LINES.join("\n"), ["unpaid bill", "\\n", MULTILINGUAL, false, 1, -1], value => {
            browser.assert.equal(value, LINES[4]);
        });
    },

    after: browser => {
        browser.end();
    }
};

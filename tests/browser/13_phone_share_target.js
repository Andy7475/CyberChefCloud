/**
 * Tests for shared input (issue #23): a Web Share Target POST (as Android's Share menu sends)
 * goes through the service worker into the input, the stored copy is deleted, and the recipe
 * picker runs a saved recipe. Runs against a production build (`npx grunt prod`) on its own
 * port; skips when there is no build.
 * Design: docs/MobileUI.md
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

const utils = require("./browserUtils.js");

const server = utils.prodBuildServer(8098);

/**
 * Reads the output as text.
 *
 * @param {Browser} browser
 * @param {Function} callback
 */
function readOutput(browser, callback) {
    browser.execute(function () {
        return window.app.manager.output.outputEditorView.state.doc.toString();
    }, [], ({value}) => callback(value));
}

/**
 * Waits up to 10 seconds for the output to be as expected, then checks it.
 *
 * @param {Browser} browser
 * @param {string} expected
 * @param {string} message
 */
function expectOutput(browser, expected, message) {
    browser.executeAsync(function (expected, done) {
        const start = Date.now();
        (function check() {
            const out = window.app.manager.output.outputEditorView.state.doc.toString();
            if (out === expected || Date.now() - start > 10000) done();
            else setTimeout(check, 100);
        })();
    }, [expected]);
    readOutput(browser, out => browser.assert.strictEqual(out, expected, message));
}

module.exports = {

    before: async () => {
        if (server.available) await server.start();
    },

    "Setup: phone layout, service worker in control, a saved recipe": browser => {
        if (!server.available) {
            browser.assert.ok(true, "Skipped: no production build in build/prod (run `npx grunt prod`)");
            return;
        }
        browser
            .resizeWindow(390, 844)
            .url(server.origin)
            .waitForElementNotPresent("#preloader", 30000);
        browser.executeAsync(function (done) {
            localStorage.savedRecipes = JSON.stringify([
                // As saved: Authenticate Google Cloud with its credentials removed
                {id: 2, name: "Signed in", recipe: JSON.stringify([
                    {op: "Authenticate Google Cloud", args: ["Access Token", {option: "Latin1", string: ""}, "my-project", "us-central1", {option: "Latin1", string: ""}, true]},
                    {op: "To Hex", args: ["Space", 0]}
                ])},
                {id: 1, name: "Shout", recipe: "[{\"op\":\"To Upper case\",\"args\":[\"All\"]}]"}
            ]);
            localStorage.recipeId = 1;
            navigator.serviceWorker.ready.then(() => done());
        });
        utils.setPhoneLayout(browser);
        browser.refresh().waitForElementNotPresent("#preloader", 30000);
        browser.execute(function () {
            return Boolean(navigator.serviceWorker.controller);
        }, [], ({value}) => browser.assert.strictEqual(value, true, "the page is controlled by the service worker"));
    },

    "The manifest declares the share target": browser => {
        if (!server.available) return;
        browser.executeAsync(function (done) {
            fetch("manifest.webmanifest").then(r => r.json()).then(m => done(m.share_target));
        }, [], ({value}) => {
            browser.assert.strictEqual(value.action, "./share-target");
            browser.assert.strictEqual(value.method, "POST");
            browser.assert.strictEqual(value.enctype, "multipart/form-data");
            browser.assert.deepStrictEqual(value.params.files[0].accept, ["image/*", "audio/*", "application/pdf", "text/*"]);
        });
    },

    "Shared text and a file arrive in the input and the recipe picker opens": browser => {
        if (!server.available) return;
        // What Android sends: a multipart POST to the share action
        browser.execute(function () {
            const form = document.createElement("form");
            form.method = "POST";
            form.action = "share-target";
            form.enctype = "multipart/form-data";
            const add = (name, value) => {
                const input = document.createElement("input");
                input.type = "hidden";
                input.name = name;
                input.value = value;
                form.appendChild(input);
            };
            add("title", "A note");
            add("text", "hello shared https://example.com/x");
            add("url", "https://example.com/x");
            const file = document.createElement("input");
            file.type = "file";
            file.name = "files";
            const dt = new DataTransfer();
            dt.items.add(new File(["file body"], "note.txt", {type: "text/plain"}));
            file.files = dt.files;
            form.appendChild(file);
            document.body.appendChild(form);
            form.submit();
        });
        browser
            .pause(1000)
            .waitForElementNotPresent("#preloader", 30000)
            .waitForElementVisible("#phone-share-sheet", 15000);

        browser.expect.element("#phone-share-summary").text.to.equal("Received text and note.txt.");
        browser.expect.element("#phone-share-list li:first-child .phone-pick-name").text.to.equal("Current recipe");
        browser.expect.element("#phone-share-list li:nth-child(2) .phone-pick-name").text.to.equal("Shout");
        browser.expect.element("#phone-input-position").text.to.equal("2 / 2");
        browser.url(({value}) => browser.assert.ok(!value.includes("share="), "the share id is removed from the URL"));
        browser.executeAsync(function (done) {
            caches.has("ccc-shared-input").then(done);
        }, [], ({value}) => browser.assert.strictEqual(value, false, "the stored share is deleted"));
    },

    "Choosing a saved recipe runs it on the shared input": browser => {
        if (!server.available) return;
        // As on a slow phone: Auto Bake, set off by loading the recipe, used to cancel the bake of
        // every input if that had not finished yet, and only the input on screen was baked
        browser.execute(function () {
            const worker = window.app.manager.worker, queueInput = worker.queueInput;
            worker.queueInput = function (data) {
                setTimeout(() => queueInput.call(this, data), 300);
            };
        });
        browser
            .click("#phone-share-list .phone-pick[data-id='1']")
            .waitForElementNotVisible("#phone-share-sheet", 5000);
        expectOutput(browser, "FILE BODY", "the file input is baked");

        browser.click("#phone-input-prev");
        browser.expect.element("#phone-input-position").text.to.equal("1 / 2");
        expectOutput(browser, "A NOTE\nHELLO SHARED HTTPS://EXAMPLE.COM/X",
            "the text input (title and text, the URL not repeated) is baked");
    },

    "A shared file runs with a saved recipe that turns Auto Bake off": browser => {
        if (!server.available) return;
        // Google Photos shares only a file. Authenticate Google Cloud turns Auto Bake off when
        // the recipe loads, which used to cancel the bake started by the picker and leave the
        // Bake button on Cancel with no output.
        browser.execute(function () {
            const form = document.createElement("form");
            form.method = "POST";
            form.action = "share-target";
            form.enctype = "multipart/form-data";
            const file = document.createElement("input");
            file.type = "file";
            file.name = "files";
            const dt = new DataTransfer();
            dt.items.add(new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "PXL_photo.jpg", {type: "image/jpeg"}));
            file.files = dt.files;
            form.appendChild(file);
            document.body.appendChild(form);
            form.submit();
        });
        browser
            .pause(1000)
            .waitForElementNotPresent("#preloader", 30000)
            .waitForElementVisible("#phone-share-sheet", 15000);
        browser.expect.element("#phone-share-summary").text.to.equal("Received PXL_photo.jpg.");
        browser
            .click("#phone-share-list .phone-pick[data-id='2']")
            .waitForElementNotVisible("#phone-share-sheet", 5000);
        browser.executeAsync(function (done) {
            const start = Date.now();
            (function check() {
                const out = window.app.manager.output.outputEditorView.state.doc.toString();
                const bake = document.getElementById("bake").textContent.trim();
                if ((bake.includes("Bake") && out.includes("credentials")) || Date.now() - start > 15000) {
                    done({bake, out, inputLength: window.app.manager.input.inputEditorView.state.doc.length});
                } else {
                    setTimeout(check, 200);
                }
            })();
        }, [], ({value}) => {
            browser.assert.ok(value.bake.includes("Bake"), "the bake finished (the Bake button is not stuck on Cancel)");
            browser.assert.ok(value.out.includes("Please provide Google Cloud credentials"), "the recipe ran on the shared file");
            browser.assert.strictEqual(value.inputLength, 4, "the shared file is in the input");
        });
    },

    after: async browser => {
        if (server.available) {
            utils.clearServiceWorkers(browser);
            browser.execute(function () {
                localStorage.clear();
            });
            browser.perform(() => server.stop());
        } else {
            await server.stop();
        }
        browser.end();
    }
};

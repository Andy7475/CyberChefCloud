/**
 * Offline tests for the "Run On" argument (Local or GCloud) and how AI Agent sees it.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import { runOnArg, checkRunOn } from "../../../src/core/lib/RunLocation.mjs";
import { setGcpCredentials, getGcpCredentials } from "../../../src/core/lib/GoogleCloud.mjs";
import AIAgent from "../../../src/core/operations/AIAgent.mjs";

/**
 * Runs checkRunOn with the given credentials, then restores the previous ones.
 *
 * @param {string} runOn
 * @param {Object|null} creds
 */
function checkWith(runOn, creds) {
    const saved = getGcpCredentials();
    setGcpCredentials(creds);
    try {
        checkRunOn(runOn);
    } finally {
        setGcpCredentials(saved);
    }
}

TestRegister.addApiTests([
    it("Run On: each choice shows its own arguments and hides the other's", () => {
        assert.deepStrictEqual(runOnArg({local: [2], gcloud: [3, 4]}).value, [
            {name: "Local", on: [2], off: [3, 4]},
            {name: "GCloud", on: [3, 4], off: [2]}
        ]);
    }),

    it("Run On: Local needs no credentials", () => checkWith("Local", null)),

    it("Run On: GCloud without credentials is refused", () => {
        assert.throws(() => checkWith("GCloud", null), /You are not signed in to Google Cloud/);
        assert.throws(() => checkWith("GCloud", {authType: "Access Token", authString: ""}), /You are not signed in/);
    }),

    it("Run On: GCloud with credentials is accepted", () => checkWith("GCloud", {authType: "Access Token", authString: "tok"})),

    it("Run On: unknown value is refused", () => {
        assert.throws(() => checkWith("Elsewhere", null), /must be Local or GCloud/);
    }),

    it("Run On: AI Agent is offered both choices and uses the first by default", async () => {
        let seen;
        /** Minimal operation with a Run On argument */
        class Fake {
            /** Sets up the operation */
            constructor() {
                Object.assign(this, {name: "Fake", description: "", inputType: "string", outputType: "string", args: [runOnArg()]});
            }
            /**
             * @param {string} input
             * @param {Object[]} args
             * @returns {string}
             */
            run(input, args) {
                seen = args[0];
                return input;
            }
        }
        const agent = new AIAgent();
        assert.deepStrictEqual(agent._buildFunctionDeclaration(new Fake()).parameters.properties["Run On"].enum, ["Local", "GCloud"]);
        const bytes = new TextEncoder().encode("x").buffer;
        await agent._executeTool("Fake", {}, bytes, "x", {Fake});
        assert.strictEqual(seen, "Local");
        await agent._executeTool("Fake", {"Run On": "gcloud"}, bytes, "x", {Fake});
        assert.strictEqual(seen, "GCloud");
    })
]);

/**
 * The "Run On" argument, shared by operations that can do the same job either in
 * the user's browser or with a Google Cloud API (for example 'Translate').
 * See docs/LocalOrGCloudOperations.md.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../errors/OperationError.mjs";
import { getGcpCredentials } from "./GoogleCloud.mjs";

export const RUN_LOCAL = "Local";
export const RUN_GCLOUD = "GCloud";

/**
 * Builds the "Run On" argument. Make it the operation's first argument.
 * Arguments that only one choice uses are hidden while the other is selected;
 * list them by their position in the operation's args (0 is "Run On" itself).
 *
 * @param {Object} [only]
 * @param {number[]} [only.local] - Positions of arguments used only by Local.
 * @param {number[]} [only.gcloud] - Positions of arguments used only by GCloud.
 * @returns {Object} An argument definition for this.args
 */
export function runOnArg({ local = [], gcloud = [] } = {}) {
    return {
        "name": "Run On",
        "type": "argSelector",
        "value": [
            { name: RUN_LOCAL, on: local, off: gcloud },
            { name: RUN_GCLOUD, on: gcloud, off: local }
        ]
    };
}

/**
 * Checks that the chosen place can be used. Call it at the start of run(), before
 * any slow work, so that a missing sign-in is reported straight away.
 *
 * @param {string} runOn - Value of the "Run On" argument.
 * @throws {OperationError} If the value is unknown, or is GCloud without credentials.
 */
export function checkRunOn(runOn) {
    if (runOn === RUN_LOCAL) return;
    if (runOn !== RUN_GCLOUD) {
        throw new OperationError(`'Run On' must be ${RUN_LOCAL} or ${RUN_GCLOUD}.`);
    }
    if (!getGcpCredentials()?.authString) {
        throw new OperationError(`You are not signed in to Google Cloud. Add the 'Authenticate Google Cloud' operation before this one, or set 'Run On' to ${RUN_LOCAL}.`);
    }
}

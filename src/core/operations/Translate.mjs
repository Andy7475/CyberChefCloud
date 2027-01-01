/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import { isWorkerEnvironment } from "../Utils.mjs";
import { runOnArg, checkRunOn, RUN_GCLOUD } from "../lib/RunLocation.mjs";
import { translateLocally, translateWithGCloud, AUTO_DETECT, LANGUAGES } from "../lib/Translate.mjs";

/**
 * Translate operation
 */
class Translate extends Operation {

    /**
     * Translate constructor
     */
    constructor() {
        super();

        this.name = "Translate";
        this.module = "Cloud";
        this.description = [
            "Translates text from one language to another, in your browser or with Google Cloud.",
            "<br><br>",
            "<b>Run On:</b>",
            "<ul>",
            "<li><b>Local</b>: uses the translator built into Chrome (desktop version 138 or later, Android version 161 or later). The text is not sent to a server and no sign-in is needed. Chrome downloads a language pack the first time you use a pair of languages.</li>",
            "<li><b>GCloud</b>: uses the Google Cloud Translation API, which supports more languages. Requires a prior <code>Authenticate Google Cloud</code> operation.</li>",
            "</ul>",
            "<b>Inputs:</b> The text to translate.",
            "<br>",
            "<b>Outputs:</b> The translated text.",
            "<br><br>",
            "Choose a language from the list or type its code. Set <code>Source Language</code> to <code>auto</code> to detect it; choose the language yourself for very short text."
        ].join("\n");
        this.infoURL = "https://developer.chrome.com/docs/ai/translator-api";
        this.inputType = "string";
        this.outputType = "string";
        this.manualBake = true;
        this.args = [
            runOnArg(),
            {
                "name": "Source Language",
                "type": "editableOption",
                "value": [{ name: "Detect automatically", value: AUTO_DETECT }, ...LANGUAGES]
            },
            {
                "name": "Target Language",
                "type": "editableOption",
                "value": LANGUAGES,
                "defaultIndex": LANGUAGES.findIndex(l => l.value === "en")
            }
        ];
    }

    /**
     * @param {string} input
     * @param {Object[]} args
     * @returns {string}
     */
    async run(input, args) {
        const runOn = args[0];
        const source = args[1].trim() || AUTO_DETECT;
        const target = args[2].trim();

        checkRunOn(runOn);
        if (!target || target === AUTO_DETECT) throw new OperationError("Choose a Target Language.");
        if (!input.trim()) return input;

        if (runOn === RUN_GCLOUD) return translateWithGCloud(input, source, target);
        return translateLocally(input, source, target, msg => {
            if (isWorkerEnvironment()) self.sendStatusMessage(msg);
        });
    }

}

export default Translate;

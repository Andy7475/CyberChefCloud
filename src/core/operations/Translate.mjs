/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import { isWorkerEnvironment } from "../Utils.mjs";
import { runOnArg, checkRunOn, RUN_GCLOUD } from "../lib/RunLocation.mjs";
import { translateLocally, translateWithGCloud, AUTO_DETECT, LOCAL_TRANSLATORS } from "../lib/Translate.mjs";
import { LANGUAGES } from "../lib/TranslateLanguages.mjs";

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
        this.module = "LocalAI";
        this.description = [
            "Translates text from one language to another, in your browser or with Google Cloud.",
            "<br><br>",
            "<b>Run On:</b>",
            "<ul>",
            "<li><b>Local</b>: translates on your device. The text is not sent to a server and no sign-in is needed.</li>",
            "<li><b>GCloud</b>: uses the Google Cloud Translation API, which supports more languages. Requires a prior <code>Authenticate Google Cloud</code> operation.</li>",
            "</ul>",
            "<b>Inputs:</b> The text to translate.",
            "<br>",
            "<b>Outputs:</b> The translated text.",
            "<br><br>",
            "<b>Local Translator:</b>",
            "<ul>",
            "<li><b>Auto</b>: uses Chrome's own translator if it is there and knows the languages, and otherwise Small.</li>",
            "<li><b>Chrome built-in</b>: needs Chrome 138 or later on a computer, or 161 or later on Android.</li>",
            "<li><b>Small</b>: the models Firefox uses. They cover most European languages and others such as Arabic, Bengali, Gujarati, Persian, Tamil, Turkish and Urdu, and work well on a phone. Only the languages you use are downloaded, 15 to 40 MB each (two if neither language is English).</li>",
            "<li><b>Large</b>: one model for about 100 languages, including Punjabi, Somali, Pashto, Kurdish and Welsh. It is a 1.3 GB download, needs about 3 GB of memory, and is slow without a fast graphics chip, so it may not run on a phone.</li>",
            "</ul>",
            "Models are kept in this browser and then work offline. Delete them with <code>Local LLM Models</code>.",
            "<br><br>",
            "Choose a language from the list or type its code. Set <code>Source Language</code> to <code>auto</code> to detect it; choose the language yourself for very short text."
        ].join("\n");
        this.infoURL = "https://developer.chrome.com/docs/ai/translator-api";
        this.inputType = "string";
        this.outputType = "string";
        this.manualBake = true;
        this.args = [
            runOnArg({ local: [3] }),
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
            },
            {
                "name": "Local Translator",
                "type": "option",
                "value": LOCAL_TRANSLATORS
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
        const localTranslator = args[3]; // Not in recipes saved by the first version

        checkRunOn(runOn);
        if (!target || target === AUTO_DETECT) throw new OperationError("Choose a Target Language.");
        if (!input.trim()) return input;

        if (runOn === RUN_GCLOUD) return translateWithGCloud(input, source, target);
        return translateLocally(input, source, target, localTranslator, msg => {
            if (isWorkerEnvironment()) self.sendStatusMessage(msg);
        });
    }

}

export default Translate;

/**
 * Translates text in the browser with one large model that knows about 100 languages.
 *
 * The model is Tencent's Hy-MT3 1.8B, a language model made for translation, in GGUF format. It
 * runs with the same provider as 'Prompt Local LLM'. See docs/Translate.md.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../../errors/OperationError.mjs";
import { isWorkerEnvironment } from "../../Utils.mjs";
import { formatBytes, listModels, saveModelFile } from "../LocalModelStore.mjs";
import { promptLocalLLM } from "../LocalLLM.mjs";
import { mapParts } from "../SplitText.mjs";
import { languageCode, languageName } from "../TranslateLanguages.mjs";

const MODEL = "Hy-MT3-1.8B-Q4_K_M.gguf";
const MODEL_SIZE = 1348432160;
const MODEL_URL = `https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF/resolve/02969629feae5b30a9c084179517a5de188f8862/${MODEL}`;

/** Listed languages that the model was not made for */
const NOT_SUPPORTED = ["bs"];

/** Characters in one prompt. The prompt and the translation must both fit in CONTEXT_SIZE tokens. */
const PART_LENGTH = 1000;
const CONTEXT_SIZE = 4096;

/**
 * Whether the model was made for a language.
 *
 * @param {string} lang - Language code.
 * @returns {boolean}
 */
export function largeModelKnows(lang) {
    return !!languageName(lang) && !NOT_SUPPORTED.includes(languageCode(lang));
}

/**
 * Writes the prompt that the model's authors give for translation.
 *
 * @param {string} text
 * @param {string} target - Language code.
 * @returns {string}
 */
export function translationPrompt(text, target) {
    return `Translate the following text into ${languageName(target)}. Note that you should **only output the translated result without any additional explanation**:\n\n${text}`;
}

/**
 * Downloads the model if it is not stored.
 *
 * @param {function(string)} onStatus
 */
async function storeModel(onStatus) {
    const stored = (await listModels()).find(m => m.name === MODEL);
    // A download that was cut off leaves an empty file
    if (stored && stored.size === MODEL_SIZE) return;

    let response;
    try {
        response = await fetch(MODEL_URL);
    } catch (e) {
        throw new OperationError("Could not download the Large translation model. The first time you use it you need an internet connection.");
    }
    if (!response.ok) throw new OperationError(`Could not download the Large translation model: Hugging Face answered ${response.status}.`);
    let reported = -Infinity;
    try {
        await saveModelFile(MODEL, response.body, written => {
            if (written - reported < 4e6) return;
            reported = written;
            onStatus(`Downloading the Large translation model (kept for next time): ${formatBytes(written)} of ${formatBytes(MODEL_SIZE)} (${Math.floor(written * 100 / MODEL_SIZE)}%)`);
        });
    } catch (e) {
        if (e.name === "QuotaExceededError") {
            throw new OperationError(`There is not enough free storage on this device for the Large translation model (${formatBytes(MODEL_SIZE)}).`);
        }
        throw new OperationError(`The download of the Large translation model stopped: ${e.message}`);
    }
}

/**
 * Translates text on the user's device. The model works out the source language itself.
 *
 * @param {string} text
 * @param {string} target - Language code.
 * @param {function(string)} [onStatus] - Progress messages for the UI.
 * @returns {Promise<string>}
 */
export async function translateWithLargeModel(text, target, onStatus = () => {}) {
    if (!largeModelKnows(target)) {
        throw new OperationError(`The Large translation model does not know the language '${target}'. Check the language code, or set 'Run On' to GCloud.`);
    }
    if (!isWorkerEnvironment()) throw new OperationError("Local models only run in the CyberChefCloud web app.");

    await storeModel(onStatus);
    return mapParts(text, PART_LENGTH, async (part, i, total) => {
        const reply = await promptLocalLLM({
            backend: "gguf",
            model: MODEL,
            mimeType: "text/plain",
            text: translationPrompt(part, target),
            maxTokens: CONTEXT_SIZE / 2,
            temperature: 0,
            contextSize: CONTEXT_SIZE,
            onStatus: message => onStatus(message.startsWith("Generating") ?
                `Translating${total > 1 ? ` part ${i + 1} of ${total}` : ""}. This can take a minute or more without a fast graphics chip.` :
                "Loading the Large translation model...")
        });
        return reply.trim();
    });
}

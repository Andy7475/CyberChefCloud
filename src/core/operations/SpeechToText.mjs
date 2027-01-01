/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import { DEVICES } from "../lib/localai/TransformersRuntime.mjs";
import { LANGUAGES, OUTPUT_FORMATS, SPEECH_MODELS, transcribe } from "../lib/localai/SpeechToText.mjs";
import { checkRunOn, runOnArg, RUN_GCLOUD } from "../lib/RunLocation.mjs";
import Utils from "../Utils.mjs";
import GCloudSpeechToTextV2 from "./GCloudSpeechToTextV2.mjs";

const DETECT = "Detect";

/**
 * Speech to Text operation
 */
class SpeechToText extends Operation {

    /**
     * SpeechToText constructor
     */
    constructor() {
        super();

        this.name = "Speech to Text";
        this.module = "LocalAI";
        this.description = [
            "Transcribes speech, either inside your browser or with Google Cloud.",
            "<br><br>",
            "<b>Run On:</b>",
            "<ul>",
            "<li><b>Local</b>: a Whisper model runs in your browser. The audio is not sent to a server and no sign-in is needed. The model is downloaded from Hugging Face the first time it is used, then kept in this browser. <code>Local LLM Models</code> lists and deletes stored models.</li>",
            "<li><b>GCloud</b>: sends the audio to the Google Cloud Speech-to-Text V2 API. Requires a prior <code>Authenticate Google Cloud</code> operation with a Quota Project.</li>",
            "</ul>",
            "<b>Inputs:</b> An audio file (WAV, MP3, M4A, Ogg, WebM, FLAC). Local also takes a video file with sound. GCloud takes about one minute of audio, or a <code>gs://</code> URI for longer audio.",
            "<br>",
            "<b>Outputs:</b> The transcript, as plain text, text with times, subtitles (SRT or WebVTT) or JSON.",
            "<br><br>",
            "<b>Local arguments:</b>",
            "<ul>",
            "<li><b>Local Model</b>: a Whisper model from the list, or the name of any Hugging Face repository with a Whisper model in ONNX format, such as <code>onnx-community/whisper-base.en</code>. Larger models are slower and more accurate.</li>",
            "<li><b>Language</b>: the language spoken. <code>Detect</code> uses the first 30 seconds. Set it if detection is wrong.</li>",
            "<li><b>Task</b>: transcribe, or translate the speech to English. Whisper large v3 turbo was not trained to translate.</li>",
            "<li><b>Device</b>: <code>Auto</code> uses the GPU if the browser supports WebGPU, otherwise the CPU. Each uses its own model files.</li>",
            "</ul>",
            "Whisper can invent text for silence, music or noise.",
            "<br><br>",
            "<b>GCloud arguments:</b>",
            "<ul>",
            "<li><b>Language Codes</b>: <code>auto</code>, or codes separated by commas, such as <code>en-GB</code>.</li>",
            "<li><b>GCloud Model</b> and <b>Location</b>: <code>chirp_3</code> needs a location such as <code>us</code> or <code>eu</code>.</li>",
            "<li><b>Label Speakers</b>: says who spoke, except in plain text.</li>",
            "</ul>",
            "<code>GCloud Speech to Text V2</code> has more Google Cloud settings."
        ].join("\n");
        this.infoURL = "https://wikipedia.org/wiki/Speech_recognition";
        this.inputType = "ArrayBuffer";
        this.outputType = "string";
        this.manualBake = true;
        this.args = [
            runOnArg({ local: [2, 3, 4, 5], gcloud: [6, 7, 8, 9] }),
            {
                "name": "Output Format",
                "type": "option",
                "value": Object.keys(OUTPUT_FORMATS)
            },
            {
                "name": "Local Model",
                "type": "editableOption",
                "value": SPEECH_MODELS.map(m => ({ name: `${m.label} (${m.size})`, value: m.model })),
                "defaultIndex": 1
            },
            {
                "name": "Language",
                "type": "option",
                "value": [DETECT, ...Object.values(LANGUAGES).sort()]
            },
            {
                "name": "Task",
                "type": "option",
                "value": ["Transcribe", "Translate to English"]
            },
            {
                "name": "Device",
                "type": "option",
                "value": DEVICES
            },
            {
                "name": "Language Codes",
                "type": "string",
                "value": "auto"
            },
            {
                "name": "GCloud Model",
                "type": "editableOption",
                "value": ["chirp_3", "chirp_2", "long", "short", "telephony"].map(m => ({ name: m, value: m }))
            },
            {
                "name": "Location",
                "type": "editableOption",
                "value": ["us", "eu", "europe-west2", "asia-southeast1", "Default Region"].map(l => ({ name: l, value: l }))
            },
            {
                "name": "Label Speakers",
                "type": "boolean",
                "value": false
            }
        ];
    }

    /**
     * @param {ArrayBuffer} input
     * @param {Object[]} args
     * @returns {string}
     */
    async run(input, args) {
        const [runOn, format, model, languageName, task, device, ...gcloudArgs] = args;
        checkRunOn(runOn);
        if (!input || !input.byteLength) {
            throw new OperationError("The input is empty. Open an audio file as the input.");
        }
        const isGcsUri = Utils.arrayBufferToStr(input.slice(0, 5)) === "gs://";

        let result;
        if (runOn === RUN_GCLOUD) {
            result = await this.transcribeOnGCloud(input, isGcsUri, gcloudArgs);
        } else {
            if (isGcsUri) {
                throw new OperationError("Local needs the audio itself, not a gs:// URI. Put 'GCloud Read File' before this operation, or set 'Run On' to GCloud.");
            }
            const language = languageName === DETECT ? "" : Object.keys(LANGUAGES).find(code => LANGUAGES[code] === languageName);
            if (language === undefined) throw new OperationError(`Unknown language '${languageName}'.`);
            result = await transcribe(input, {
                model, language, device,
                translate: task === "Translate to English"
            });
        }
        return result.segments.length ? OUTPUT_FORMATS[format](result) : "(No speech detected)";
    }

    /**
     * Transcribes with the same code as the GCloud Speech to Text V2 operation.
     *
     * @param {ArrayBuffer} input
     * @param {boolean} isGcsUri
     * @param {Object[]} args - This operation's GCloud arguments.
     * @returns {Promise<Object>} The same shape as transcribe() returns; segments may have a speaker.
     */
    async transcribeOnGCloud(input, isGcsUri, [languageCodes, model, location, labelSpeakers]) {
        const json = await new GCloudSpeechToTextV2().run(input, [
            isGcsUri ? "GCS URI (gs://...)" : "Raw Audio Bytes (Base64)",
            languageCodes, model, location, labelSpeakers, 0, 0,
            true, "JSON (segments)", "Return to CyberChef", "", 30
        ]);
        const { transcript, languages, segments } = JSON.parse(json);
        return {
            text: transcript,
            language: languages.join(", "),
            segments: segments.map(({ speaker, start, end, text }) => (
                { start, end: end ?? start, text, ...(speaker && { speaker }) }
            ))
        };
    }

}

export default SpeechToText;

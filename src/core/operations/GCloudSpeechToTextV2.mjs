/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import Utils from "../Utils.mjs";
import { gcpFetch, generateGCSDestinationUri, getGcpCredentials, writeGCSText } from "../lib/GoogleCloud.mjs";
import { audioContentFromInput, looksLikeAudioFile, wavSeconds } from "./GCloudSpeechToText.mjs";

/** The synchronous Recognize method accepts at most 10 MB of request and about one minute of audio */
const MAX_INLINE_BASE64 = 10 * 1024 * 1024 - 1024;
const MAX_INLINE_SECONDS = 60;

export const OUTPUT_FORMATS = ["Speaker transcript", "Plain text", "JSON (segments)", "JSON (raw API response)"];

/**
 * Converts a protobuf Duration as JSON ("1.500s", or {seconds, nanos}) to seconds.
 *
 * @param {string|Object|undefined} d
 * @returns {number|null}
 */
export function durationSeconds(d) {
    if (d === undefined || d === null) return null;
    if (typeof d === "string") {
        const n = parseFloat(d);
        return isNaN(n) ? null : n;
    }
    if (typeof d === "object") return Number(d.seconds || 0) + Number(d.nanos || 0) / 1e9;
    return null;
}

/**
 * Formats seconds as [hh:]mm:ss.
 *
 * @param {number} seconds
 * @returns {string}
 */
export function formatTimestamp(seconds) {
    const s = Math.floor(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const pad = n => String(n).padStart(2, "0");
    return (h ? `${pad(h)}:` : "") + `${pad(m)}:${pad(s % 60)}`;
}

/**
 * Turns Speech-to-Text V2 recognition results into speaker segments: runs of consecutive
 * words with the same speaker label. Results without word details become one segment each.
 *
 * @param {Object[]} results - SpeechRecognitionResult objects
 * @returns {{segments: Object[], transcript: string, speakers: string[], languages: string[]}}
 */
export function buildSegments(results) {
    const segments = [];
    const languages = new Set();
    let prevEnd = 0;

    for (const result of results || []) {
        const alt = result?.alternatives?.[0];
        if (!alt) continue;
        if (result.languageCode) languages.add(result.languageCode);
        const resultEnd = durationSeconds(result.resultEndOffset);
        const words = (alt.words || []).filter(w => w && w.word);

        if (words.length) {
            for (const w of words) {
                const speaker = w.speakerLabel || null;
                // The API leaves out offsets that are zero (protobuf JSON omits default values)
                const start = durationSeconds(w.startOffset) ?? 0;
                const end = durationSeconds(w.endOffset) ?? start;
                const last = segments[segments.length - 1];
                if (last && last.speaker === speaker && last._open) {
                    last.text += " " + w.word;
                    if (end !== null) last.end = end;
                } else {
                    if (last) delete last._open;
                    segments.push({speaker, start, end, text: w.word, _open: true});
                }
            }
            // A new result is a new utterance, even when the speaker is the same
            if (segments.length) delete segments[segments.length - 1]._open;
        } else if (alt.transcript && alt.transcript.trim()) {
            segments.push({speaker: null, start: prevEnd, end: resultEnd, text: alt.transcript.trim()});
        }
        if (resultEnd !== null) prevEnd = resultEnd;
    }

    for (const s of segments) delete s._open;
    const speakers = [...new Set(segments.map(s => s.speaker).filter(Boolean))];
    const transcript = (results || [])
        .map(r => r?.alternatives?.[0]?.transcript?.trim() || "")
        .filter(Boolean)
        .join(" ");
    return {segments, transcript, speakers, languages: [...languages]};
}

/**
 * Renders segments as one line per speaker turn, e.g. "[00:04] Speaker 1: Hello."
 *
 * @param {Object[]} segments
 * @returns {string}
 */
export function speakerTranscript(segments) {
    return segments.map(s => {
        const time = s.start !== null && s.start !== undefined ? `[${formatTimestamp(s.start)}] ` : "";
        const who = s.speaker ? `Speaker ${s.speaker}: ` : "";
        return `${time}${who}${s.text}`;
    }).join("\n");
}

/**
 * GCloud Speech to Text V2 operation (Chirp 3)
 */
class GCloudSpeechToTextV2 extends Operation {

    /**
     * GCloudSpeechToTextV2 constructor
     */
    constructor() {
        super();

        this.name = "GCloud Speech to Text V2";
        this.module = "Cloud";
        this.description = [
            "Transcribes audio with the Google Cloud Speech-to-Text V2 API and its Chirp 3 generative model, ",
            "with speaker diarization (who spoke when), automatic language detection and word timestamps.",
            "<br><br>",
            "<b>Inputs:</b> An audio file (for example a recording from the Microphone) or a GCS URI, depending on the Input Mode.",
            "<br>",
            "Raw audio is limited to about one minute and 10 MB; for longer audio, upload it to GCS and use GCS URI mode ",
            "(up to about an hour, or 20 minutes with word timestamps).",
            "<br>",
            "<b>Language Codes:</b> <code>auto</code> detects the language; or give one or more codes separated by commas, such as <code>en-GB</code>.",
            "<br>",
            "<b>Location:</b> Chirp 3 is regional: it is not served from <code>global</code>. Use <code>us</code>, <code>eu</code> or a supported region.",
            "<br>",
            "<b>Outputs:</b> A speaker-labelled transcript (one line per turn, with start times), plain text, ",
            "JSON segments (<code>{speaker, start, end, text}</code>) or the raw API response.",
            "<br><br>",
            "For the older V1 API models (telephony, medical), use <code>GCloud Speech to Text</code>.",
            "<br><br>",
            "<b>Requirements:</b> Requires a prior <code>Authenticate Google Cloud</code> operation with a Quota Project, ",
            "and the Cloud Speech-to-Text API enabled in that project."
        ].join("\n");
        this.infoURL = "https://cloud.google.com/speech-to-text/v2/docs/chirp_3-model";
        this.inputType = "ArrayBuffer";
        this.outputType = "string";
        this.manualBake = true;
        this.args = [
            {
                name: "Input Mode",
                type: "option",
                value: ["GCS URI (gs://...)", "Raw Audio Bytes (Base64)"]
            },
            {
                name: "Language Codes",
                type: "string",
                value: "auto"
            },
            {
                name: "Model",
                type: "editableOption",
                value: [
                    { name: "chirp_3", value: "chirp_3" },
                    { name: "chirp_2", value: "chirp_2" },
                    { name: "long", value: "long" },
                    { name: "short", value: "short" },
                    { name: "telephony", value: "telephony" }
                ]
            },
            {
                name: "Location",
                type: "editableOption",
                value: [
                    { name: "us", value: "us" },
                    { name: "eu", value: "eu" },
                    { name: "europe-west2", value: "europe-west2" },
                    { name: "asia-southeast1", value: "asia-southeast1" },
                    { name: "Default Region", value: "Default Region" }
                ]
            },
            {
                name: "Speaker Diarization",
                type: "boolean",
                value: true
            },
            {
                name: "Min Speakers (0 = auto)",
                type: "number",
                value: 0
            },
            {
                name: "Max Speakers (0 = auto)",
                type: "number",
                value: 0
            },
            {
                name: "Word Timestamps",
                type: "boolean",
                value: true
            },
            {
                name: "Output Format",
                type: "option",
                value: OUTPUT_FORMATS
            },
            {
                name: "Output Destination",
                type: "option",
                value: ["Return to CyberChef", "Write to GCS"]
            },
            {
                name: "Output Directory (Optional)",
                type: "string",
                value: ""
            },
            {
                name: "Max Poll Minutes",
                type: "number",
                value: 30
            }
        ];
    }

    /**
     * @param {ArrayBuffer} input
     * @param {Object[]} args
     * @returns {string}
     */
    async run(input, args) {
        const [
            inputMode, languageCodes, model, locationArg, diarize, minSpeakers, maxSpeakers,
            wordTimestamps, outputFormat, outputDest, outputDirectory, maxPollMinutes
        ] = args;

        if (!input || !input.byteLength) throw new OperationError("Please provide a GCS URI or an audio file.");

        const creds = getGcpCredentials();
        if (!creds) {
            throw new OperationError("No Google Cloud credentials found. Please add the 'Authenticate Google Cloud' operation before this one.");
        }
        const project = creds.quotaProject;
        if (!project) {
            throw new OperationError("Speech-to-Text V2 needs a project: set the Quota Project in 'Authenticate Google Cloud'.");
        }
        const location = (locationArg === "Default Region" ? creds.defaultRegion : locationArg || "").trim();
        if (!location) throw new OperationError("Please choose a Location, such as us or eu.");
        if (location === "global" && /^chirp/.test(model)) {
            throw new OperationError(`${model} is not served from the global location. Choose a regional Location such as us or eu.`);
        }

        const config = this._buildConfig(languageCodes, model, diarize, minSpeakers, maxSpeakers, wordTimestamps);
        const host = location === "global" ? "speech.googleapis.com" : `${location}-speech.googleapis.com`;
        const recognizer = `projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}/recognizers/_`;
        const base = `https://${host}/v2/${recognizer}`;

        // An audio file (such as a Microphone recording) is sent as raw audio whichever mode is chosen
        const gcsMode = inputMode === "GCS URI (gs://...)" && !looksLikeAudioFile(input);
        const uri = gcsMode ? Utils.arrayBufferToStr(input).trim() : "";
        let raw, results;

        if (gcsMode) {
            if (!uri.startsWith("gs://")) {
                throw new OperationError("Input Mode is set to GCS URI but input does not start with gs://");
            }
            raw = await this._batchRecognize(host, base, config, uri, maxPollMinutes * 60 * 1000);
            const fileResult = raw?.response?.results?.[uri] || Object.values(raw?.response?.results || {})[0];
            if (fileResult?.error?.message) {
                throw new OperationError(`GCloud Speech to Text V2: ${fileResult.error.message}`);
            }
            const transcript = fileResult?.inlineResult?.transcript || fileResult?.transcript;
            results = transcript?.results || [];
        } else {
            const seconds = wavSeconds(input);
            if (seconds !== null && seconds > MAX_INLINE_SECONDS) {
                throw new OperationError(`This recording is ${Math.round(seconds)} seconds long. Raw audio is limited to ` +
                    `${MAX_INLINE_SECONDS} seconds: record a shorter clip, or upload the file to GCS and use GCS URI mode.`);
            }
            const content = audioContentFromInput(input);
            if (content.length > MAX_INLINE_BASE64) {
                throw new OperationError("This audio is too large to send directly (the limit is 10 MB). " +
                    "Upload it to GCS and use GCS URI mode.");
            }
            raw = await this._call(`${base}:recognize`, { config, content });
            results = raw.results || [];
        }

        const isJson = outputFormat.startsWith("JSON");
        const output = this._format(outputFormat, raw, results);

        if (outputDest === "Write to GCS") {
            const virtualInputUri = gcsMode ? uri : "gs://raw-audio-bucket/raw_audio.raw";
            const dest = generateGCSDestinationUri(virtualInputUri, outputDirectory, "_ccc_stt", isJson ? ".json" : ".txt");
            return await writeGCSText(dest.bucket, dest.objectPath, output,
                isJson ? "application/json; charset=utf-8" : "text/plain; charset=utf-8");
        }
        return output;
    }

    /**
     * Builds the V2 RecognitionConfig.
     *
     * @param {string} languageCodes - "auto" or a comma-separated list
     * @param {string} model
     * @param {boolean} diarize
     * @param {number} minSpeakers
     * @param {number} maxSpeakers
     * @param {boolean} wordTimestamps
     * @returns {Object}
     */
    _buildConfig(languageCodes, model, diarize, minSpeakers, maxSpeakers, wordTimestamps) {
        const codes = String(languageCodes || "auto").split(",").map(s => s.trim()).filter(Boolean);
        const features = { enableAutomaticPunctuation: true };
        if (wordTimestamps) features.enableWordTimeOffsets = true;
        if (diarize) {
            const diarizationConfig = {};
            if (minSpeakers > 0) diarizationConfig.minSpeakerCount = minSpeakers;
            if (maxSpeakers > 0) diarizationConfig.maxSpeakerCount = maxSpeakers;
            features.diarizationConfig = diarizationConfig;
        }
        return {
            autoDecodingConfig: {},
            languageCodes: codes.length ? codes : ["auto"],
            model,
            features
        };
    }

    /**
     * Submits a batchRecognize request for one GCS file, with the result returned inline, and
     * polls the long-running operation until it is done.
     *
     * @param {string} host
     * @param {string} base - The recognizer URL
     * @param {Object} config
     * @param {string} uri - gs:// URI of the audio
     * @param {number} maxMs
     * @returns {Promise<Object>} The completed operation
     */
    async _batchRecognize(host, base, config, uri, maxMs) {
        const op = await this._call(`${base}:batchRecognize`, {
            config,
            files: [{ uri }],
            recognitionOutputConfig: { inlineResponseConfig: {} }
        });
        if (!op.name) throw new OperationError("GCloud Speech to Text V2: No operation name returned from API.");
        if (op.done) return this._checkOperation(op);

        const pollUrl = `https://${host}/v2/${op.name}`;
        const start = Date.now();
        while (Date.now() - start < maxMs) {
            await new Promise(resolve => setTimeout(resolve, 5000));
            const status = await this._call(pollUrl);
            if (status.done) return this._checkOperation(status);
        }
        throw new OperationError(`GCloud Speech to Text V2: timed out after ${Math.round(maxMs / 60000)} minutes. Operation: ${op.name}`);
    }

    /**
     * Throws if a finished operation reports an error.
     *
     * @param {Object} op
     * @returns {Object} The operation
     */
    _checkOperation(op) {
        if (op.error) throw new OperationError(`GCloud Speech to Text V2: ${op.error.message || JSON.stringify(op.error)}`);
        return op;
    }

    /**
     * Calls the API through gcpFetch (and so the relay), with a readable error prefix.
     *
     * @param {string} url
     * @param {Object} [body] - POSTed as JSON; GET when absent
     * @returns {Promise<Object>}
     */
    async _call(url, body) {
        try {
            return await gcpFetch(url, body ? { method: "POST", body } : {});
        } catch (e) {
            throw new OperationError(`GCloud Speech to Text V2: ${e.message}`);
        }
    }

    /**
     * Formats the recognition results.
     *
     * @param {string} outputFormat
     * @param {Object} raw - The full API response or completed operation
     * @param {Object[]} results
     * @returns {string}
     */
    _format(outputFormat, raw, results) {
        if (outputFormat === "JSON (raw API response)") return JSON.stringify(raw, null, 2);
        const built = buildSegments(results);
        if (outputFormat === "JSON (segments)") return JSON.stringify(built, null, 2);
        if (!built.segments.length) return "(No speech detected)";
        if (outputFormat === "Plain text") return built.transcript;
        return speakerTranscript(built.segments);
    }
}

export default GCloudSpeechToTextV2;

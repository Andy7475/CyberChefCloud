/**
 * Speech to text in the browser with Whisper models.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import OperationError from "../../errors/OperationError.mjs";
import { requestMainThread } from "../MainThreadBridge.mjs";
import { loadModel, resolveModel, sendStatus } from "./TransformersRuntime.mjs";

const SAMPLE_RATE = 16000; // What Whisper was trained on
const CHUNK_SECONDS = 30;  // Whisper's fixed window
const STRIDE_SECONDS = 5;  // Overlap on each side of a chunk, used to join the text

// 8-bit weights are quick on a CPU. On a GPU, the decoder works in 4 bits but not in 8, and the
// encoder is small enough to keep in full precision.
const DEFAULT_DTYPE = {
    wasm: "q8",
    // eslint-disable-next-line camelcase
    webgpu: { encoder_model: "fp32", decoder_model_merged: "q4" }
};

/** Models offered by the operation. `size` is the download. */
export const SPEECH_MODELS = [
    {
        label: "Whisper tiny",
        size: "41 MB CPU, 120 MB GPU",
        model: "onnx-community/whisper-tiny",
        revision: "ff4177021cc41f7db950912b73ea4fdf7d01d8e7",
        dtype: DEFAULT_DTYPE
    },
    {
        label: "Whisper base",
        size: "77 MB CPU, 206 MB GPU",
        model: "onnx-community/whisper-base",
        revision: "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c",
        dtype: DEFAULT_DTYPE
    },
    {
        label: "Whisper small",
        size: "249 MB CPU, 586 MB GPU",
        model: "onnx-community/whisper-small",
        revision: "36050c46d777d46dc4b5f43f6d90574fc38f8732",
        dtype: DEFAULT_DTYPE
    },
    {
        label: "Whisper large v3 turbo",
        size: "759 MB",
        model: "onnx-community/whisper-large-v3-turbo",
        revision: "20ccdf3fb3c2a33b7f66a4da0ce50b4b1c2db0c0",
        dtype: { wasm: "q4", webgpu: "q4" }
    }
];

/** Whisper's language codes and names. */
export const LANGUAGES = {
    af: "Afrikaans", am: "Amharic", ar: "Arabic", as: "Assamese", az: "Azerbaijani", ba: "Bashkir",
    be: "Belarusian", bg: "Bulgarian", bn: "Bengali", bo: "Tibetan", br: "Breton", bs: "Bosnian",
    ca: "Catalan", cs: "Czech", cy: "Welsh", da: "Danish", de: "German", el: "Greek", en: "English",
    es: "Spanish", et: "Estonian", eu: "Basque", fa: "Persian", fi: "Finnish", fo: "Faroese",
    fr: "French", gl: "Galician", gu: "Gujarati", ha: "Hausa", haw: "Hawaiian", he: "Hebrew",
    hi: "Hindi", hr: "Croatian", ht: "Haitian Creole", hu: "Hungarian", hy: "Armenian",
    id: "Indonesian", is: "Icelandic", it: "Italian", ja: "Japanese", jw: "Javanese",
    ka: "Georgian", kk: "Kazakh", km: "Khmer", kn: "Kannada", ko: "Korean", la: "Latin",
    lb: "Luxembourgish", ln: "Lingala", lo: "Lao", lt: "Lithuanian", lv: "Latvian", mg: "Malagasy",
    mi: "Maori", mk: "Macedonian", ml: "Malayalam", mn: "Mongolian", mr: "Marathi", ms: "Malay",
    mt: "Maltese", my: "Burmese", ne: "Nepali", nl: "Dutch", nn: "Nynorsk", no: "Norwegian",
    oc: "Occitan", pa: "Punjabi", pl: "Polish", ps: "Pashto", pt: "Portuguese", ro: "Romanian",
    ru: "Russian", sa: "Sanskrit", sd: "Sindhi", si: "Sinhala", sk: "Slovak", sl: "Slovenian",
    sn: "Shona", so: "Somali", sq: "Albanian", sr: "Serbian", su: "Sundanese", sv: "Swedish",
    sw: "Swahili", ta: "Tamil", te: "Telugu", tg: "Tajik", th: "Thai", tk: "Turkmen", tl: "Tagalog",
    tr: "Turkish", tt: "Tatar", uk: "Ukrainian", ur: "Urdu", uz: "Uzbek", vi: "Vietnamese",
    yi: "Yiddish", yo: "Yoruba", zh: "Chinese"
};

/**
 * Transcribes an audio file.
 *
 * @param {ArrayBuffer} input - An audio or video file the browser can decode.
 * @param {Object} options
 * @param {string} options.model - See resolveModel.
 * @param {string} options.language - Language code, or "" to detect it.
 * @param {boolean} options.translate - Translate to English instead of transcribing.
 * @param {string} options.device - One of TransformersRuntime.DEVICES.
 * @returns {Promise<{text: string, language: string, duration: number, segments: Object[]}>}
 *     Segments are {start, end, text}, with times in seconds.
 */
export async function transcribe(input, options) {
    const model = resolveModel(SPEECH_MODELS, options.model, { dtype: DEFAULT_DTYPE });

    sendStatus("Reading the audio...");
    const audio = await requestMainThread("audio.decode", { bytes: input, sampleRate: SAMPLE_RATE });
    const duration = audio.length / SAMPLE_RATE;
    if (!audio.length) throw new OperationError("The audio is empty.");

    const { instance: pipe, transformers } = await loadModel(
        { ...model, device: options.device },
        "automatic-speech-recognition",
        (tjs, id, opts) => tjs.pipeline("automatic-speech-recognition", id, opts)
    );
    const type = pipe.model.config.model_type;
    if (type !== "whisper" && type !== "lite-whisper") {
        throw new OperationError(`'${model.model}' is a '${type}' model. This operation runs Whisper models only.`);
    }

    /* eslint-disable camelcase */
    const settings = {
        return_timestamps: true,
        chunk_length_s: CHUNK_SECONDS,
        stride_length_s: STRIDE_SECONDS
    };
    /* eslint-enable camelcase */
    let language = options.language;
    if (pipe.model.generation_config.is_multilingual) {
        if (!language) language = await detectLanguage(pipe, transformers, audio);
        settings.language = language;
        settings.task = options.translate ? "translate" : "transcribe";
    } else {
        // English-only models refuse the language and task settings
        if (options.translate || (language && language !== "en")) {
            throw new OperationError(`'${model.model}' only transcribes English. Choose a multilingual Whisper model.`);
        }
        language = "en";
    }

    settings.streamer = chunkProgress(duration);
    const result = await pipe(audio, settings);
    return { text: result.text.trim(), language, duration, segments: toSegments(result.chunks, duration) };
}

/**
 * Detects the language of the first 30 seconds: Whisper's first predicted token is the language.
 * Transformers.js does not do this itself; it assumes English.
 *
 * @param {Object} pipe
 * @param {Object} transformers
 * @param {Float32Array} audio
 * @returns {Promise<string>} Language code.
 */
async function detectLanguage(pipe, transformers, audio) {
    sendStatus("Detecting the language...");
    const config = pipe.model.generation_config;
    const inputs = await pipe.processor(audio.subarray(0, CHUNK_SECONDS * SAMPLE_RATE));
    /* eslint-disable camelcase */
    const { logits } = await pipe.model({
        input_features: inputs.input_features,
        decoder_input_ids: new transformers.Tensor("int64", [BigInt(config.decoder_start_token_id)], [1, 1])
    });
    /* eslint-enable camelcase */
    return bestLanguage(logits.data, config.lang_to_id);
}

/**
 * Returns the language whose token has the highest score.
 *
 * @param {Float32Array} scores - One per token in the vocabulary.
 * @param {Object} langToId - e.g. {"<|en|>": 50259}
 * @returns {string} Language code.
 */
export function bestLanguage(scores, langToId) {
    const [token] = Object.entries(langToId).reduce((best, next) => scores[next[1]] > scores[best[1]] ? next : best);
    return token.slice(2, -2);
}

/**
 * Makes an object that Transformers.js tells about generated text, to report finished chunks.
 *
 * @param {number} duration - Seconds of audio.
 * @returns {Object}
 */
function chunkProgress(duration) {
    const step = CHUNK_SECONDS - 2 * STRIDE_SECONDS;
    const total = Math.max(1, Math.ceil((duration - CHUNK_SECONDS) / step) + 1);
    let done = 0;
    const report = () => sendStatus(total > 1 ? `Transcribing part ${Math.min(done + 1, total)} of ${total}...` : "Transcribing...");
    report();
    return {
        /** A token was generated. */
        put() {},
        /** A chunk is finished. */
        end() {
            done++;
            report();
        }
    };
}

/**
 * Converts Transformers.js chunks to segments. Whisper sometimes leaves out the last end time.
 *
 * @param {Object[]} chunks - [{timestamp: [start, end|null], text}]
 * @param {number} duration
 * @returns {Object[]}
 */
export function toSegments(chunks, duration) {
    return chunks
        .map(({ timestamp: [start, end], text }) => ({ start, end: end === null ? Math.max(start, duration) : end, text: text.trim() }))
        .filter(s => s.text);
}

/**
 * Formats seconds as HH:MM:SS plus milliseconds.
 *
 * @param {number} seconds
 * @param {string} separator - "," for SRT, "." for WebVTT.
 * @returns {string}
 */
export function formatTime(seconds, separator) {
    const ms = Math.round(seconds * 1000);
    const pad = (n, width = 2) => String(n).padStart(width, "0");
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${separator}${pad(ms % 1000, 3)}`;
}

/**
 * Puts the speaker, if the segment has one, before its text.
 *
 * @param {Object} s - Segment
 * @returns {string}
 */
function spokenBy(s) {
    return s.speaker ? `Speaker ${s.speaker}: ${s.text}` : s.text;
}

/** Output formats of the operation, each a function of transcribe()'s result. */
export const OUTPUT_FORMATS = {
    "Text": r => r.text,
    "Text with times": r => r.segments.map(s => `[${formatTime(s.start, ".")} - ${formatTime(s.end, ".")}] ${spokenBy(s)}`).join("\n"),
    "Subtitles (SRT)": r => r.segments.map((s, i) => `${i + 1}\n${formatTime(s.start, ",")} --> ${formatTime(s.end, ",")}\n${spokenBy(s)}\n`).join("\n"),
    "Subtitles (WebVTT)": r => `WEBVTT\n\n${r.segments.map(s => `${formatTime(s.start, ".")} --> ${formatTime(s.end, ".")}\n${spokenBy(s)}\n`).join("\n")}`,
    "JSON": r => JSON.stringify(r, null, 4)
};

/**
 * Offline tests for GCloud Speech to Text V2 (Chirp 3): request shape, relay use, batch polling
 * and speaker-segment formatting. fetch is stubbed to answer as the Google API relay does, so
 * no Google credentials or network are needed.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import GCloudSpeechToTextV2, {buildSegments, speakerTranscript, formatTimestamp} from "../../../src/core/operations/GCloudSpeechToTextV2.mjs";
import {setGcpCredentials, getGcpCredentials, GOOGLE_API_RELAY} from "../../../src/core/lib/GoogleCloud.mjs";

/** Recognition results as Chirp 3 returns them with diarization and word timestamps */
const DIARIZED = [
    {
        alternatives: [{
            transcript: "Hello there. Hi, how are you?",
            words: [
                {word: "Hello", startOffset: "0.400s", endOffset: "0.800s", speakerLabel: "1"},
                {word: "there.", startOffset: "0.800s", endOffset: "1.200s", speakerLabel: "1"},
                {word: "Hi,", startOffset: "2s", endOffset: "2.300s", speakerLabel: "2"},
                {word: "how", startOffset: "2.300s", endOffset: "2.500s", speakerLabel: "2"},
                {word: "are", startOffset: "2.500s", endOffset: "2.700s", speakerLabel: "2"},
                {word: "you?", startOffset: "2.700s", endOffset: "3s", speakerLabel: "2"}
            ]
        }],
        resultEndOffset: "3.100s",
        languageCode: "en-us"
    },
    {
        alternatives: [{
            transcript: "Fine thanks.",
            words: [
                {word: "Fine", startOffset: "64s", endOffset: "64.400s", speakerLabel: "1"},
                {word: "thanks.", startOffset: "64.400s", endOffset: "65s", speakerLabel: "1"}
            ]
        }],
        resultEndOffset: "65s",
        languageCode: "en-us"
    }
];

/**
 * A short WAV header plus silence.
 *
 * @returns {ArrayBuffer}
 */
function wav() {
    const buffer = new ArrayBuffer(44 + 3200);
    const view = new DataView(buffer);
    const text = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
    text(0, "RIFF");
    text(8, "WAVE");
    view.setUint32(28, 32000, true);
    return buffer;
}

/**
 * Runs the operation with fetch stubbed. replies[i] is the Google response to the i-th call.
 *
 * @param {ArrayBuffer} input
 * @param {Object[]} args
 * @param {Object[]} replies
 * @returns {Promise<{sent: Object[], output: string}>}
 */
async function runWithStub(input, args, replies) {
    const savedFetch = globalThis.fetch;
    const savedHeaders = globalThis.Headers;
    const savedTimeout = globalThis.setTimeout;
    const savedCreds = getGcpCredentials();
    if (!globalThis.Headers) {
        globalThis.Headers = class extends Map {
            /** @param {string} k @returns {string} */
            get(k) {
                return super.get(k.toLowerCase());
            }
            /** @param {string} k @param {string} v @returns {Map} */
            set(k, v) {
                return super.set(k.toLowerCase(), v);
            }
            /** @param {string} k @returns {boolean} */
            has(k) {
                return super.has(k.toLowerCase());
            }
        };
    }
    const sent = [];
    globalThis.fetch = async (url, config) => {
        const relayed = JSON.parse(config.body);
        sent.push({relay: url, url: relayed.url, method: relayed.method, headers: relayed.headers, body: relayed.body ? JSON.parse(relayed.body) : null});
        const google = JSON.stringify(replies[sent.length - 1]);
        return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({status: 200, contentType: "application/json", bodyBase64: Buffer.from(google).toString("base64")})
        };
    };
    // Skip the poll interval
    globalThis.setTimeout = (fn) => savedTimeout(fn, 0);
    setGcpCredentials({authType: "Access Token", authString: "test-token", quotaProject: "my-project", defaultRegion: "europe-west2", apiKey: ""});
    try {
        const output = await new GCloudSpeechToTextV2().run(input, args);
        return {sent, output};
    } finally {
        globalThis.fetch = savedFetch;
        globalThis.Headers = savedHeaders;
        globalThis.setTimeout = savedTimeout;
        setGcpCredentials(savedCreds);
    }
}

/**
 * Operation arguments, with overrides.
 *
 * @param {Object} o
 * @returns {Object[]}
 */
function args(o = {}) {
    const d = {mode: "GCS URI (gs://...)", lang: "auto", model: "chirp_3", location: "us", diarize: true, min: 0, max: 0,
        words: true, format: "Speaker transcript", dest: "Return to CyberChef", dir: "", poll: 1, ...o};
    return [d.mode, d.lang, d.model, d.location, d.diarize, d.min, d.max, d.words, d.format, d.dest, d.dir, d.poll];
}

TestRegister.addApiTests([
    it("GCloud Speech to Text V2: raw audio uses the regional sync recognize endpoint via the relay", async () => {
        const audio = wav();
        const {sent, output} = await runWithStub(audio, args({mode: "Raw Audio Bytes (Base64)", lang: "en-GB, fr-FR", max: 3}),
            [{results: DIARIZED}]);
        assert.strictEqual(sent.length, 1);
        assert.strictEqual(sent[0].relay, GOOGLE_API_RELAY);
        assert.strictEqual(sent[0].url, "https://us-speech.googleapis.com/v2/projects/my-project/locations/us/recognizers/_:recognize");
        assert.strictEqual(sent[0].body.content, Buffer.from(audio).toString("base64"));
        assert.deepStrictEqual(sent[0].body.config, {
            autoDecodingConfig: {},
            languageCodes: ["en-GB", "fr-FR"],
            model: "chirp_3",
            features: {enableAutomaticPunctuation: true, enableWordTimeOffsets: true, diarizationConfig: {maxSpeakerCount: 3}}
        });
        assert.strictEqual(output, "[00:00] Speaker 1: Hello there.\n[00:02] Speaker 2: Hi, how are you?\n[01:04] Speaker 1: Fine thanks.");
    }),

    it("GCloud Speech to Text V2: a GCS URI is batch-recognized and the operation polled", async () => {
        const uri = "gs://bucket/talk.mp3";
        const opName = "projects/my-project/locations/eu/operations/v2-123";
        const done = {name: opName, done: true, response: {results: {[uri]: {inlineResult: {transcript: {results: DIARIZED}}}}}};
        const {sent, output} = await runWithStub(new TextEncoder().encode(uri).buffer,
            args({location: "eu", diarize: false, format: "Plain text"}),
            [{name: opName}, {name: opName, done: false}, done]);
        assert.strictEqual(sent[0].url, "https://eu-speech.googleapis.com/v2/projects/my-project/locations/eu/recognizers/_:batchRecognize");
        assert.deepStrictEqual(sent[0].body.files, [{uri}]);
        assert.deepStrictEqual(sent[0].body.recognitionOutputConfig, {inlineResponseConfig: {}});
        assert.strictEqual(sent[0].body.config.features.diarizationConfig, undefined);
        assert.strictEqual(sent[1].url, `https://eu-speech.googleapis.com/v2/${opName}`);
        assert.strictEqual(sent[1].method, "GET");
        assert.strictEqual(sent.length, 3);
        assert.strictEqual(output, "Hello there. Hi, how are you? Fine thanks.");
    }),

    it("GCloud Speech to Text V2: JSON segments output", async () => {
        const {output} = await runWithStub(wav(), args({mode: "Raw Audio Bytes (Base64)", format: "JSON (segments)"}), [{results: DIARIZED}]);
        const json = JSON.parse(output);
        assert.deepStrictEqual(json.speakers, ["1", "2"]);
        assert.deepStrictEqual(json.languages, ["en-us"]);
        assert.deepStrictEqual(json.segments[1], {speaker: "2", start: 2, end: 3, text: "Hi, how are you?"});
    }),

    it("GCloud Speech to Text V2: a per-file batch error is reported", async () => {
        const uri = "gs://bucket/missing.mp3";
        await assert.rejects(() => runWithStub(new TextEncoder().encode(uri).buffer, args(),
            [{name: "op", done: true, response: {results: {[uri]: {error: {message: "No such object"}}}}}]), /No such object/);
    }),

    it("GCloud Speech to Text V2: chirp models refuse the global location", async () => {
        await assert.rejects(() => runWithStub(wav(), args({location: "global"}), []), /not served from the global location/);
    }),

    it("GCloud Speech to Text V2: results without words still give segments", () => {
        const built = buildSegments([{alternatives: [{transcript: " one "}], resultEndOffset: "5s"}, {alternatives: [{transcript: "two"}]}]);
        assert.deepStrictEqual(built.segments.map(s => [s.speaker, s.start, s.text]), [[null, 0, "one"], [null, 5, "two"]]);
        assert.strictEqual(speakerTranscript(built.segments), "[00:00] one\n[00:05] two");
        assert.strictEqual(formatTimestamp(3725.9), "01:02:05");
    }),

    it("GCloud Speech to Text V2: a word with no startOffset (zero, left out by the API) starts at 00:00", () => {
        // As returned by chirp_3: the first word has endOffset only
        const built = buildSegments([{alternatives: [{transcript: "She achieves.", words: [
            {word: "She", endOffset: "0.360s", speakerLabel: "1"},
            {word: "achieves.", startOffset: "0.360s", endOffset: "0.840s", speakerLabel: "1"}
        ]}], languageCode: "en"}]);
        assert.deepStrictEqual(built.segments, [{speaker: "1", start: 0, end: 0.84, text: "She achieves."}]);
        assert.strictEqual(speakerTranscript(built.segments), "[00:00] Speaker 1: She achieves.");
    }),
]);

/**
 * Offline tests for Speech to Text. Whisper itself only runs in a browser
 * (tests/browser/SpeechToText.js), and the Google API calls are covered by
 * GCloudSpeechToTextV2.mjs, so these check what goes in and out of the two.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import SpeechToText from "../../../src/core/operations/SpeechToText.mjs";
import GCloudSpeechToTextV2 from "../../../src/core/operations/GCloudSpeechToTextV2.mjs";
import { bestLanguage, formatTime, OUTPUT_FORMATS, toSegments } from "../../../src/core/lib/localai/SpeechToText.mjs";
import { getGcpCredentials, setGcpCredentials } from "../../../src/core/lib/GoogleCloud.mjs";

const RESULT = {
    text: "Hello. Bye.",
    language: "en",
    segments: [{ start: 0, end: 1.5, text: "Hello.", speaker: "1" }, { start: 3661.02, end: 3662, text: "Bye." }]
};

/**
 * Runs the operation on GCloud, with the Google operation replaced.
 *
 * @param {string} input
 * @param {string} format
 * @param {Object} reply - What the Google operation returns.
 * @returns {Promise<{output: string, sent: Object}>} `sent` holds its arguments by name.
 */
async function runOnGCloud(input, format, reply) {
    const op = new SpeechToText();
    const savedRun = GCloudSpeechToTextV2.prototype.run;
    const savedCreds = getGcpCredentials();
    let sent;
    GCloudSpeechToTextV2.prototype.run = async function (_, args) {
        sent = Object.fromEntries(this.args.map((a, i) => [a.name, args[i]]));
        return JSON.stringify(reply);
    };
    setGcpCredentials({ authType: "Access Token", authString: "test-token", quotaProject: "my-project" });
    try {
        const output = await op.run(new TextEncoder().encode(input).buffer,
            ["GCloud", format, "", "Detect", "Transcribe", "Auto", "en-GB", "chirp_3", "eu", true]);
        return { output, sent };
    } finally {
        GCloudSpeechToTextV2.prototype.run = savedRun;
        setGcpCredentials(savedCreds);
    }
}

TestRegister.addApiTests([
    it("Speech to Text: output formats", () => {
        assert.strictEqual(OUTPUT_FORMATS.Text(RESULT), "Hello. Bye.");
        assert.strictEqual(OUTPUT_FORMATS["Text with times"](RESULT),
            "[00:00:00.000 - 00:00:01.500] Speaker 1: Hello.\n[01:01:01.020 - 01:01:02.000] Bye.");
        assert.strictEqual(OUTPUT_FORMATS["Subtitles (SRT)"](RESULT),
            "1\n00:00:00,000 --> 00:00:01,500\nSpeaker 1: Hello.\n\n2\n01:01:01,020 --> 01:01:02,000\nBye.\n");
        assert.strictEqual(OUTPUT_FORMATS["Subtitles (WebVTT)"](RESULT),
            "WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nSpeaker 1: Hello.\n\n01:01:01.020 --> 01:01:02.000\nBye.\n");
        assert.deepStrictEqual(JSON.parse(OUTPUT_FORMATS.JSON(RESULT)), RESULT);
        assert.strictEqual(formatTime(59.9996, "."), "00:01:00.000");
    }),

    it("Speech to Text: segments get a missing end time from the audio's length", () => {
        assert.deepStrictEqual(toSegments([
            { timestamp: [0, 2], text: " Hi" }, { timestamp: [2, 2.5], text: " " }, { timestamp: [3, null], text: " there" }
        ], 4), [{ start: 0, end: 2, text: "Hi" }, { start: 3, end: 4, text: "there" }]);
    }),

    it("Speech to Text: the detected language is the best-scoring language token", () => {
        // Token 0 scores highest but is not a language
        assert.strictEqual(bestLanguage([9, 1, 5, 3], { "<|en|>": 1, "<|fr|>": 2, "<|haw|>": 3 }), "fr");
    }),

    it("Speech to Text: GCloud sends the settings and gs:// URIs to the Google operation", async () => {
        const reply = { transcript: "Hello.", languages: ["en-gb"], segments: [{ speaker: "1", start: 0, end: 1, text: "Hello." }] };
        const { output, sent } = await runOnGCloud("gs://bucket/talk.mp3", "JSON", reply);
        assert.deepStrictEqual(JSON.parse(output), { text: "Hello.", language: "en-gb", segments: [{ start: 0, end: 1, text: "Hello.", speaker: "1" }] });
        assert.strictEqual(sent["Input Mode"], "GCS URI (gs://...)");
        assert.strictEqual(sent["Language Codes"], "en-GB");
        assert.strictEqual(sent.Model, "chirp_3");
        assert.strictEqual(sent.Location, "eu");
        assert.strictEqual(sent["Speaker Diarization"], true);
        assert.strictEqual(sent["Output Format"], "JSON (segments)");
        assert.strictEqual(sent["Output Destination"], "Return to CyberChef");
        assert.strictEqual(sent["Max Poll Minutes"], 30);
    }),

    it("Speech to Text: says so when GCloud hears no speech", async () => {
        const { output, sent } = await runOnGCloud("RIFF audio", "Subtitles (WebVTT)", { transcript: "", languages: [], segments: [] });
        assert.strictEqual(output, "(No speech detected)");
        assert.strictEqual(sent["Input Mode"], "Raw Audio Bytes (Base64)");
    }),

    it("Speech to Text: the arguments hidden by Run On are the other choice's", () => {
        const { args } = new SpeechToText();
        const names = positions => positions.map(i => args[i].name);
        const [local, gcloud] = args[0].value;
        assert.deepStrictEqual(names(local.on), ["Local Model", "Language", "Task", "Device"]);
        assert.deepStrictEqual(names(gcloud.on), ["Language Codes", "GCloud Model", "Location", "Label Speakers"]);
    }),
]);

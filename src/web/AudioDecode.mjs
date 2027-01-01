/**
 * Decodes audio files with the browser's own decoders, which only exist on `window`.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

/**
 * Decodes an audio file, or the sound of a video file, at the given sample rate and mixes it to
 * mono. decodeAudioData resamples to its context's rate.
 *
 * @param {ArrayBuffer} data - Detached by the browser while decoding
 * @param {number} sampleRate
 * @returns {Promise<Float32Array>}
 */
export async function decodeToMono(data, sampleRate) {
    const context = new OfflineAudioContext(1, 1, sampleRate);
    const decoded = await context.decodeAudioData(data);
    const mono = new Float32Array(decoded.length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
        const channel = decoded.getChannelData(c);
        for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels;
    }
    return mono;
}

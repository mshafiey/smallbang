import { describe, it, expect } from "vitest";
import { bytesToBase64, base64ToBytes } from "./bytes";
import { encodeWav, decodeWav } from "smallbang-sound-engine";

describe("clip byte transport across the webview postMessage boundary", () => {
  it("round-trips arbitrary bytes through base64", () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 200, 255, 0x52, 0x49, 0x46, 0x46]);
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });

  it("survives a JSON round-trip (worst case for the postMessage boundary) and still decodes", () => {
    // A real 16-bit PCM WAV (a short ramp) is what a clip layer carries.
    const samples = new Float32Array(2048);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i / 20) * 0.5;
    const wav = new Uint8Array(encodeWav(samples, 44100));

    // The bug: a Uint8Array does NOT survive a JSON-like boundary — it becomes a plain
    // object, and `new Uint8Array(obj)` is empty, so decodeWav throws "no data chunk found".
    const mangled = JSON.parse(JSON.stringify(wav)); // simulates the lossy boundary
    expect(() => decodeWav(new Uint8Array(mangled))).toThrow();

    // The fix: carry the bytes as a base64 string, which JSON round-trips losslessly.
    const transported: string = JSON.parse(JSON.stringify(bytesToBase64(wav)));
    const decoded = decodeWav(base64ToBytes(transported));
    expect(decoded.samples.length).toBe(samples.length);
    expect(decoded.sampleRate).toBe(44100);
  });

  it("handles large buffers without call-stack overflow", () => {
    const bytes = new Uint8Array(300_000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = i & 0xff;
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });
});

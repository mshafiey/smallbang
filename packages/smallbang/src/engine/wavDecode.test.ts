import { describe, it, expect } from "vitest";
import { encodeWav, decodeWav } from "./wav";

describe("decodeWav", () => {
  it("round-trips encodeWav (within int16 quantization)", () => {
    const original = new Float32Array([0, 0.5, -0.5, 0.999, -0.999]);
    const decoded = decodeWav(encodeWav(original, 22050));
    expect(decoded.sampleRate).toBe(22050);
    expect(decoded.samples.length).toBe(original.length);
    for (let i = 0; i < original.length; i++) {
      expect(decoded.samples[i]).toBeCloseTo(original[i], 3);
    }
  });

  it("accepts a Uint8Array", () => {
    const bytes = new Uint8Array(encodeWav(new Float32Array([0.25]), 8000));
    const decoded = decodeWav(bytes);
    expect(decoded.samples[0]).toBeCloseTo(0.25, 3);
    expect(decoded.sampleRate).toBe(8000);
  });

  it("decodes a file with an extra metadata chunk before data", () => {
    // Build: RIFF/WAVE + fmt(16) + a LIST chunk(4) + data with two int16 samples.
    const pcm = [16000, -16000];
    const total = 12 + 8 + 16 + 8 + 4 + 8 + pcm.length * 2;
    const buf = new ArrayBuffer(total);
    const v = new DataView(buf);
    const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, total - 8, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);      // PCM
    v.setUint16(22, 1, true);      // mono
    v.setUint32(24, 32000, true);  // sample rate
    v.setUint32(28, 64000, true);  // byte rate
    v.setUint16(32, 2, true);      // block align
    v.setUint16(34, 16, true);     // bits
    str(36, "LIST"); v.setUint32(40, 4, true); str(44, "INFO");
    str(48, "data"); v.setUint32(52, pcm.length * 2, true);
    v.setInt16(56, pcm[0], true); v.setInt16(58, pcm[1], true);
    const decoded = decodeWav(buf);
    expect(decoded.sampleRate).toBe(32000);
    expect(decoded.samples.length).toBe(2);
    expect(decoded.samples[0]).toBeCloseTo(16000 / 32768, 4);
  });
});

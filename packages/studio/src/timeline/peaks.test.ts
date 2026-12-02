import { describe, it, expect } from "vitest";
import { encodeWav } from "smallbang-sound-engine";
import { computePeaks, deriveClipAsset } from "./peaks";

describe("computePeaks", () => {
  it("interleaves per-bucket min/max", () => {
    const s = new Float32Array([0.5, -0.5, 0.25, -0.25]);
    expect(Array.from(computePeaks(s, 2))).toEqual([-0.5, 0.5, -0.25, 0.25]);
  });
  it("clamps bucket count to the sample count", () => {
    expect(computePeaks(new Float32Array([1, -1]), 1024).length).toBe(4); // 2 buckets
  });
  it("empty input → empty output", () => {
    expect(computePeaks(new Float32Array(0)).length).toBe(0);
  });
  it("buckets 0 clamps to one min/max pair", () => {
    expect(computePeaks(new Float32Array([0.5, -0.5]), 0).length).toBe(2); // one bucket
  });
  it("negative buckets clamp to one min/max pair (no RangeError)", () => {
    expect(computePeaks(new Float32Array([0.5, -0.5]), -8).length).toBe(2);
  });
});

describe("deriveClipAsset", () => {
  it("decodes, reports duration, computes peaks", () => {
    const s = new Float32Array(8000).fill(0.5);
    const a = deriveClipAsset(new Uint8Array(encodeWav(s, 8000)), 16);
    expect(a.durationSec).toBeCloseTo(1, 5);
    expect(a.peaks.length).toBe(32);
    expect(a.peaks[1]).toBeCloseTo(0.5, 2); // 16-bit quantized
  });
  it("throws on garbage bytes", () => {
    expect(() => deriveClipAsset(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

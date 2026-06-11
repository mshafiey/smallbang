import { describe, it, expect } from "vitest";
import { DuckFollower, offlineDuckGain } from "./duck";

const SR = 44100;
const TAU = 0.12;

describe("DuckFollower (offline precompute)", () => {
  it("is all-zero when no kick onsets are registered", () => {
    const env = new DuckFollower(SR).precompute(1000);
    expect(env.every((v) => v === 0)).toBe(true);
  });

  it("jumps to 1 at an onset and decays toward 0 with τ = 120 ms", () => {
    const f = new DuckFollower(SR);
    f.addOnset(100);
    const env = f.precompute(SR); // 1 s
    expect(env[100]).toBe(1);
    // After τ seconds the exponential decay has fallen to ~1/e.
    const atTau = env[100 + Math.round(TAU * SR)];
    expect(atTau).toBeGreaterThan(0.34);
    expect(atTau).toBeLessThan(0.39);
    // Strictly decreasing after the onset.
    expect(env[200]).toBeLessThan(env[150]);
  });

  it("re-triggers to 1 at a later onset", () => {
    const f = new DuckFollower(SR);
    f.addOnset(0);
    const second = Math.round(0.6 * SR); // 0.6 s ≈ 5τ later → first hit has decayed near 0
    f.addOnset(second);
    const env = f.precompute(SR);
    expect(env[second]).toBe(1);
    expect(env[second - 1]).toBeLessThan(0.05); // first hit had decayed away before the re-trigger
  });
});

describe("offlineDuckGain", () => {
  it("returns undefined for amt <= 0 (plain path)", () => {
    const env = new Float32Array(10);
    expect(offlineDuckGain(env, 0)).toBeUndefined();
    expect(offlineDuckGain(env, -1)).toBeUndefined();
  });

  it("maps g via (1 − amt·g) and clamps amt to 0..1", () => {
    const env = new Float32Array([0, 0.5, 1]);
    const gain = offlineDuckGain(env, 0.8)!;
    expect(gain(0)).toBeCloseTo(1, 6);       // g=0 → no duck
    expect(gain(1)).toBeCloseTo(1 - 0.8 * 0.5, 6);
    expect(gain(2)).toBeCloseTo(1 - 0.8, 6); // g=1 → full duck (0.2)
    // out-of-range index → neutral
    expect(gain(99)).toBe(1);
  });
});

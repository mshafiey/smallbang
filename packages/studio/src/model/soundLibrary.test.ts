import { describe, it, expect } from "vitest";
import { LANGUAGE_CATALOG } from "smallbang-sound-engine";
import { WAVE_CARDS, CATEGORIES, voiceOf, canonicalSource } from "./soundLibrary";

describe("soundLibrary", () => {
  it("every catalog preset appears in exactly one category (drift guard)", () => {
    const all = CATEGORIES.flatMap((c) => c.presets);
    expect(all.length).toBe(new Set(all).size);           // no duplicates across categories
    expect([...all].sort()).toEqual([...LANGUAGE_CATALOG.presets].sort()); // full coverage
  });
  it("wave cards are the four canonical waves", () => {
    expect([...WAVE_CARDS].sort()).toEqual([...LANGUAGE_CATALOG.waves].sort());
  });
  it("voiceOf: wave -> synth, synth preset -> synth, drum preset -> sample", () => {
    expect(voiceOf("sine")).toBe("synth");
    expect(voiceOf("preset pluck")).toBe("synth");
    expect(voiceOf("preset kick808")).toBe("sample");
    expect(voiceOf("sample 808clap")).toBe("sample");
  });
  it("canonicalSource: resolves wave aliases and normalizes whitespace/case", () => {
    expect(canonicalSource("saw")).toBe("sawtooth");
    expect(canonicalSource("tri")).toBe("triangle");
    expect(canonicalSource("Preset  Pluck")).toBe("preset pluck");
    expect(canonicalSource("sine")).toBe("sine");
  });
});

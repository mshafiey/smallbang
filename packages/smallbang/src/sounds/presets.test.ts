import { describe, it, expect } from "vitest";
import { PRESETS, KITS } from "./presets";

describe("preset library", () => {
  it("every preset is a valid synth or sample instrument", () => {
    for (const [name, spec] of Object.entries(PRESETS)) {
      if (spec.voice === "sample") {
        expect(spec.sample, name).toBeTruthy();
      } else {
        expect(spec.voice, name).toBe("synth");
        expect(spec.wave, name).toBeTruthy();
      }
    }
  });

  it("every kit references existing presets", () => {
    for (const [kit, mapping] of Object.entries(KITS)) {
      for (const [track, preset] of Object.entries(mapping)) {
        expect(PRESETS[preset], `${kit}.${track} -> ${preset}`).toBeDefined();
      }
    }
  });

  it("ships the documented presets and kits", () => {
    expect(Object.keys(PRESETS)).toEqual(
      expect.arrayContaining(["pluck", "reese", "sub", "stab", "softpad", "brightlead", "bell", "organ"]),
    );
    expect(Object.keys(PRESETS)).toEqual(
      expect.arrayContaining(["kick808", "snare808", "hat808", "clap808"]),
    );
    expect(Object.keys(KITS)).toEqual(expect.arrayContaining(["synthwave", "house", "chip", "808"]));
  });

  it("ships the phase 5 presets with their defining params", () => {
    expect(Object.keys(PRESETS)).toEqual(
      expect.arrayContaining(["supersaw", "wobblebass", "epiano", "choir"]),
    );

    const supersaw = PRESETS.supersaw;
    expect(supersaw.wave).toBe("sawtooth");
    expect(supersaw.unison).toBe(5);
    expect(supersaw.detune).toBe(18);
    expect(supersaw.cutoff).toBe(2600);

    const wobblebass = PRESETS.wobblebass;
    expect(wobblebass.wave).toBe("sawtooth");
    expect(wobblebass.octaveShift).toBe(-1);
    expect(wobblebass.wobble).toBe(4);
    expect(wobblebass.drive).toBeCloseTo(0.3);
    expect(wobblebass.resonance).toBe(6);

    const epiano = PRESETS.epiano;
    expect(epiano.wave).toBe("sine");
    expect(epiano.fm).toBeCloseTo(0.35);
    expect(epiano.cutoff).toBe(2200);

    const choir = PRESETS.choir;
    expect(choir.wave).toBe("triangle");
    expect(choir.unison).toBe(3);
    expect(choir.detune).toBe(10);
    expect(choir.chorus).toBeCloseTo(0.6);
    expect(choir.reverbSend).toBeCloseTo(0.35);
  });
});

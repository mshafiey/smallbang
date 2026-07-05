import { describe, it, expect } from "vitest";
import { structuralFingerprint } from "./structuralFingerprint";

const BASE = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0', '  at 8 gain -3',
  'layer drums = "d.track"', '  at 0', 'mix', '  vox gain 0 pan 0.2', 'master limit -1dB'].join("\n") + "\n";

describe("structuralFingerprint", () => {
  it("is stable for identical text", () => {
    expect(structuralFingerprint(BASE)).toBe(structuralFingerprint(BASE));
  });
  it("ignores mix-block gain/pan and the master LEVEL (those update live)", () => {
    const mixed = BASE.replace("vox gain 0 pan 0.2", "vox gain -6 pan -0.8");
    expect(structuralFingerprint(mixed)).toBe(structuralFingerprint(BASE));
    const level = BASE.replace("master limit -1dB", "master limit -4dB");
    expect(structuralFingerprint(level)).toBe(structuralFingerprint(BASE));
  });
  it("changes when master is REMOVED (no live path for presence)", () => {
    const gone = BASE.replace("master limit -1dB\n", "");
    expect(structuralFingerprint(gone)).not.toBe(structuralFingerprint(BASE));
  });
  it("changes on every placement-affecting edit", () => {
    for (const [from, to] of [
      ["at 8 gain -3", "at 9 gain -3"],          // move
      ["at 8 gain -3", "at 8 gain -4"],          // placement gain (baked into slots)
      ["at 8 gain -3", "at 8 gain -3 loop"],     // loop flag
      ["at 8 gain -3", "at 8 gain -3 trim 0 2"], // trim
      ["bpm 120", "bpm 100"],                    // bpm re-bakes everything
      ['layer vox = clip "v.wav"', 'layer vox = clip "w.wav"'], // file
    ] as const) {
      expect(structuralFingerprint(BASE.replace(from, to)), `${from} → ${to}`).not.toBe(structuralFingerprint(BASE));
    }
  });
  it("changes on layer add/remove/reorder", () => {
    const removed = BASE.replace('layer drums = "d.track"\n  at 0\n', "");
    expect(structuralFingerprint(removed)).not.toBe(structuralFingerprint(BASE));
    const added = BASE.replace("mix\n", 'layer extra = clip "x.wav"\n  at 4\nmix\n');
    expect(structuralFingerprint(added)).not.toBe(structuralFingerprint(BASE));
    const reordered = ['bpm 120', 'layer drums = "d.track"', '  at 0',
      'layer vox = clip "v.wav"', '  at 0', '  at 8 gain -3',
      'mix', '  vox gain 0 pan 0.2', 'master limit -1dB'].join("\n") + "\n";
    expect(structuralFingerprint(reordered)).not.toBe(structuralFingerprint(BASE));
  });
  it("returns null while the text does not parse", () => {
    expect(structuralFingerprint("layer broken ===")).toBeNull();
  });
});

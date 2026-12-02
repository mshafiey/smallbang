import { describe, it, expect } from "vitest";
import { parseProject } from "smallbang-sound-engine";
import { deriveProjectModel, serializeProject } from "./projectModel";

const SB = `# my project
bpm 120

layer drums = "drums.track"
layer vox   = clip "vox.wav" at 0

mix
  drums gain 0dB pan 0
  vox   gain -3dB pan 0.2

master limit -1dB
`;

describe("deriveProjectModel", () => {
  it("derives layers, gain/pan, master, bpm, and header", () => {
    const m = deriveProjectModel(SB);
    expect(m.valid).toBe(true);
    expect(m.layers.map((l) => l.name)).toEqual(["drums", "vox"]);
    expect(m.layers[0].kind).toBe("note");
    expect(m.layers[1].kind).toBe("clip");
    expect(m.layers[1].gain).toBe(-3);
    expect(m.layers[1].pan).toBeCloseTo(0.2);
    expect(m.layers[1].gainLoc).toBeTruthy();
    expect(m.master).toBe(-1);
    expect(m.bpm).toBe(120);
    expect(m.headerLines.join("\n")).toContain("# my project");
    expect(m.layers[0].rawLine).toBe(`layer drums = "drums.track"`);
  });
  it("is invalid for non-project text but never throws", () => {
    expect(deriveProjectModel("kick x...").valid).toBe(false);
  });
  it("rawLine captures a layer's placement block so re-serialization keeps it", () => {
    const sb = [`bpm 120`, `layer vox = clip "vox.wav"`, `  at 0 loop`, `  at 8 gain -3`, `layer d = "d.track"`].join("\n") + "\n";
    const m = deriveProjectModel(sb);
    expect(m.layers[0].rawLine).toBe([`layer vox = clip "vox.wav"`, `  at 0 loop`, `  at 8 gain -3`].join("\n"));
    expect(m.layers[1].rawLine).toBe(`layer d = "d.track"`);
  });
});

describe("serializeProject", () => {
  it("round-trips: serialize → parseProject yields the same layers/gain/pan/master", () => {
    const m = deriveProjectModel(SB);
    const out = serializeProject(m);
    const { spec, errors } = parseProject(out);
    expect(errors).toEqual([]);
    expect(spec!.layers.map((l) => l.name)).toEqual(["drums", "vox"]);
    expect(spec!.layers[1].gain).toBe(-3);
    expect(spec!.master?.limitDb).toBe(-1);
    expect(out).toContain("# my project"); // header preserved
  });
  it("preserves placement blocks through a structural re-serialize", () => {
    const sb = [`bpm 120`, `layer vox = clip "vox.wav"`, `  at 0 loop`, `  at 8 gain -3`].join("\n") + "\n";
    const out = serializeProject(deriveProjectModel(sb));
    const { spec, errors } = parseProject(out);
    expect(errors).toEqual([]);
    expect(spec!.layers[0].placements).toEqual([{ atBeat: 0, loop: true }, { atBeat: 8, gain: -3 }]);
  });
});

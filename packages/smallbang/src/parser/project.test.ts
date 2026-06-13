import { describe, it, expect } from "vitest";
import { parseProject, isProject } from "./project";

const PROJ = [
  "bpm 120",
  'layer drums = "drums.track"',
  'layer vocal = clip "vocal.wav" at 0',
  'layer fx = clip "riser.mp3" at 28 gain -6dB',
  "mix",
  "  drums gain 0 pan 0",
  "  vocal gain -3dB pan 0",
  "master limit -1dB",
].join("\n");

describe("parseProject", () => {
  it("isProject detects a layer line", () => {
    expect(isProject(PROJ)).toBe(true);
    expect(isProject("bpm 120\nkick x x x x")).toBe(false);
  });
  it("parses note + clip layers, mix, master", () => {
    const { spec, errors } = parseProject(PROJ);
    expect(errors).toEqual([]);
    expect(spec!.bpm).toBe(120);
    const drums = spec!.layers.find((l) => l.name === "drums")!;
    expect(drums).toMatchObject({ kind: "note", file: "drums.track", gain: 0, pan: 0 });
    const vocal = spec!.layers.find((l) => l.name === "vocal")!;
    expect(vocal).toMatchObject({ kind: "clip", file: "vocal.wav", atBeat: 0, gain: -3 });
    const fx = spec!.layers.find((l) => l.name === "fx")!;
    expect(fx).toMatchObject({ kind: "clip", file: "riser.mp3", atBeat: 28, gain: -6 });
    expect(spec!.master).toEqual({ limitDb: -1 });
  });
  it("clip at with seconds suffix", () => {
    const { spec } = parseProject('layer v = clip "v.wav" at 1.5s');
    const v = spec!.layers[0];
    expect(v).toMatchObject({ kind: "clip", atSeconds: 1.5 });
  });
  it("errors on a malformed layer line", () => {
    expect(parseProject("layer broken").errors.length).toBeGreaterThan(0);
  });
});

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
    expect(vocal).toMatchObject({ kind: "clip", file: "vocal.wav", gain: -3 });
    expect(vocal.placements[0]).toMatchObject({ atBeat: 0 });
    const fx = spec!.layers.find((l) => l.name === "fx")!;
    expect(fx).toMatchObject({ kind: "clip", file: "riser.mp3", gain: -6 });
    expect(fx.placements[0]).toMatchObject({ atBeat: 28 });
    expect(spec!.master).toEqual({ limitDb: -1 });
  });
  it("clip at with seconds suffix", () => {
    const { spec } = parseProject('layer v = clip "v.wav" at 1.5s');
    const v = spec!.layers[0];
    expect(v).toMatchObject({ kind: "clip" });
    expect(v.placements[0]).toMatchObject({ atSeconds: 1.5 });
  });
  it("errors on a malformed layer line", () => {
    expect(parseProject("layer broken").errors.length).toBeGreaterThan(0);
  });
});

describe("parseProject provenance", () => {
  const slice = (span: { line: number; startCol: number; endCol: number }) =>
    PROJ.split("\n")[span.line - 1].slice(span.startCol, span.endCol);

  it("default (no flag) sets no loc", () => {
    const { spec } = parseProject(PROJ);
    for (const l of spec!.layers) expect(l.loc).toBeUndefined();
    expect(spec!.mixLocs).toBeUndefined();
    expect(spec!.masterLoc).toBeUndefined();
  });

  it("layer loc slices to its line", () => {
    const { spec } = parseProject(PROJ, { source: true });
    const drums = spec!.layers.find((l) => l.name === "drums")!;
    expect(slice(drums.loc!)).toBe('layer drums = "drums.track"');
    const fx = spec!.layers.find((l) => l.name === "fx")!;
    expect(slice(fx.loc!)).toBe('layer fx = clip "riser.mp3" at 28 gain -6dB');
  });

  it("mix value spans slice to the numbers", () => {
    const { spec } = parseProject(PROJ, { source: true });
    expect(slice(spec!.mixLocs!["vocal.gain"])).toBe("-3dB");
    expect(slice(spec!.mixLocs!["vocal.pan"])).toBe("0");
    expect(slice(spec!.mixLocs!["drums.gain"])).toBe("0");
  });

  it("master loc slices to the limit value", () => {
    const { spec } = parseProject(PROJ, { source: true });
    expect(slice(spec!.masterLoc!)).toBe("-1dB");
  });
});

describe("placement blocks", () => {
  it("parses a clip placement block with per-placement options", () => {
    const text = [
      `bpm 120`,
      `layer vox = clip "vox.wav"`,
      `  at 0`,
      `  at 8 gain -3`,
      `  at 16 trim 0 2 fade out 0.5`,
      `  at 24 loop`,
    ].join("\n");
    const { spec, errors } = parseProject(text);
    expect(errors).toEqual([]);
    const vox = spec!.layers[0];
    expect(vox.kind).toBe("clip");
    expect(vox.placements).toEqual([
      { atBeat: 0 },
      { atBeat: 8, gain: -3 },
      { atBeat: 16, trim: { startBeat: 0, endBeat: 2 }, fade: { dir: "out", seconds: 0.5 } },
      { atBeat: 24, loop: true },
    ]);
  });

  it("note layers take placement blocks (at + gain only)", () => {
    const text = [`layer d = "d.track"`, `  at 0`, `  at 32 gain -2dB`].join("\n");
    const { spec, errors } = parseProject(text);
    expect(errors).toEqual([]);
    expect(spec!.layers[0].placements).toEqual([{ atBeat: 0 }, { atBeat: 32, gain: -2 }]);
  });

  it("clip-only params on a note-layer at line error", () => {
    const { errors } = parseProject([`layer d = "d.track"`, `  at 0 loop`].join("\n"));
    expect(errors[0].message).toMatch(/only 'at' and 'gain'/);
    expect(errors[0].line).toBe(2);
  });

  it("inline form still parses as one placement; lane gain/pan stay on the layer", () => {
    const { spec, errors } = parseProject(`layer v = clip "v.wav" at 4s gain -2 pan 0.3 loop`);
    expect(errors).toEqual([]);
    const v = spec!.layers[0];
    expect(v.gain).toBe(-2);           // lane gain (unchanged old meaning)
    expect(v.pan).toBe(0.3);
    expect(v.placements).toEqual([{ atSeconds: 4, loop: true }]);
  });

  it("a layer with no at anywhere defaults to one placement at beat 0", () => {
    const { spec } = parseProject(`layer d = "d.track"`);
    expect(spec!.layers[0].placements).toEqual([{ atBeat: 0 }]);
  });

  it("inline placement options + an at-block is an error", () => {
    const { errors } = parseProject([`layer v = clip "v.wav" at 0`, `  at 8`].join("\n"));
    expect(errors[0].message).toMatch(/both inline placement options and an at-block/);
  });

  it("an indented at line with no open layer errors", () => {
    const { errors } = parseProject([`bpm 120`, `  at 0`].join("\n"));
    expect(errors[0].message).toMatch(/outside a layer block/);
  });

  it("mix block still works after a placement block", () => {
    const text = [`layer v = clip "v.wav"`, `  at 0`, `mix`, `  v gain -6 pan 0.1`].join("\n");
    const { spec, errors } = parseProject(text);
    expect(errors).toEqual([]);
    expect(spec!.layers[0].gain).toBe(-6);
    expect(spec!.layers[0].pan).toBe(0.1);
  });

  it("records placement source spans", () => {
    const text = [`layer v = clip "v.wav"`, `  at 8 gain -3 trim 0 2 fade out 0.5 loop`].join("\n");
    const { spec } = parseProject(text, { source: true });
    const locs = spec!.layers[0].placements[0].locs!;
    expect(locs.line).toBe(2);
    // "  at 8 gain -3 trim 0 2 fade out 0.5 loop"
    //  0123456789...
    expect(locs.at).toEqual({ line: 2, startCol: 5, endCol: 6 });        // "8"
    expect(locs.gain).toEqual({ line: 2, startCol: 12, endCol: 14 });    // "-3"
    expect(locs.trim).toEqual({ line: 2, startCol: 20, endCol: 23 });    // "0 2"
    expect(locs.fade).toEqual({ line: 2, startCol: 29, endCol: 36 });    // "out 0.5"
    expect(locs.loop).toEqual({ line: 2, startCol: 37, endCol: 41 });    // "loop"
  });

  it("inline placement gets locs on the layer line too", () => {
    const { spec } = parseProject(`layer v = clip "v.wav" at 8`, { source: true });
    const locs = spec!.layers[0].placements[0].locs!;
    expect(locs.line).toBe(1);
    expect(locs.at).toEqual({ line: 1, startCol: 26, endCol: 27 });      // "8"
  });
});

import { describe, it, expect } from "vitest";
import { parseProject } from "smallbang-sound-engine";
import { deriveTimelineModel, type AssetEntry } from "./timelineModel";

const clipOk = (durationSec: number): AssetEntry =>
  ({ status: "ok", kind: "clip", durationSec, peaks: new Float32Array([0, 0]) });
const noteOk = (lengthBeats: number): AssetEntry =>
  ({ status: "ok", kind: "note", lengthBeats, preview: { rows: [], cols: 0, cells: [] } });

function model(sb: string, assets: Record<string, AssetEntry | undefined>) {
  const { spec, errors } = parseProject(sb, { source: true });
  expect(errors).toEqual([]);
  return deriveTimelineModel(spec!, (rel) => assets[rel]);
}

describe("deriveTimelineModel", () => {
  it("clip windows: duration→beats, overlap-cut by the next placement", () => {
    // 120 bpm → 1 beat = 0.5 s; 2 s clip = 4 beats. Placements at 0 and 2 → first cut to 2.
    const m = model([`bpm 120`, `layer v = clip "v.wav"`, `  at 0`, `  at 2`].join("\n"),
      { "v.wav": clipOk(2) });
    expect(m.lanes[0].placements.map((p) => [p.atBeat, p.lengthBeats])).toEqual([[0, 2], [2, 4]]);
    expect(m.endBeat).toBe(6); // 2 + 4
  });
  it("loop runs to the next placement / project end; bodyBeats stays one body", () => {
    const m = model([`bpm 120`, `layer v = clip "v.wav"`, `  at 0 loop`, `  at 8`].join("\n"),
      { "v.wav": clipOk(0.5) }); // body = 1 beat
    expect(m.lanes[0].placements[0]).toMatchObject({ atBeat: 0, lengthBeats: 8, bodyBeats: 1, loop: true });
    expect(m.lanes[0].placements[1]).toMatchObject({ atBeat: 8, lengthBeats: 1 });
  });
  it("last loop runs to endBeat (set by another lane)", () => {
    const m = model([`bpm 120`, `layer v = clip "v.wav"`, `  at 2 loop`, `layer d = "d.track"`].join("\n"),
      { "v.wav": clipOk(0.5), "d.track": noteOk(16) });
    expect(m.endBeat).toBe(16);
    expect(m.lanes[0].placements[0].lengthBeats).toBe(14); // 16 - 2
  });
  it("trim sets the placement body", () => {
    const m = model([`bpm 120`, `layer v = clip "v.wav"`, `  at 0 trim 1 3`].join("\n"),
      { "v.wav": clipOk(10) });
    expect(m.lanes[0].placements[0]).toMatchObject({ bodyBeats: 2, lengthBeats: 2, trim: { startBeat: 1, endBeat: 3 } });
  });
  it("atSeconds converts via bpm", () => {
    const m = model([`bpm 120`, `layer v = clip "v.wav" at 3s`].join("\n"), { "v.wav": clipOk(1) });
    expect(m.lanes[0].placements[0].atBeat).toBe(6); // 3 s × 2 beats/s
  });
  it("a pending asset draws provisional 4-beat bodies and status loading", () => {
    const m = model([`bpm 120`, `layer v = clip "v.wav"`].join("\n"), {});
    expect(m.lanes[0].status).toBe("loading");
    expect(m.lanes[0].placements[0]).toMatchObject({ atBeat: 0, lengthBeats: 4 });
  });
  it("missing/error assets mark the lane; lane fader + master + bpm come through", () => {
    const sb = [`bpm 90`, `layer v = clip "v.wav"`, `layer d = "d.track"`, `mix`, `  v gain -3dB pan 0.2`, `master limit -2dB`].join("\n");
    const m = model(sb, { "v.wav": { status: "missing" }, "d.track": { status: "error", detail: "boom" } });
    expect(m.bpm).toBe(90);
    expect(m.lanes[0]).toMatchObject({ status: "missing", gainDb: -3, pan: 0.2 });
    expect(m.lanes[1].status).toBe("error");
    expect(m.masterLimitDb).toBe(-2);
  });
  it("placements sort by atBeat and carry locs + per-placement gain", () => {
    const m = model([`bpm 120`, `layer v = clip "v.wav"`, `  at 8 gain -6`, `  at 0`].join("\n"),
      { "v.wav": clipOk(0.5) });
    expect(m.lanes[0].placements.map((p) => p.atBeat)).toEqual([0, 8]);
    expect(m.lanes[0].placements[1].gainDb).toBe(-6);
    expect(m.lanes[0].placements[1].locs?.at).toBeTruthy();
  });
  it("peaks/preview attach per kind", () => {
    const peaks = new Float32Array([-1, 1]);
    const m = model([`bpm 120`, `layer v = clip "v.wav"`, `layer d = "d.track"`].join("\n"), {
      "v.wav": { status: "ok", kind: "clip", durationSec: 1, peaks },
      "d.track": noteOk(8),
    });
    expect(m.lanes[0].peaks).toBe(peaks);
    expect(m.lanes[0].preview).toBeNull();
    expect(m.lanes[1].preview).toEqual({ rows: [], cols: 0, cells: [] });
  });
  it("gainFromMix distinguishes mix-block gain from inline / absent gain", () => {
    const mix = model([`bpm 120`, `layer v = clip "v.wav"`, `mix`, `  v gain -6dB`].join("\n"), { "v.wav": clipOk(1) });
    expect(mix.lanes[0]).toMatchObject({ gainDb: -6, gainFromMix: true });
    const inline = model([`bpm 120`, `layer v = clip "v.wav" at 0 gain -6`].join("\n"), { "v.wav": clipOk(1) });
    expect(inline.lanes[0]).toMatchObject({ gainDb: -6, gainFromMix: false });
    const none = model([`bpm 120`, `layer v = clip "v.wav"`].join("\n"), { "v.wav": clipOk(1) });
    expect(none.lanes[0]).toMatchObject({ gainDb: 0, gainFromMix: false });
  });
  it("explicit-presence flags separate written gain/pan 0 from absent, and mix pan from inline", () => {
    const zero = model([`bpm 120`, `layer v = clip "v.wav" at 0 gain 0 pan 0`].join("\n"), { "v.wav": clipOk(1) });
    expect(zero.lanes[0]).toMatchObject({ gainDb: 0, gainExplicit: true, pan: 0, panExplicit: true, panFromMix: false });
    const none = model([`bpm 120`, `layer v = clip "v.wav"`].join("\n"), { "v.wav": clipOk(1) });
    expect(none.lanes[0]).toMatchObject({ gainExplicit: false, panExplicit: false, panFromMix: false });
    const mixPan = model([`bpm 120`, `layer v = clip "v.wav"`, `mix`, `  v pan 0.5`].join("\n"), { "v.wav": clipOk(1) });
    expect(mixPan.lanes[0]).toMatchObject({ pan: 0.5, panExplicit: true, panFromMix: true });
  });
  it("records atIsSeconds and the layer line", () => {
    const text = ["bpm 120", `layer vox = clip "v.wav"`, "  at 4s", `layer d = "d.track"`].join("\n");
    const { spec } = parseProject(text, { source: true });
    const m = deriveTimelineModel(spec!, () => ({ status: "ok", kind: "clip", durationSec: 2, peaks: new Float32Array([0, 0]) }));
    expect(m.lanes[0].line).toBe(2);
    expect(m.lanes[0].placements[0].atIsSeconds).toBe(true);
    expect(m.lanes[1].placements[0].atIsSeconds).toBe(false); // default placement, atBeat
  });
});

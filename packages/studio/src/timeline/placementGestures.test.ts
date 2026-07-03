import { describe, it, expect } from "vitest";
import { snapUnit, snapBeat } from "./snap";

describe("snap", () => {
  it("unit follows zoom", () => {
    expect(snapUnit(24)).toBe(1);
    expect(snapUnit(48)).toBe(0.5);
    expect(snapUnit(95)).toBe(0.5);
    expect(snapUnit(96)).toBe(0.25);
    expect(snapUnit(200)).toBe(0.25);
  });
  it("snaps to the unit and floors at 0", () => {
    expect(snapBeat(3.7, 1)).toBe(4);
    expect(snapBeat(3.7, 0.5)).toBe(3.5);
    expect(snapBeat(3.62, 0.25)).toBe(3.5);
    expect(snapBeat(-0.3, 1)).toBe(0);
  });
});

import { parseProject } from "smallbang"; // match the import specifier used by timelineModel.ts
import { deriveTimelineModel, type AssetEntry } from "./timelineModel";
import { applyEdit } from "../edit/edits";
import { movePlacement, deletePlacement, duplicatePlacement, formOf, fmtNum } from "./placementGestures";

const clipOk: AssetEntry = { status: "ok", kind: "clip", durationSec: 2, peaks: new Float32Array([0, 0]) }; // 4 beats @120
const noteOk: AssetEntry = { status: "ok", kind: "note", lengthBeats: 8, preview: { rows: ["k"], cols: 8, cells: [[0, 0]] } };
const asset = (rel: string, kind: "note" | "clip"): AssetEntry => (kind === "clip" ? clipOk : noteOk);

function ctxFor(text: string, laneIdx: number, pIdx: number) {
  const { spec, errors } = parseProject(text, { source: true });
  expect(errors).toEqual([]);
  const m = deriveTimelineModel(spec!, asset);
  return { lane: m.lanes[laneIdx], p: m.lanes[laneIdx].placements[pIdx], bpm: m.bpm };
}
function assertRoundTrip(out: string): void {
  expect(parseProject(out).errors).toEqual([]);
}

const BLOCK = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 gain -3', '  at 8 trim 1 3 fade out 0.5 loop'].join("\n") + "\n";
const INLINE = ['bpm 120', 'layer vox = clip "v.wav" at 4 gain -3'].join("\n") + "\n";
const BARE = ['bpm 120', 'layer d = "d.track"'].join("\n") + "\n";

describe("movePlacement", () => {
  it("block form: replaces only the at value token", () => {
    const out = applyEdit(BLOCK, movePlacement(ctxFor(BLOCK, 0, 1), 12)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 gain -3', '  at 12 trim 1 3 fade out 0.5 loop'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inline form: replaces the at value on the layer line", () => {
    const out = applyEdit(INLINE, movePlacement(ctxFor(INLINE, 0, 0), 2)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav" at 2 gain -3'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("seconds unit is preserved", () => {
    const secs = ['bpm 120', 'layer vox = clip "v.wav"', '  at 4s'].join("\n") + "\n";
    const out = applyEdit(secs, movePlacement(ctxFor(secs, 0, 0), 8)!); // 8 beats @120 = 4s
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 4s'].join("\n") + "\n");
    const out2 = applyEdit(secs, movePlacement(ctxFor(secs, 0, 0), 10)!); // 10 beats = 5s
    expect(out2).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 5s'].join("\n") + "\n");
  });
  it("default placement: materializes an at line under the layer", () => {
    const out = applyEdit(BARE, movePlacement(ctxFor(BARE, 0, 0), 4)!);
    expect(out).toBe(['bpm 120', 'layer d = "d.track"', '  at 4'].join("\n") + "\n");
    assertRoundTrip(out);
  });
});

describe("deletePlacement", () => {
  it("block form: deletes the at line", () => {
    const out = applyEdit(BLOCK, deletePlacement(ctxFor(BLOCK, 0, 0))!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 8 trim 1 3 fade out 0.5 loop'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inline form: rewrites the layer line to bare form", () => {
    const out = applyEdit(INLINE, deletePlacement(ctxFor(INLINE, 0, 0))!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("default placement: no-op (nothing in the text to delete)", () => {
    expect(deletePlacement(ctxFor(BARE, 0, 0))).toBeNull();
  });
});

describe("duplicatePlacement", () => {
  it("block form: inserts a new at line with all params after the source", () => {
    const out = applyEdit(BLOCK, duplicatePlacement(ctxFor(BLOCK, 0, 1), 16)!);
    // placement 1 (`at 8 trim 1 3 fade out 0.5 loop`) has no gain, so the duplicate carries no gain either.
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 gain -3',
      '  at 8 trim 1 3 fade out 0.5 loop', '  at 16 trim 1 3 fade out 0.5 loop'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inline form: converts to block form + insert as ONE edit, folding the genuinely-inline gain", () => {
    const e = duplicatePlacement(ctxFor(INLINE, 0, 0), 12)!;
    expect("line" in e && !("afterLine" in e)).toBe(true); // single TextEdit
    const out = applyEdit(INLINE, e);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 4 gain -3', '  at 12 gain -3'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inline form with a mix-block gain: fold is suppressed so the mix gain isn't double-counted", () => {
    // Inline gain and mix gain share layer.gain; the mix block survives the inline→block conversion, so
    // folding lane.gainDb (= the mix value) would stack a second gain on top of it. The placement lines
    // must carry NO gain; the surviving mix block stays the single gain source.
    const INLINE_MIX = ['bpm 120', 'layer vox = clip "v.wav" at 4 gain -3', 'mix', '  vox gain -6dB'].join("\n") + "\n";
    const out = applyEdit(INLINE_MIX, duplicatePlacement(ctxFor(INLINE_MIX, 0, 0), 12)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 4', '  at 12', 'mix', '  vox gain -6dB'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("default placement: materializes both the original and the copy", () => {
    const out = applyEdit(BARE, duplicatePlacement(ctxFor(BARE, 0, 0), 8)!);
    expect(out).toBe(['bpm 120', 'layer d = "d.track"', '  at 0', '  at 8'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("note-lane duplicate carries gain only", () => {
    const t = ['bpm 120', 'layer d = "d.track"', '  at 0 gain -6'].join("\n") + "\n";
    const out = applyEdit(t, duplicatePlacement(ctxFor(t, 0, 0), 8)!);
    expect(out).toBe(['bpm 120', 'layer d = "d.track"', '  at 0 gain -6', '  at 8 gain -6'].join("\n") + "\n");
    assertRoundTrip(out);
  });
});

describe("formOf", () => {
  it("classifies inline, block, and default placements", () => {
    expect(formOf(ctxFor(INLINE, 0, 0).lane, ctxFor(INLINE, 0, 0).p)).toBe("inline");
    expect(formOf(ctxFor(BLOCK, 0, 0).lane, ctxFor(BLOCK, 0, 0).p)).toBe("block");
    expect(formOf(ctxFor(BARE, 0, 0).lane, ctxFor(BARE, 0, 0).p)).toBe("default"); // no locs → default
  });
});

describe("fmtNum", () => {
  it("prints integers bare and rounds fractionals to 4 decimals", () => {
    expect(fmtNum(4)).toBe("4");
    expect(fmtNum(-3)).toBe("-3");
    expect(fmtNum(0.5)).toBe("0.5");
    expect(fmtNum(1 / 3)).toBe("0.3333");
    expect(fmtNum(2.00001)).toBe("2"); // rounds and drops trailing zeros
  });
});

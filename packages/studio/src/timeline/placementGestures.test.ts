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

import { parseProject } from "smallbang-sound-engine"; // match the import specifier used by timelineModel.ts
import { deriveTimelineModel, type AssetEntry } from "./timelineModel";
import { applyEdit } from "../edit/edits";
import { movePlacement, deletePlacement, duplicatePlacement, formOf, fmtNum } from "./placementGestures";
import { setTrim, insertLoop, removeLoop, setFade, MIN_TRIM_BEATS } from "./placementGestures";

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
  it("inline pan moves to a mix block on inline→block conversion (pan is illegal on at-lines)", () => {
    const IP = ['bpm 120', 'layer vox = clip "v.wav" at 4 pan 0.5'].join("\n") + "\n";
    const out = applyEdit(IP, duplicatePlacement(ctxFor(IP, 0, 0), 12)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 4', '  at 12', 'mix', '  vox pan 0.5'].join("\n") + "\n");
    assertRoundTrip(out);
    const { spec } = parseProject(out);
    expect(spec!.layers[0].pan).toBe(0.5); // the value survives, not just the parse
  });
  it("a mix-block pan is NOT re-emitted (the surviving mix block already carries it)", () => {
    const MP = ['bpm 120', 'layer vox = clip "v.wav" at 4', 'mix', '  vox pan -0.25'].join("\n") + "\n";
    const out = applyEdit(MP, duplicatePlacement(ctxFor(MP, 0, 0), 12)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 4', '  at 12', 'mix', '  vox pan -0.25'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("explicit inline `gain 0` survives the conversion (presence, not value, drives the fold)", () => {
    const G0 = ['bpm 120', 'layer vox = clip "v.wav" at 4 gain 0'].join("\n") + "\n";
    const out = applyEdit(G0, duplicatePlacement(ctxFor(G0, 0, 0), 12)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 4 gain 0', '  at 12 gain 0'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("gestures are null when the layer has no source line (parsed without source locs)", () => {
    const { spec, errors } = parseProject(BARE); // no {source:true} → no locs anywhere
    expect(errors).toEqual([]);
    const m = deriveTimelineModel(spec!, asset);
    const ctx = { lane: m.lanes[0], p: m.lanes[0].placements[0], bpm: m.bpm };
    expect(m.lanes[0].line).toBeNull();
    expect(movePlacement(ctx, 4)).toBeNull();
    expect(duplicatePlacement(ctx, 4)).toBeNull();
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

const PLAIN = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0'].join("\n") + "\n";
const TRIMMED = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 trim 1 3'].join("\n") + "\n";
const LOOPED = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 loop', '  at 16'].join("\n") + "\n";
const FADED = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 fade out 0.5'].join("\n") + "\n";

describe("setTrim", () => {
  it("exposes the minimum trim window width used by callers to clamp", () => {
    expect(MIN_TRIM_BEATS).toBe(0.25);
  });
  it("replaces existing trim value tokens only", () => {
    const out = applyEdit(TRIMMED, setTrim(ctxFor(TRIMMED, 0, 0), 0.5, 2.5)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 trim 0.5 2.5'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inserts trim after the at value when absent", () => {
    const out = applyEdit(PLAIN, setTrim(ctxFor(PLAIN, 0, 0), 1, 4)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 trim 1 4'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inline form: inserts trim on the layer line after the at value", () => {
    const out = applyEdit(INLINE, setTrim(ctxFor(INLINE, 0, 0), 1, 3)!);
    // inline gain routes to the lane (no locs.gain), so the anchor is the at value.
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav" at 4 trim 1 3 gain -3'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inserts keep the canonical order at gain trim fade loop", () => {
    const G = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 gain -3'].join("\n") + "\n";
    const a = applyEdit(G, setTrim(ctxFor(G, 0, 0), 1, 3)!);
    expect(a).toContain("  at 0 gain -3 trim 1 3");
    const T = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 trim 1 3'].join("\n") + "\n";
    const b = applyEdit(T, setFade(ctxFor(T, 0, 0), "in", 0.2)!);
    expect(b).toContain("  at 0 trim 1 3 fade in 0.2");
    const F = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 fade in 0.2'].join("\n") + "\n";
    const c = applyEdit(F, insertLoop(ctxFor(F, 0, 0))!);
    expect(c).toContain("  at 0 fade in 0.2 loop");
    [a, b, c].forEach(assertRoundTrip);
  });
  it("null on note lanes and default placements", () => {
    expect(setTrim(ctxFor(BARE, 0, 0), 0, 4)).toBeNull();
    const noteAt = ['bpm 120', 'layer d = "d.track"', '  at 0'].join("\n") + "\n";
    expect(setTrim(ctxFor(noteAt, 0, 0), 0, 4)).toBeNull();
  });
});

describe("loop", () => {
  it("insertLoop appends after trim when present, after at otherwise", () => {
    const a = applyEdit(TRIMMED, insertLoop(ctxFor(TRIMMED, 0, 0))!);
    expect(a).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 trim 1 3 loop'].join("\n") + "\n");
    const b = applyEdit(PLAIN, insertLoop(ctxFor(PLAIN, 0, 0))!);
    expect(b).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 loop'].join("\n") + "\n");
    assertRoundTrip(a); assertRoundTrip(b);
  });
  it("insertLoop is null when already looping; removeLoop null when not", () => {
    expect(insertLoop(ctxFor(LOOPED, 0, 0))).toBeNull();
    expect(removeLoop(ctxFor(PLAIN, 0, 0))).toBeNull();
  });
  it("removeLoop deletes the keyword and its leading space", () => {
    const out = applyEdit(LOOPED, removeLoop(ctxFor(LOOPED, 0, 0))!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0', '  at 16'].join("\n") + "\n");
    assertRoundTrip(out);
  });
});

describe("setFade", () => {
  it("replaces the existing fade span (dir + value)", () => {
    const out = applyEdit(FADED, setFade(ctxFor(FADED, 0, 0), "out", 0.25)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 fade out 0.25'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("setting the other direction replaces the single fade (grammar: one fade per placement)", () => {
    const out = applyEdit(FADED, setFade(ctxFor(FADED, 0, 0), "in", 0.1)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 fade in 0.1'].join("\n") + "\n");
    assertRoundTrip(out);
  });
  it("inserts fade after the at value when absent", () => {
    const out = applyEdit(PLAIN, setFade(ctxFor(PLAIN, 0, 0), "in", 0.2)!);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 0 fade in 0.2'].join("\n") + "\n");
    assertRoundTrip(out);
  });
});

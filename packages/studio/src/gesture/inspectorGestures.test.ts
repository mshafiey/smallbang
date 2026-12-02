// src/gesture/inspectorGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveInspectorModel } from "../model/inspectorModel";
import { applyEdit } from "../edit/edits";
import { setParam, setSound } from "./inspectorGestures";

const inst = (text: string, name = "lead") => deriveInspectorModel(parseTrack(text, { source: true }).ir!).instruments.find((i) => i.name === name)!;

describe("setParam (round-trip)", () => {
  it("replaces an existing param value", () => {
    const text = "inst lead = saw cutoff 1200";
    const i = inst(text);
    const out = applyEdit(text, setParam(i, "cutoff", 800)!);
    expect(out).toBe("inst lead = saw cutoff 800");
    expect(parseTrack(out, { source: true }).ir!.instruments.lead.cutoff).toBe(800);
  });
  it("appends an absent param to the inst line", () => {
    const text = "inst lead = saw cutoff 1200";
    const out = applyEdit(text, setParam(inst(text), "reverb", 0.4)!);
    expect(out).toBe("inst lead = saw cutoff 1200 reverb 0.4");
    expect(parseTrack(out, { source: true }).ir!.instruments.lead.reverbSend).toBe(0.4);
  });
  it("returns null when the instrument has no instLoc (no source provenance)", () => {
    const i = { name: "lead", source: "wave" as const, params: [], instLoc: undefined };
    expect(setParam(i, "cutoff", 800)).toBeNull();
  });
});

describe("setSound", () => {
  const inst = (line: string) =>
    deriveInspectorModel(parseTrack(line, { source: true }).ir!).instruments[0];
  it("wave -> preset: one span replacement, params after it untouched", () => {
    const e = setSound(inst("inst lead = saw cutoff 800"), "preset supersaw");
    expect(e).toEqual({ line: 1, startCol: 12, endCol: 15, text: "preset supersaw" });
  });
  it("preset -> wave", () => {
    const e = setSound(inst("inst b = preset pluck cutoff 800"), "triangle");
    expect(e).toEqual({ line: 1, startCol: 9, endCol: 21, text: "triangle" });
  });
  it("preset -> preset", () => {
    const e = setSound(inst("inst b = preset pluck"), "preset reese");
    expect(e).toEqual({ line: 1, startCol: 9, endCol: 21, text: "preset reese" });
  });
  it("returns null without source provenance", () => {
    const noSrc = deriveInspectorModel(parseTrack("inst b = saw").ir!).instruments[0];
    expect(setSound(noSrc, "sine")).toBeNull();
  });
});

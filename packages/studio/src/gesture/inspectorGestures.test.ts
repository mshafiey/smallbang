// src/gesture/inspectorGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang";
import { deriveInspectorModel } from "../model/inspectorModel";
import { applyEdit } from "../edit/edits";
import { setParam, setPreset } from "./inspectorGestures";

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

describe("setPreset (inert in E2)", () => {
  it("returns null for a normally-derived instrument (presetLoc undefined)", () => {
    const i = inst("inst lead = saw");
    expect(i.presetLoc).toBeUndefined();
    expect(setPreset(i, "pluck")).toBeNull();
  });
});

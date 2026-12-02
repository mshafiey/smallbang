// src/gesture/mixerGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveMixerModel } from "../model/mixerModel";
import { applyEdit } from "../edit/edits";
import { setFx, setPan } from "./mixerGestures";

const mix = (text: string) => deriveMixerModel(parseTrack(text, { source: true }).ir!);
const strip = (text: string, name = "lead") => mix(text).strips.find((s) => s.name === name)!;

describe("setFx (round-trip)", () => {
  it("replaces an existing fx value", () => {
    // `steps 4` required: a 4-step row must be a multiple of 16 otherwise (parser rule).
    const text = ["fx delay wet 0.5", "kick x x x x", "steps 4"].join("\n");
    const m = mix(text);
    const out = applyEdit(text, setFx(m, "delay", "wet", 0.8)!);
    expect(out).toBe(["fx delay wet 0.8", "kick x x x x", "steps 4"].join("\n"));
    expect(parseTrack(out, { source: true }).ir!.fx!.delay!.wet).toBe(0.8);
  });
  it("inserts a new fx line when the bus/key is absent", () => {
    const text = ["bpm 120", "kick x x x x", "steps 4"].join("\n");
    const m = mix(text);
    const out = applyEdit(text, setFx(m, "reverb", "wet", 0.3)!);
    expect(parseTrack(out, { source: true }).ir!.fx!.reverb!.wet).toBe(0.3);
    expect(out.includes("fx reverb wet 0.3")).toBe(true);
  });
});

describe("setPan (round-trip)", () => {
  it("replaces an existing pan value", () => {
    const text = ["inst lead = saw pan 0.5", "lead C4 _ _ _", "steps 4"].join("\n");
    const s = strip(text);
    const out = applyEdit(text, setPan(s, -1)!);
    expect(parseTrack(out, { source: true }).ir!.instruments.lead.pan).toBe(-1);
  });
  it("appends pan when absent", () => {
    const text = ["inst lead = saw", "lead C4 _ _ _", "steps 4"].join("\n");
    const s = strip(text);
    const out = applyEdit(text, setPan(s, 0.5)!);
    expect(parseTrack(out, { source: true }).ir!.instruments.lead.pan).toBe(0.5);
    expect(out.includes("pan 0.5")).toBe(true);
  });
});

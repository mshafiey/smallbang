// src/gesture/mixerGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang";
import { deriveMixerModel } from "../model/mixerModel";
import { applyEdit } from "../edit/edits";
import { setFx } from "./mixerGestures";

const mix = (text: string) => deriveMixerModel(parseTrack(text, { source: true }).ir!);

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

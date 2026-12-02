// src/model/mixerModel.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveMixerModel } from "./mixerModel";

describe("deriveMixerModel", () => {
  it("one strip per instrument with pan/duck + fx controls from fxLocs", () => {
    // `steps 4` header: the `lead C4 _ _ _` row is 4 steps; default steps is 16, so the row
    // would otherwise error ("length must be a multiple of 16"). Verified against the real parser.
    const text = ["steps 4", "inst lead = saw pan 0.5", "fx delay wet 0.5", "lead C4 _ _ _"].join("\n");
    const m = deriveMixerModel(parseTrack(text, { source: true }).ir!);
    const lead = m.strips.find((s) => s.name === "lead")!;
    expect(lead.pan).toBe(0.5);
    expect(lead.panLoc).toBeTruthy();
    const wet = m.fx.find((f) => f.bus === "delay" && f.key === "wet")!;
    expect(wet).toMatchObject({ value: 0.5 });
    expect(wet.loc).toBeTruthy();
  });
});

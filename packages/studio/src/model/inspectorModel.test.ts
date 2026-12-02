// src/model/inspectorModel.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveInspectorModel } from "./inspectorModel";

describe("deriveInspectorModel", () => {
  it("lists an instrument's source + present params with units + loc", () => {
    const ir = parseTrack('inst lead = saw cutoff 1200 reverb 0.3', { source: true }).ir!;
    const inst = deriveInspectorModel(ir).instruments.find((i) => i.name === "lead")!;
    expect(inst.source).toBe("wave");
    // The resolved IR stores the canonical wave ("sawtooth"), not the source token ("saw"):
    // InstrumentSpec carries no source-token loc, so the deriver reports spec.wave.
    expect(inst.presetOrWave).toBe("sawtooth");
    const cutoff = inst.params.find((p) => p.name === "cutoff")!;
    expect(cutoff).toMatchObject({ present: true, value: 1200, unit: "Hz" });
    expect(cutoff.loc).toBeTruthy();
    const attack = inst.params.find((p) => p.name === "attack")!;
    expect(attack.present).toBe(false); // not in source -> default, no loc
    expect(attack.loc).toBeUndefined();
    expect(inst.instLoc).toBeTruthy();
  });
  it("a preset instrument resolves to a synth spec (source/wave indistinguishable from preset)", () => {
    // `= preset pluck` resolves to voice:"synth" + the preset's wave; the resolved IR keeps no
    // source-kind/source-token provenance, so the inspector reports source="wave" + the wave name.
    // (Preset-name editing is wired via the source token in Task 3, not derivable here.)
    const ir = parseTrack('inst bass = preset pluck cutoff 800', { source: true }).ir!;
    const inst = deriveInspectorModel(ir).instruments[0];
    expect(inst.source).toBe("wave");
    expect(inst.presetOrWave).toBe("sawtooth");
    // The param list is still derived correctly — the inspector's core job.
    const cutoff = inst.params.find((p) => p.name === "cutoff")!;
    expect(cutoff).toMatchObject({ present: true, value: 800, unit: "Hz" });
    expect(cutoff.loc).toBeTruthy();
  });
  it("a sample instrument reports source=sample + the sample name", () => {
    const ir = parseTrack('inst kit = sample 808clap', { source: true }).ir!;
    const inst = deriveInspectorModel(ir).instruments[0];
    expect(inst.source).toBe("sample");
    expect(inst.presetOrWave).toBe("808clap");
  });
  it("populates sourceLoc/sourceText/sourceKind for a wave instrument", () => {
    const ir = parseTrack('inst lead = saw cutoff 1200', { source: true }).ir!;
    const inst = deriveInspectorModel(ir).instruments[0];
    expect(inst.sourceText).toBe("saw");
    expect(inst.sourceKind).toBe("wave");
    expect(inst.sourceLoc).toEqual({ line: 1, startCol: 12, endCol: 15 });
  });
  it("a preset instrument now reports its authored source (preset pluck)", () => {
    const ir = parseTrack('inst bass = preset pluck cutoff 800', { source: true }).ir!;
    const inst = deriveInspectorModel(ir).instruments[0];
    expect(inst.sourceText).toBe("preset pluck");
    expect(inst.sourceKind).toBe("preset");
  });
  it("sample instrument sourceKind", () => {
    const ir = parseTrack('inst kit = sample 808clap', { source: true }).ir!;
    expect(deriveInspectorModel(ir).instruments[0].sourceKind).toBe("sample");
  });
});

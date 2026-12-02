// packages/studio/src/gesture/instAddGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveGridModel } from "../model/gridModel";
import { deriveInspectorModel } from "../model/inspectorModel";
import { autoName, addInstrument } from "./instAddGestures";

const TEXT = [
  "bpm 120",            // 1
  "steps 4",            // 2
  "",                   // 3
  "inst lead = saw",    // 4
  "",                   // 5
  "[a]",                // 6
  "lead C3 . . .",      // 7
  "",                   // 8
  "[b]",                // 9
  "lead C4 . . .",      // 10
].join("\n");

function models(text: string) {
  const ir = parseTrack(text, { source: true }).ir!;
  return { grid: deriveGridModel(ir, text), inspector: deriveInspectorModel(ir) };
}

describe("autoName", () => {
  it("uses the preset name, deduped with a numeric suffix", () => {
    expect(autoName("preset supersaw", ["lead"])).toBe("supersaw");
    expect(autoName("preset supersaw", ["supersaw"])).toBe("supersaw2");
    expect(autoName("sine", ["sine", "sine2"])).toBe("sine3");
  });
});

describe("addInstrument", () => {
  it("one ReplaceAll: inst line after the last inst, an empty row at the end of EVERY section", () => {
    const { grid, inspector } = models(TEXT);
    const r = addInstrument(TEXT, inspector, grid, "preset supersaw");
    expect(r.name).toBe("supersaw");
    expect(r.edit.replaceAll.split("\n")).toEqual([
      "bpm 120", "steps 4", "",
      "inst lead = saw",
      "inst supersaw = preset supersaw",
      "",
      "[a]", "lead C3 . . .", "supersaw . . . .", "",
      "[b]", "lead C4 . . .", "supersaw . . . .",
    ]);
  });
  it("no inst lines: the inst line lands just above the first section header", () => {
    const text = "steps 4\n\n[a]\nkick x . x .";
    const { grid, inspector } = models(text);
    const r = addInstrument(text, inspector, grid, "sine");
    expect(r.edit.replaceAll.split("\n")).toEqual([
      "steps 4", "", "inst sine = sine", "[a]", "kick x . x .", "sine . . . .",
    ]);
  });
});

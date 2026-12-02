import { describe, it, expect } from "vitest";
import { parseProject } from "smallbang-sound-engine";
import { applyEdit } from "../edit/edits";
import { createProjectStudio } from "./projectStudio";

const SB = `bpm 120

layer drums = "drums.track"
layer vox   = clip "vox.wav" at 0

mix
  drums gain 0dB pan 0
  vox   gain -3dB pan 0.2

master limit -1dB
`;

function studio(text = SB) {
  const edits: any[] = [];
  const s = createProjectStudio({ onEdit: (e) => edits.push(e) });
  s.setText(text);
  return { s, edits, apply: () => applyEdit(text, edits[edits.length - 1]) };
}

describe("createProjectStudio", () => {
  it("setGain surgically replaces the existing mix token", () => {
    const { s, edits, apply } = studio();
    s.setGain("vox", -6);
    expect(edits[0].replaceAll).toBeUndefined();
    expect(parseProject(apply()).spec!.layers[1].gain).toBe(-6);
  });
  it("setMaster surgically replaces the master limit", () => {
    const { s, apply } = studio();
    s.setMaster(-3);
    expect(parseProject(apply()).spec!.master?.limitDb).toBe(-3);
  });
  it("addLayer re-serializes with the new note layer", () => {
    const { s, edits, apply } = studio();
    s.addLayer("note", "bass", "bass.track");
    expect(edits[0].replaceAll).toBeTruthy();
    expect(parseProject(apply()).spec!.layers.map((l) => l.name)).toEqual(["drums", "vox", "bass"]);
  });
  it("removeLayer drops the layer (and its mix entry)", () => {
    const { s, apply } = studio();
    s.removeLayer("vox");
    expect(parseProject(apply()).spec!.layers.map((l) => l.name)).toEqual(["drums"]);
  });
  it("reorderLayers reorders verbatim layer lines", () => {
    const { s, apply } = studio();
    s.reorderLayers(["vox", "drums"]);
    expect(parseProject(apply()).spec!.layers.map((l) => l.name)).toEqual(["vox", "drums"]);
  });
  it("keeps the last valid model on a bad parse", () => {
    const { s } = studio();
    s.setText("not a project");
    expect(s.hasError()).toBe(true);
    expect(s.model().layers.length).toBe(2);
  });
  it("text() returns the last text passed to setText", () => {
    const { s } = studio();
    expect(s.text()).toBe(SB);
    s.setText("bpm 90\n");
    expect(s.text()).toBe("bpm 90\n");
  });
});

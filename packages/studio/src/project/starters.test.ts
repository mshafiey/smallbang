// src/project/starters.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { SONG_STARTERS } from "./starters";

describe("SONG_STARTERS", () => {
  it("ships Minimal, Beat and Beat + bass", () => {
    expect(SONG_STARTERS.map((s) => s.id)).toEqual(["minimal", "beat", "beatbass"]);
  });
  for (const s of SONG_STARTERS) {
    it(`${s.id} parses clean with a section and an arrange line`, () => {
      const { ir, errors } = parseTrack(s.body, { source: true });
      expect(errors).toEqual([]);
      expect(ir!.sections.length).toBeGreaterThanOrEqual(1);
      expect(ir!.arrange).toEqual(["main"]);
      expect(ir!.steps).toBe(16);
    });
  }
  it("beatbass has a pitched bass row", () => {
    const ir = parseTrack(SONG_STARTERS[2].body).ir!;
    const bass = ir.sections[0].tracks.find((t) => t.name === "bass")!;
    expect(bass.steps.some((st) => st.type === "note")).toBe(true);
  });
});

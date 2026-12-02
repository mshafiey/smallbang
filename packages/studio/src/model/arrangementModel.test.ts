// src/model/arrangementModel.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveArrangementModel } from "./arrangementModel";
describe("deriveArrangementModel", () => {
  it("reads the arrange order + loc when an arrange line exists", () => {
    const text = ["steps 4", "[verse]", "kick x x x x", "[chorus]", "kick x x x x", "arrange verse chorus"].join("\n");
    const m = deriveArrangementModel(parseTrack(text, { source: true }).ir!);
    expect(m.hasArrangeLine).toBe(true);
    expect(m.order.map((o) => o.name)).toEqual(["verse", "chorus"]);
    expect(m.arrangeLoc).toBeTruthy();
  });
  it("falls back to section order when no arrange line", () => {
    const text = ["steps 4", "[verse]", "kick x x x x", "[chorus]", "kick x x x x"].join("\n");
    const m = deriveArrangementModel(parseTrack(text, { source: true }).ir!);
    expect(m.hasArrangeLine).toBe(false);
    expect(m.order.map((o) => o.name)).toEqual(["verse", "chorus"]);
  });
  it("passes fade and header loc through to sections", () => {
    const text = ["steps 4", "[verse x2 fade out]", "kick x x x x"].join("\n");
    const m = deriveArrangementModel(parseTrack(text, { source: true }).ir!);
    expect(m.sections[0]).toMatchObject({ name: "verse", repeat: 2, fade: "out" });
    expect(m.sections[0].loc).toMatchObject({ line: 2, startCol: 0, endCol: 19 });
  });
});

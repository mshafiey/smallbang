// src/gesture/arrangementGestures.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "smallbang-sound-engine";
import { deriveArrangementModel } from "../model/arrangementModel";
import { applyEdit } from "../edit/edits";
import { reorder } from "./arrangementGestures";
const arr = (text: string) => deriveArrangementModel(parseTrack(text, { source: true }).ir!);
describe("reorder (round-trip)", () => {
  it("rewrites an existing arrange line", () => {
    const text = ["steps 4", "[verse]", "kick x x x x", "[chorus]", "kick x x x x", "arrange verse chorus"].join("\n");
    const out = applyEdit(text, reorder(arr(text), ["chorus", "verse"])!);
    expect(parseTrack(out, { source: true }).ir!.arrange).toEqual(["chorus", "verse"]);
  });
  it("creates an arrange line when absent", () => {
    const text = ["steps 4", "[verse]", "kick x x x x", "[chorus]", "kick x x x x"].join("\n");
    const out = applyEdit(text, reorder(arr(text), ["chorus", "verse"])!);
    expect(parseTrack(out, { source: true }).ir!.arrange).toEqual(["chorus", "verse"]);
  });
  it("rejects an unknown section name", () => {
    const text = ["steps 4", "[verse]", "kick x x x x", "arrange verse"].join("\n");
    expect(reorder(arr(text), ["verse", "nope"])).toBeNull();
  });
});

import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser";

describe("source flag plumbing", () => {
  const text = ["bpm 120", "steps 4", "kick x x x x"].join("\n");

  it("default parse populates no loc anywhere (byte-identical contract)", () => {
    const a = parseTrack(text);
    const b = parseTrack(text); // determinism baseline
    expect(JSON.stringify(a.ir)).toEqual(JSON.stringify(b.ir));
    // No provenance keys exist on the default IR.
    expect(JSON.stringify(a.ir)).not.toMatch(/"loc"|"paramLocs"|"headerLocs"|"fxLocs"|"arrangeLoc"/);
  });

  it("accepts { source: true } without throwing and still parses", () => {
    const r = parseTrack(text, { source: true });
    expect(r.errors).toEqual([]);
    expect(r.ir).not.toBeNull();
  });
});

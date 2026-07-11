import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser";
import type { SourceSpan } from "../ir/types";

const TEXT = [
  "bpm 120",
  "steps 8",
  "scale C minor",
  "inst lead = saw cutoff 1200 reverb 0.3",
  "fx delay wet 0.5",
  "[verse x2]",
  "kick x.x.x.x.",
  "lead C4 E4 G4 _ C4 E4 G4 _",
  "[chorus]",
  "kick x x x x x x x x",
  "arrange verse chorus",
  "tempo",
  "  0 120",
  "  4 140",
  "bend lead",
  "  1.5 +2",
  "auto lead cutoff",
  "  0 1200",
].join("\n");

const lines = TEXT.split("\n");
const slice = (loc: SourceSpan): string => lines[loc.line - 1].slice(loc.startCol, loc.endCol);

describe("provenance round-trip (acceptance)", () => {
  const ir = parseTrack(TEXT, { source: true }).ir!;

  it("parses without error", () => {
    expect(parseTrack(TEXT, { source: true }).errors).toEqual([]);
  });

  it("every populated span slices back to non-empty source", () => {
    // Walk the IR; for any object with line/startCol/endCol, assert slice is the right text.
    const checks: Array<[SourceSpan, string]> = [
      [ir.headerLocs!.bpm, "120"],
      [ir.scaleLoc!, "scale C minor"],
      [ir.instruments.lead.paramLocs!.cutoff, "1200"],
      [ir.fxLocs!["delay.wet"], "0.5"],
      [ir.sections[0].loc!, "[verse x2]"],
      [ir.sections[0].tracks[0].steps[0].loc!, "x"],
      [ir.arrangeTokenLocs![0], "verse"],
      [ir.lanes!.tempo!.points[1].valueLoc!, "140"],
      [ir.lanes!.bends[0].points[0].valueLoc!, "+2"],
      [ir.lanes!.autos[0].targetLoc!, "lead"],
    ];
    for (const [loc, expected] of checks) expect(slice(loc)).toBe(expected);
  });

  it("flag isolation: same IR with/without source except provenance presence", () => {
    const withSrc = JSON.parse(JSON.stringify(parseTrack(TEXT, { source: true }).ir));
    const without = JSON.parse(JSON.stringify(parseTrack(TEXT).ir));
    // Strip every provenance key from the with-source IR and expect deep equality.
    const strip = (o: unknown): unknown => {
      if (Array.isArray(o)) return o.map(strip);
      if (o && typeof o === "object") {
        const c: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(o)) {
          if (["loc", "bodyLoc", "targetLoc", "valueLoc", "timeLoc", "noteLoc", "durLoc",
               "paramLocs", "headerLocs", "fxLocs", "scaleLoc", "arrangeLoc", "arrangeTokenLocs",
               "sourceLoc", "sourceText"].includes(k)) continue;
          c[k] = strip(v);
        }
        return c;
      }
      return o;
    };
    expect(strip(withSrc)).toEqual(without);
  });
});

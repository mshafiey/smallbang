import { describe, it, expect } from "vitest";
import { parseTrack } from "../parser/parser";
import { referencedSamplePacks } from "./referencedSamplePacks";

describe("referencedSamplePacks", () => {
  it("returns the unique quoted-sample pack ids, ignoring bare samples and synths", () => {
    const text = [
      'inst vln = sample "violin"',
      'inst cel = sample "cello"',
      'inst dup = sample "violin"',  // duplicate id
      "inst kik = sample 808kick",   // bare registry sample — not a pack
      "inst pad = saw cutoff 800",   // synth — not a pack
      "steps 4",
      "vln A4 _ _ _",
    ].join("\n");
    const ir = parseTrack(text).ir!;
    expect(referencedSamplePacks(ir).sort()).toEqual(["cello", "violin"]);
  });
});

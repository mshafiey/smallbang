import { describe, it, expect } from "vitest";
import { parseTrack } from "../parser/parser";
import { songLengthSamples } from "./length";

it("songLengthSamples = frames × step duration (no tail)", () => {
  const ir = parseTrack("bpm 60\nbeats 4\nsteps 4\nkick x...").ir!;   // 4 steps of 1 beat @60bpm = 4s
  expect(songLengthSamples(ir, 1000)).toBe(4000);
});

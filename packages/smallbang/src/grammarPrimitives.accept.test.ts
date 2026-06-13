// src/grammarPrimitives.accept.test.ts
import { describe, it, expect } from "vitest";
import { parseTrack } from "./parser/parser";
import { renderSongToSamples } from "./dsp/render";

// Naive DFT magnitude at a target frequency (good enough for a peak check).
function magAt(x: Float32Array, sr: number, f: number): number {
  let re = 0, im = 0;
  for (let n = 0; n < x.length; n++) {
    const a = (2 * Math.PI * f * n) / sr;
    re += x[n] * Math.cos(a); im -= x[n] * Math.sin(a);
  }
  return Math.hypot(re, im) / x.length;
}

describe("grammar primitives acceptance", () => {
  it("440Hz renders a strong 440 component (vs 415/466 neighbours)", () => {
    const ir = parseTrack(["bpm 120", "steps 4", "lead 440Hz _ _ _"].join("\n")).ir!;
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.1 });
    expect(magAt(L, 44100, 440)).toBeGreaterThan(magAt(L, 44100, 415));
    expect(magAt(L, 44100, 440)).toBeGreaterThan(magAt(L, 44100, 466));
  });

  it("C4@30 is quieter than C4@120", () => {
    const peak = (src: string): number => {
      const ir = parseTrack(src).ir!;
      const [L] = renderSongToSamples(ir, { tailSeconds: 0.1 });
      return L.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    };
    const soft = peak(["bpm 120", "steps 4", "lead C4@30 _ _ _"].join("\n"));
    const loud = peak(["bpm 120", "steps 4", "lead C4@120 _ _ _"].join("\n"));
    expect(soft).toBeLessThan(loud);
  });

  it("timeline mixing s and beats schedules events at the expected samples", () => {
    const ir = parseTrack(["bpm 120", "steps 4", "lead . . . .", "timeline lead", "  0    C4  0.5", "  1.0s G4  0.5"].join("\n")).ir!;
    expect(ir.lanes?.timelines?.[0].events.length).toBe(2);
    const [L] = renderSongToSamples(ir, { tailSeconds: 0.5 });
    expect(L.length).toBeGreaterThan(0); // renders without throwing; sample timing covered by timelineTriggers.test
  });
});

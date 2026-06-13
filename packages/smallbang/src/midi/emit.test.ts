import { describe, it, expect } from "vitest";
import { emitTrack } from "./emit";
import { parseTrack } from "../parser/parser";

describe("emitTrack headers + instruments", () => {
  it("emits bpm + a per-channel inst and the text parses", () => {
    const text = emitTrack({
      ppqn: 480, notes: [{ channel: 0, note: 60, startBeat: 0, durBeat: 1, velocity: 100 }],
      ccs: [], bends: [], pressures: [], programs: [{ channel: 0, beat: 0, program: 0 }],
      tempo: [{ beat: 0, bpm: 120 }], timeSigs: [{ beat: 0, numerator: 4, denominator: 4 }], trackNames: [],
    });
    expect(text).toMatch(/bpm 120/);
    expect(text).toMatch(/inst \w+ = /);
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    expect(ir).not.toBeNull();
  });
});

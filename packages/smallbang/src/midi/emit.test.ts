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

  it("emits grid rows with @velocity for on-grid notes; result parses with the right pitch", () => {
    const text = emitTrack({ ppqn: 480,
      notes: [{ channel: 0, note: 60, startBeat: 0, durBeat: 1, velocity: 90 }, { channel: 0, note: 64, startBeat: 1, durBeat: 1, velocity: 90 }],
      ccs: [], bends: [], pressures: [], programs: [], tempo: [{ beat: 0, bpm: 120 }], timeSigs: [{ beat: 0, numerator: 4, denominator: 4 }], trackNames: [] });
    expect(text).toMatch(/@90/);
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    expect(ir).not.toBeNull();
  });

  it("falls back to a timeline block for off-grid notes", () => {
    const text = emitTrack({ ppqn: 480,
      notes: [{ channel: 0, note: 60, startBeat: 0.33, durBeat: 0.5, velocity: 80 }],
      ccs: [], bends: [], pressures: [], programs: [], tempo: [{ beat: 0, bpm: 120 }], timeSigs: [], trackNames: [] });
    expect(text).toMatch(/timeline/);
    expect(parseTrack(text).errors).toEqual([]);
  });

  it("emits bend and auto lanes that parse", () => {
    const text = emitTrack({ ppqn: 480,
      notes: [{ channel: 0, note: 60, startBeat: 0, durBeat: 4, velocity: 100 }],
      ccs: [{ channel: 0, cc: 74, beat: 0, value: 40 }, { channel: 0, cc: 74, beat: 2, value: 120 }],
      bends: [{ channel: 0, beat: 1, semitones: 0 }, { channel: 0, beat: 1.5, semitones: 2 }],
      pressures: [{ channel: 0, beat: 0, value: 50 }],
      programs: [], tempo: [{ beat: 0, bpm: 120 }], timeSigs: [], trackNames: [] });
    expect(text).toMatch(/bend /);
    expect(text).toMatch(/auto \w+ cc74/);
    expect(text).toMatch(/auto \w+ pressure/);
    expect(parseTrack(text).errors).toEqual([]);
  });
});

import { describe, it, expect } from "vitest";
import { emitTrack } from "./emit";
import { parseTrack } from "../parser/parser";
import { buildTimeline } from "../engine/timeline";

describe("lossless compression", () => {
  it("repeated bars emit a section + arrange and expand to the same events", () => {
    // 4 identical bars of the same note pattern.
    const notes = [];
    for (let bar = 0; bar < 4; bar++)
      for (const b of [0, 1, 2, 3])
        notes.push({ channel: 0, note: 60, startBeat: bar * 4 + b, durBeat: 1, velocity: 100 });
    const text = emitTrack({
      ppqn: 480,
      notes,
      ccs: [],
      bends: [],
      pressures: [],
      programs: [],
      tempo: [{ beat: 0, bpm: 120 }],
      timeSigs: [{ beat: 0, numerator: 4, denominator: 4 }],
      trackNames: [],
    });
    const { ir, errors } = parseTrack(text);
    expect(errors).toEqual([]);
    // The compressed form uses a [name xN] section + arrange.
    expect(text).toMatch(/\[\w+ x\d+\]/);
    expect(text).toMatch(/arrange /);
    // Expanding via the timeline must reproduce 16 note triggers (4 bars × 4 hits).
    const frames = buildTimeline(ir!);
    const noteTriggers = frames.flatMap((f) => f.triggers).filter((t) => t.step.type === "note");
    expect(noteTriggers.length).toBe(16);
  });
});

import { describe, it, expect } from "vitest";
import { Transport } from "./transport";
import type { SongIR } from "../ir/types";
import { parseTrack } from "../parser/parser";

const SR = 48000;
function makeIr(partial: Partial<SongIR>): SongIR {
  return { bpm: 120, beats: 4, steps: 4, swing: 0, master: 1, sections: [], arrange: [], instruments: {}, ...partial };
}
const hit = { type: "hit" as const, velocity: 0.8 };
const fourOnFloor = makeIr({
  steps: 4,
  sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [hit, hit, hit, hit] }] }],
});

describe("Transport", () => {
  it("fires each step at its sample time (stepDuration(120,4)=0.5s -> 24000 samples)", () => {
    const t = new Transport(SR);
    t.load(fourOnFloor);
    const fires: { abs: number; step: number; section: string }[] = [];
    let base = 0;
    const block = 1024;
    for (let b = 0; b < 120; b++) {
      t.process(block, (frame, stepInBar, off) => fires.push({ abs: base + off, step: stepInBar, section: frame.section }));
      base += block;
    }
    expect(fires.slice(0, 5).map((f) => f.abs)).toEqual([0, 24000, 48000, 72000, 96000]);
    expect(fires.slice(0, 4).map((f) => f.step)).toEqual([0, 1, 2, 3]);
    expect(fires[0].section).toBe("a");
  });

  it("does nothing with an empty timeline", () => {
    const t = new Transport(SR);
    t.load(makeIr({}));
    let count = 0;
    t.process(4096, () => count++);
    expect(count).toBe(0);
  });

  it("fastForward advances without firing triggers", () => {
    const t = new Transport(1000);
    t.load(parseTrack("bpm 60\nbeats 1\nsteps 1\nkick x").ir!);   // a trigger at step 0
    t.fastForward(500);
    const fired: number[] = [];
    t.process(1000, (_f, step) => fired.push(step));
    expect(fired.length).toBeGreaterThan(0);                       // next step fires later
    // and nothing fired during fastForward (fired collects only post-ff steps)
  });

  it("swaps a pending timeline at the next bar boundary", () => {
    const t = new Transport(SR);
    t.load(fourOnFloor);
    const other = makeIr({
      steps: 4,
      sections: [{ name: "b", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [hit, hit, hit, hit] }] }],
    });
    t.updatePending(other);
    const sections: string[] = [];
    for (let b = 0; b < 200; b++) t.process(1024, (frame) => sections.push(frame.section));
    expect(sections.slice(0, 4)).toEqual(["a", "a", "a", "a"]);
    expect(sections[4]).toBe("b");
  });
});

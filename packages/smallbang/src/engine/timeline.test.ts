import { describe, it, expect } from "vitest";
import { buildTimeline } from "./timeline";
import type { SongIR } from "../ir/types";

function makeIr(partial: Partial<SongIR>): SongIR {
  return { bpm: 120, beats: 4, steps: 4, swing: 0, master: 1, sections: [], arrange: [], instruments: {}, ...partial };
}

const hit = { type: "hit" as const, velocity: 0.8 };
const rest = { type: "rest" as const };

describe("buildTimeline", () => {
  it("expands one section's repeat into repeat*steps frames", () => {
    const t = buildTimeline(makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 2, tracks: [{ name: "kick", kind: "drum", steps: [hit, rest, hit, rest] }] }],
    }));
    expect(t).toHaveLength(8);
    expect(t[0].section).toBe("a");
    expect(t[0].triggers).toHaveLength(1);
    expect(t[1].triggers).toHaveLength(0);
  });

  it("follows arrange order and repeats sections referenced twice", () => {
    const t = buildTimeline(makeIr({
      steps: 2,
      sections: [
        { name: "a", repeat: 1, tracks: [{ name: "k", kind: "drum", steps: [hit, rest] }] },
        { name: "b", repeat: 1, tracks: [{ name: "k", kind: "drum", steps: [rest, hit] }] },
      ],
      arrange: ["a", "b", "a"],
    }));
    expect(t).toHaveLength(6);
    expect(t.map((f) => f.section)).toEqual(["a", "a", "b", "b", "a", "a"]);
  });

  it("falls back to file order when arrange is empty", () => {
    const t = buildTimeline(makeIr({
      steps: 2,
      sections: [
        { name: "x", repeat: 1, tracks: [{ name: "k", kind: "drum", steps: [hit, hit] }] },
        { name: "y", repeat: 1, tracks: [{ name: "k", kind: "drum", steps: [hit, hit] }] },
      ],
      arrange: [],
    }));
    expect(t.map((f) => f.section)).toEqual(["x", "x", "y", "y"]);
  });

  it("includes only hit/note steps as triggers", () => {
    const t = buildTimeline(makeIr({
      steps: 3,
      sections: [{
        name: "a", repeat: 1,
        tracks: [{ name: "bass", kind: "pitched", steps: [{ type: "note", pitches: [33], velocity: 0.8 }, rest, { type: "hold" }] }],
      }],
    }));
    expect(t[0].triggers).toEqual([{ name: "bass", kind: "pitched", step: { type: "note", pitches: [33], velocity: 0.8 }, gateSteps: 1 }]);
    expect(t[1].triggers).toEqual([]);
    expect(t[2].triggers).toEqual([]);
  });

  it("evolves a two-bar row across the section's bars", () => {
    const t = buildTimeline(makeIr({
      steps: 2,
      sections: [{
        name: "a", repeat: 2,
        tracks: [{ name: "k", kind: "drum", steps: [hit, rest, rest, hit] }],
      }],
    }));
    expect(t).toHaveLength(4);
    expect(t[0].triggers).toHaveLength(1);
    expect(t[1].triggers).toHaveLength(0);
    expect(t[2].triggers).toHaveLength(0);
    expect(t[3].triggers).toHaveLength(1);
  });

  it("repeats a uniform (one-bar) row identically across bars", () => {
    const t = buildTimeline(makeIr({
      steps: 2,
      sections: [{
        name: "a", repeat: 2,
        tracks: [{ name: "k", kind: "drum", steps: [hit, rest] }],
      }],
    }));
    expect(t.map((f) => f.triggers.length)).toEqual([1, 0, 1, 0]);
  });

  it("plays only the first bar of an over-length row in a one-bar section", () => {
    const t = buildTimeline(makeIr({
      steps: 2,
      sections: [{
        name: "a", repeat: 1,
        tracks: [{ name: "k", kind: "drum", steps: [hit, rest, rest, hit] }],
      }],
    }));
    expect(t).toHaveLength(2);
    expect(t[0].triggers).toHaveLength(1);
    expect(t[1].triggers).toHaveLength(0);
  });

  it("records each frame's position within the section instance", () => {
    const t = buildTimeline(makeIr({
      steps: 2,
      sections: [{ name: "a", repeat: 2, tracks: [{ name: "k", kind: "drum", steps: [hit, rest] }] }],
    }));
    expect(t.map((f) => f.pos)).toEqual([0, 1, 2, 3]);
  });
});

describe("humanize", () => {
  const oneHit = (extra: Partial<SongIR>) => makeIr({
    steps: 1,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [{ type: "hit", velocity: 0.8 }] }] }],
    ...extra,
  });
  it("leaves velocity unchanged when humanize is 0", () => {
    const f = buildTimeline(oneHit({ humanize: 0 }));
    expect(f[0].triggers[0].step).toEqual({ type: "hit", velocity: 0.8 });
  });
  it("scales velocity deterministically within ±15% when humanize > 0", () => {
    const a = buildTimeline(oneHit({ seed: 7, humanize: 1 }))[0].triggers[0].step;
    const b = buildTimeline(oneHit({ seed: 7, humanize: 1 }))[0].triggers[0].step;
    expect(a).toEqual(b); // deterministic
    expect(a.type).toBe("hit");
    if (a.type !== "hit") throw new Error("guard");
    expect(a.velocity).toBeGreaterThanOrEqual(0.8 * 0.85 - 1e-9);
    expect(a.velocity).toBeLessThanOrEqual(0.8 * 1.15 + 1e-9);
  });
});

describe("naturalness (humanize timing + per-note variation)", () => {
  const noteSong = (extra: Partial<SongIR>) => makeIr({
    steps: 1,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [{ type: "note", pitches: [60], velocity: 0.8 }] }] }],
    ...extra,
  });
  const kickSong = (extra: Partial<SongIR>) => makeIr({
    steps: 1,
    sections: [{ name: "a", repeat: 1, tracks: [{ name: "kick", kind: "drum", steps: [{ type: "hit", velocity: 0.8 }] }] }],
    ...extra,
  });

  it("adds no naturalness fields when humanize is 0", () => {
    const t = buildTimeline(noteSong({ humanize: 0 }))[0].triggers[0];
    expect(t.timeOffset).toBeUndefined();
    expect(t.freqScale).toBeUndefined();
    expect(t.cutoffScale).toBeUndefined();
  });

  it("timeOffset is lay-back only: within [0, 0.015·h) for many seeded events", () => {
    const ir = makeIr({
      steps: 1, seed: 11, humanize: 1,
      sections: [{ name: "a", repeat: 64, tracks: [{ name: "kick", kind: "drum", steps: [{ type: "hit", velocity: 0.8 }] }] }],
    });
    for (const f of buildTimeline(ir)) {
      const o = f.triggers[0].timeOffset!;
      expect(o).toBeGreaterThanOrEqual(0);
      expect(o).toBeLessThan(0.015);
    }
  });

  it("timeOffset scales with humanize (h=0.5 → bound 0.0075)", () => {
    const ir = makeIr({
      steps: 1, seed: 11, humanize: 0.5,
      sections: [{ name: "a", repeat: 64, tracks: [{ name: "kick", kind: "drum", steps: [{ type: "hit", velocity: 0.8 }] }] }],
    });
    for (const f of buildTimeline(ir)) {
      expect(f.triggers[0].timeOffset!).toBeLessThan(0.0075);
    }
  });

  it("freqScale / cutoffScale ranges for note triggers (h=1: ±3 cents, ±6%)", () => {
    const ir = makeIr({
      steps: 1, seed: 11, humanize: 1,
      sections: [{ name: "a", repeat: 64, tracks: [{ name: "lead", kind: "pitched", steps: [{ type: "note", pitches: [60], velocity: 0.8 }] }] }],
    });
    const lo = Math.pow(2, -3 / 1200), hi = Math.pow(2, 3 / 1200);
    for (const f of buildTimeline(ir)) {
      const t = f.triggers[0];
      expect(t.freqScale!).toBeGreaterThanOrEqual(lo - 1e-12);
      expect(t.freqScale!).toBeLessThanOrEqual(hi + 1e-12);
      expect(t.cutoffScale!).toBeGreaterThanOrEqual(1 - 0.06 - 1e-12);
      expect(t.cutoffScale!).toBeLessThanOrEqual(1 + 0.06 + 1e-12);
    }
  });

  it("hit (drum) triggers get timeOffset only — no freq/cutoff scale", () => {
    const t = buildTimeline(kickSong({ seed: 7, humanize: 1 }))[0].triggers[0];
    expect(t.timeOffset).toBeGreaterThan(0);
    expect(t.freqScale).toBeUndefined();
    expect(t.cutoffScale).toBeUndefined();
  });

  it("is deterministic across builds (regression for seed 7, h=1)", () => {
    const t = buildTimeline(noteSong({ seed: 7, humanize: 1 }))[0].triggers[0];
    expect(t.timeOffset).toBeCloseTo(0.0023059076874051244, 15);
    expect(t.freqScale).toBeCloseTo(1.0007079962222212, 15);
    expect(t.cutoffScale).toBeCloseTo(0.9577354468405247, 15);
    // Same build twice → identical.
    expect(buildTimeline(noteSong({ seed: 7, humanize: 1 }))[0].triggers[0]).toEqual(t);
  });

  it("roll sub-hits share the parent's timeOffset draw", () => {
    const ir = makeIr({
      steps: 1, seed: 7, humanize: 1,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "k", kind: "drum", steps: [{ type: "hit", velocity: 0.8, roll: 3 }] }] }],
    });
    const offs = buildTimeline(ir)[0].triggers.map((t) => t.timeOffset);
    expect(offs).toEqual([offs[0], offs[0], offs[0]]);
    expect(offs[0]).toBeGreaterThan(0);
  });

  it("arp sub-hits share the parent's freqScale/cutoffScale draws", () => {
    const ir = makeIr({
      steps: 1, seed: 7, humanize: 1,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "p", kind: "pitched", arp: "up", steps: [{ type: "note", pitches: [60, 64, 67], velocity: 0.8 }] }] }],
    });
    const trigs = buildTimeline(ir)[0].triggers;
    expect(trigs).toHaveLength(3);
    const fs = trigs.map((t) => t.freqScale);
    const cs = trigs.map((t) => t.cutoffScale);
    expect(fs).toEqual([fs[0], fs[0], fs[0]]);
    expect(cs).toEqual([cs[0], cs[0], cs[0]]);
  });

  it("salt independence: changing row A's content doesn't change row B's draws (coords-based)", () => {
    // Two rows with identical coordinates. Row B's note draws must be stable when row A flips
    // between hit and rest content, because each stream is keyed only by (seed, order, pos, row).
    const make = (aHasHit: boolean) => makeIr({
      steps: 2, seed: 5, humanize: 1,
      sections: [{
        name: "a", repeat: 2,
        tracks: [
          { name: "A", kind: "drum", steps: aHasHit ? [{ type: "hit", velocity: 0.8 }, { type: "hit", velocity: 0.8 }] : [{ type: "rest" }, { type: "rest" }] },
          { name: "B", kind: "pitched", steps: [{ type: "note", pitches: [60], velocity: 0.8 }, { type: "note", pitches: [64], velocity: 0.8 }] },
        ],
      }],
    });
    const rowB = (ir: SongIR) => buildTimeline(ir).map((f) =>
      f.triggers.filter((t) => t.name === "B").map((t) => [t.timeOffset, t.freqScale, t.cutoffScale]));
    expect(rowB(make(true))).toEqual(rowB(make(false)));
  });
});

// --- Phase 3 generators ---------------------------------------------------------------------

const note = (pitch: number) => ({ type: "note" as const, pitches: [pitch], velocity: 0.8 });
const chord = (...pitches: number[]) => ({ type: "note" as const, pitches, velocity: 0.8 });
const cyc = (...options: import("../ir/types").Step[]) => ({ type: "cycle" as const, options });
const cho = (...options: import("../ir/types").Step[]) => ({ type: "choice" as const, options });

describe("generators — determinism", () => {
  // A song using both choice and prob across several events.
  const song = (seed: number): SongIR => makeIr({
    steps: 4,
    seed,
    sections: [{
      name: "a", repeat: 2,
      tracks: [
        { name: "mel", kind: "pitched", steps: [cho(note(60), note(64)), { ...hit, prob: 0.5 }, rest, cho(note(67), note(72))] },
        { name: "drum", kind: "drum", steps: [{ ...hit, prob: 0.5 }, hit, { ...hit, prob: 0.5 }, rest] },
      ],
    }],
  });

  it("same seed produces identical frames", () => {
    expect(buildTimeline(song(42))).toEqual(buildTimeline(song(42)));
  });

  it("different seeds produce different frames", () => {
    expect(buildTimeline(song(42))).not.toEqual(buildTimeline(song(99)));
  });
});

describe("generators — channel independence", () => {
  // Row A carries a `?` (prob); row B carries a `[a|b]` choice. Changing row A's prob value must
  // not change row B's resolved choices, because choice and prob draw from separate RNG channels
  // keyed by the same coordinates. Construct so both rows share identical coordinates.
  const make = (probA: number): SongIR => makeIr({
    steps: 4,
    seed: 5,
    sections: [{
      name: "a", repeat: 3,
      tracks: [
        { name: "A", kind: "drum", steps: [{ ...hit, prob: probA }, { ...hit, prob: probA }, { ...hit, prob: probA }, { ...hit, prob: probA }] },
        { name: "B", kind: "pitched", steps: [cho(note(60), note(64)), cho(note(60), note(64)), cho(note(60), note(64)), cho(note(60), note(64))] },
      ],
    }],
  });
  // Extract row B's resolved triggers (pitches) per frame.
  const rowB = (ir: SongIR) =>
    buildTimeline(ir).map((f) => f.triggers.filter((t) => t.name === "B").map((t) => (t.step.type === "note" ? t.step.pitches : null)));

  it("changing row A's prob does not change row B's choices", () => {
    expect(rowB(make(0.3))).toEqual(rowB(make(0.9)));
  });
});

describe("generators — cycle", () => {
  it("advances per bar within a repeated section and continues across arrange", () => {
    // <1 5> in every slot of a 4-step bar. Bars 0..3 (repeat 4) → 1,5,1,5; a second occurrence in
    // arrange continues the global bar count (bars 4..7 → 1,5,1,5 as well, since len 2).
    const ir = makeIr({
      steps: 4,
      sections: [{
        name: "a", repeat: 4,
        tracks: [{ name: "b", kind: "pitched", steps: [cyc(note(1), note(5)), cyc(note(1), note(5)), cyc(note(1), note(5)), cyc(note(1), note(5))] }],
      }],
      arrange: ["a", "a"],
    });
    const frames = buildTimeline(ir);
    // 8 bars total × 4 steps = 32 frames. Per bar all 4 steps resolve to the same option.
    const perBar: number[] = [];
    for (let bar = 0; bar < 8; bar++) {
      const f = frames[bar * 4];
      const step = f.triggers[0].step;
      perBar.push(step.type === "note" ? step.pitches[0] : -1);
    }
    expect(perBar).toEqual([1, 5, 1, 5, 1, 5, 1, 5]);
  });
});

describe("generators — choice", () => {
  it("resolves to an exact seeded sequence (regression)", () => {
    const ir = makeIr({
      steps: 1,
      seed: 1,
      sections: [{
        name: "a", repeat: 8,
        tracks: [{ name: "m", kind: "pitched", steps: [cho(note(10), note(20), note(30))] }],
      }],
    });
    const seq = buildTimeline(ir).map((f) => {
      const s = f.triggers[0].step;
      return s.type === "note" ? s.pitches[0] : -1;
    });
    // Regression: exact resolved values for seed 1 across 8 events at pos 0..7.
    expect(seq).toEqual([30, 10, 20, 20, 30, 20, 10, 10]);
  });
});

describe("generators — prob", () => {
  it("gates events to an exact seeded set (regression)", () => {
    const ir = makeIr({
      steps: 1,
      seed: 1,
      sections: [{
        name: "a", repeat: 8,
        tracks: [{ name: "k", kind: "drum", steps: [{ ...hit, prob: 0.5 }] }],
      }],
    });
    const played = buildTimeline(ir).map((f) => f.triggers.length);
    // Regression: which of the 8 events at pos 0..7 survive the 0.5 gate for seed 1.
    expect(played).toEqual([1, 1, 1, 1, 1, 1, 0, 0]);
  });

  it("plays roughly half of many 0.5-prob events", () => {
    const ir = makeIr({
      steps: 1,
      seed: 3,
      sections: [{
        name: "a", repeat: 200,
        tracks: [{ name: "k", kind: "drum", steps: [{ ...hit, prob: 0.5 }] }],
      }],
    });
    const count = buildTimeline(ir).reduce((n, f) => n + f.triggers.length, 0);
    expect(count).toBeGreaterThanOrEqual(60);
    expect(count).toBeLessThanOrEqual(140);
  });
});

describe("generators — roll", () => {
  it("expands x*4 into 4 sub triggers and strips roll", () => {
    const ir = makeIr({
      steps: 1,
      sections: [{
        name: "a", repeat: 1,
        tracks: [{ name: "k", kind: "drum", steps: [{ ...hit, roll: 4 }] }],
      }],
    });
    const trigs = buildTimeline(ir)[0].triggers;
    expect(trigs).toHaveLength(4);
    expect(trigs.map((t) => t.sub)).toEqual([
      { i: 0, n: 4 }, { i: 1, n: 4 }, { i: 2, n: 4 }, { i: 3, n: 4 },
    ]);
    // roll stripped from emitted steps.
    for (const t of trigs) {
      expect(t.step).toEqual({ type: "hit", velocity: 0.8 });
      expect("roll" in t.step).toBe(false);
    }
  });
});

describe("generators — arp", () => {
  it("arp up explodes a chord into ascending single-pitch sub triggers", () => {
    const ir = makeIr({
      steps: 1,
      sections: [{
        name: "a", repeat: 1,
        tracks: [{ name: "p", kind: "pitched", arp: "up", steps: [chord(60, 64, 67)] }],
      }],
    });
    const trigs = buildTimeline(ir)[0].triggers;
    expect(trigs.map((t) => (t.step.type === "note" ? t.step.pitches : null))).toEqual([[60], [64], [67]]);
    expect(trigs.map((t) => t.sub)).toEqual([{ i: 0, n: 3 }, { i: 1, n: 3 }, { i: 2, n: 3 }]);
  });

  it("arp down explodes a chord into descending single-pitch sub triggers", () => {
    const ir = makeIr({
      steps: 1,
      sections: [{
        name: "a", repeat: 1,
        tracks: [{ name: "p", kind: "pitched", arp: "down", steps: [chord(60, 64, 67)] }],
      }],
    });
    const trigs = buildTimeline(ir)[0].triggers;
    expect(trigs.map((t) => (t.step.type === "note" ? t.step.pitches : null))).toEqual([[67], [64], [60]]);
    expect(trigs.map((t) => t.sub)).toEqual([{ i: 0, n: 3 }, { i: 1, n: 3 }, { i: 2, n: 3 }]);
  });

  it("a chord with roll but no arp repeats the whole chord", () => {
    const ir = makeIr({
      steps: 1,
      sections: [{
        name: "a", repeat: 1,
        tracks: [{ name: "p", kind: "pitched", steps: [{ ...chord(60, 64, 67), roll: 2 }] }],
      }],
    });
    const trigs = buildTimeline(ir)[0].triggers;
    expect(trigs).toHaveLength(2);
    expect(trigs.map((t) => (t.step.type === "note" ? t.step.pitches : null))).toEqual([[60, 64, 67], [60, 64, 67]]);
    expect(trigs.map((t) => t.sub)).toEqual([{ i: 0, n: 2 }, { i: 1, n: 2 }]);
    for (const t of trigs) expect("roll" in t.step).toBe(false);
  });
});

// --- Phase 4 gate / glide --------------------------------------------------------------------

const hold = { type: "hold" as const };

// Collect, per frame, the gateSteps of the first trigger on a single-row song (or undefined if the
// frame fired nothing).
function gates(ir: SongIR): (number | undefined)[] {
  return buildTimeline(ir).map((f) => f.triggers[0]?.gateSteps);
}

describe("gateSteps", () => {
  it("C4 _ _ _ → a single 4-step gate", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [note(60), hold, hold, hold] }] }],
    });
    expect(gates(ir)).toEqual([4, undefined, undefined, undefined]);
  });

  it("C4 _ . _ → gate 2 (rest stops the count); trailing _ is its own (no-note) frame", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [note(60), hold, rest, hold] }] }],
    });
    expect(gates(ir)).toEqual([2, undefined, undefined, undefined]);
  });

  it("the next trigger stops the count (non-hold step)", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [note(60), hold, note(62), hold] }] }],
    });
    expect(gates(ir)).toEqual([2, undefined, 2, undefined]);
  });

  it("trailing holds extend the gate to the section instance end", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [rest, note(60), hold, hold] }] }],
    });
    expect(gates(ir)).toEqual([undefined, 3, undefined, undefined]);
  });

  it("a multi-bar row's holds cross a bar boundary", () => {
    // 2-step bar, repeat 2 → total 4 frames. Row = [note, hold, hold, hold]: the note at pos 0 is
    // followed by 3 holds (wrapping across the bar boundary), so gate spans the whole instance.
    const ir = makeIr({
      steps: 2,
      sections: [{ name: "a", repeat: 2, tracks: [{ name: "lead", kind: "pitched", steps: [note(60), hold, hold, hold] }] }],
    });
    expect(gates(ir)).toEqual([4, undefined, undefined, undefined]);
  });

  it("the gate never exceeds steps-remaining in the section instance (repeat boundary)", () => {
    // One-bar row [note, hold] repeated. Within each instance the note's holds wrap, but the gate is
    // bounded by the instance end: note at pos 0 → hold at pos 1 (gate 2), then the row wraps to
    // note again at pos 2 (a fresh instance frame) → hold at pos 3 (gate 2). The count cannot bleed
    // past the instance end even though the holds would otherwise wrap forever.
    const ir = makeIr({
      steps: 2,
      sections: [{ name: "a", repeat: 2, tracks: [{ name: "lead", kind: "pitched", steps: [note(60), hold] }] }],
    });
    expect(gates(ir)).toEqual([2, undefined, 2, undefined]);
  });

  it("a 1-step row of all holds caps the gate at the instance length", () => {
    // Row = [note] but section repeats 3× with the note re-firing each bar; gate is 1 each since the
    // following frame re-triggers the note (non-hold).
    const ir = makeIr({
      steps: 1,
      sections: [{ name: "a", repeat: 3, tracks: [{ name: "lead", kind: "pitched", steps: [note(60)] }] }],
    });
    expect(gates(ir)).toEqual([1, 1, 1]);
  });

  it("sub-triggers (roll) inherit the parent's gateSteps", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "k", kind: "drum", steps: [{ ...hit, roll: 3 }, hold, hold, rest] }] }],
    });
    const trigs = buildTimeline(ir)[0].triggers;
    expect(trigs).toHaveLength(3);
    expect(trigs.map((t) => t.gateSteps)).toEqual([3, 3, 3]);
  });

  it("sub-triggers (arp) inherit the parent's gateSteps", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "p", kind: "pitched", arp: "up", steps: [chord(60, 64, 67), hold, rest, rest] }] }],
    });
    const trigs = buildTimeline(ir)[0].triggers;
    expect(trigs.map((t) => t.gateSteps)).toEqual([2, 2, 2]);
  });

  it("resolves a following cycle per-frame: hold in bar 0 (gate 2), note in bar 1 (gate 1)", () => {
    // Row: [ note, <C4 _> ] in a 2-step bar repeated twice. The cycle <note _> advances per global
    // bar: bar 0 → note's first option (index 0 = note) ... but at pos 1 the cycle resolves by GLOBAL
    // bar, which for pos 1 in bar 0 is bar 0 → options[0]. Make options[0]=note, options[1]=hold so
    // the gate walk resolves pos 1 to hold in bar 0 (gate 2) and to note in bar 1 (gate 1).
    const ir = makeIr({
      steps: 2,
      sections: [{
        name: "a", repeat: 2,
        tracks: [{ name: "lead", kind: "pitched", steps: [note(60), cyc(hold, note(72))] }],
      }],
    });
    // Frames: pos0 bar0 = note(gate: pos1 cycle@bar0→options[0]=hold → gate 2)
    //         pos1 bar0 = cycle@bar0→hold → no trigger
    //         pos2 bar1 = note(gate: pos3 cycle@bar1→options[1]=note → non-hold → gate 1)
    //         pos3 bar1 = cycle@bar1→note(72) → fires, gate 1 (instance end)
    const frames = buildTimeline(ir);
    expect(frames[0].triggers[0].gateSteps).toBe(2);
    expect(frames[1].triggers).toHaveLength(0);
    expect(frames[2].triggers[0].gateSteps).toBe(1);
    expect(frames[3].triggers[0].step.type === "note" && frames[3].triggers[0].step.pitches).toEqual([72]);
    expect(frames[3].triggers[0].gateSteps).toBe(1);
  });
});

// --- Phase 6 section fades -------------------------------------------------------------------

describe("section fade", () => {
  // A section with a hit on every step so each frame yields one trigger to sample.
  const fading = (fade: "in" | "out" | undefined) => makeIr({
    steps: 4,
    sections: [{
      name: "a", repeat: 2, ...(fade ? { fade } : {}),
      tracks: [{ name: "k", kind: "drum", steps: [hit, hit, hit, hit] }],
    }],
  });
  const vels = (ir: SongIR) => buildTimeline(ir).map((f) => {
    const s = f.triggers[0].step;
    return s.type === "hit" ? s.velocity : -1;
  });

  it("fade out strictly decreases trigger velocities across the instance", () => {
    const v = vels(fading("out")); // total = 8; factor = 1 - p/8
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThan(v[i - 1]);
    expect(v[0]).toBeCloseTo(0.8 * (1 - 0 / 8)); // first
    expect(v[4]).toBeCloseTo(0.8 * (1 - 4 / 8)); // middle
    expect(v[7]).toBeCloseTo(0.8 * (1 - 7 / 8)); // last
  });

  it("fade in starts low and ends high (strictly increasing)", () => {
    const v = vels(fading("in")); // total = 8; factor = (p+1)/8
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThan(v[i - 1]);
    expect(v[0]).toBeCloseTo(0.8 * (1 / 8));  // first non-zero
    expect(v[7]).toBeCloseTo(0.8 * (8 / 8));  // last reaches full
  });

  it("leaves velocities unchanged with no fade", () => {
    expect(vels(fading(undefined))).toEqual(Array(8).fill(0.8));
  });
});

describe("glideFrom", () => {
  it("the second note carries the first note's pitch; the first has none", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [note(60), rest, note(67), rest] }] }],
    });
    const f = buildTimeline(ir);
    expect(f[0].triggers[0].glideFrom).toBeUndefined();
    expect(f[2].triggers[0].glideFrom).toBe(60);
  });

  it("a chord glide source is its first pitch", () => {
    const ir = makeIr({
      steps: 2,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [chord(60, 64, 67), note(72)] }] }],
    });
    const f = buildTimeline(ir);
    expect(f[1].triggers[0].glideFrom).toBe(60);
  });

  it("rests between notes don't break the glide chain", () => {
    const ir = makeIr({
      steps: 4,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "lead", kind: "pitched", steps: [note(60), rest, rest, note(64)] }] }],
    });
    expect(buildTimeline(ir)[3].triggers[0].glideFrom).toBe(60);
  });

  it("glide source resets across section instances", () => {
    // One note per bar; the second instance's note must NOT glide from the first instance's note.
    const ir = makeIr({
      steps: 1,
      sections: [{ name: "a", repeat: 2, tracks: [{ name: "lead", kind: "pitched", steps: [note(60)] }] }],
      arrange: ["a", "a"],
    });
    const f = buildTimeline(ir);
    // 2 frames per instance occurrence? repeat 2 → 2 frames; arrange ["a","a"] → 4 frames, two
    // instances. The first frame of each instance has no glideFrom.
    expect(f[0].triggers[0].glideFrom).toBeUndefined(); // instance 1, bar 0
    expect(f[1].triggers[0].glideFrom).toBe(60);        // instance 1, bar 1 (same instance)
    expect(f[2].triggers[0].glideFrom).toBeUndefined(); // instance 2, bar 0 — reset
    expect(f[3].triggers[0].glideFrom).toBe(60);        // instance 2, bar 1
  });

  it("arp sub-triggers all share the parent's glideFrom", () => {
    const ir = makeIr({
      steps: 2,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "p", kind: "pitched", arp: "up", steps: [note(60), chord(64, 67, 71)] }] }],
    });
    const trigs = buildTimeline(ir)[1].triggers;
    expect(trigs.map((t) => t.glideFrom)).toEqual([60, 60, 60]);
  });

  it("drum (hit) triggers never get a glideFrom", () => {
    const ir = makeIr({
      steps: 2,
      sections: [{ name: "a", repeat: 1, tracks: [{ name: "k", kind: "drum", steps: [hit, hit] }] }],
    });
    const f = buildTimeline(ir);
    expect(f[0].triggers[0].glideFrom).toBeUndefined();
    expect(f[1].triggers[0].glideFrom).toBeUndefined();
  });
});

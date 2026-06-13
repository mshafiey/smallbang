import { describe, it, expect } from "vitest";
import {
  parseStepToken, isGridString, expandGrid, isNoteToken,
  parseRowToken, parseGroupToken,
} from "./steps";
import { makeScale, DEFAULT_SCALE } from "../engine/notes";

describe("parseStepToken — velocities", () => {
  it("maps o/x/X to ghost/normal/accent hits", () => {
    expect(parseStepToken("o")).toEqual({ type: "hit", velocity: 0.5 });
    expect(parseStepToken("x")).toEqual({ type: "hit", velocity: 0.8 });
    expect(parseStepToken("X")).toEqual({ type: "hit", velocity: 1.0 });
  });
  it("keeps rest and hold", () => {
    expect(parseStepToken(".")).toEqual({ type: "rest" });
    expect(parseStepToken("_")).toEqual({ type: "hold" });
  });
});

describe("parseStepToken — notes & chords", () => {
  it("parses a single note as a one-pitch note step at normal velocity", () => {
    expect(parseStepToken("A3")).toEqual({ type: "note", pitches: [57], velocity: 0.8 });
    expect(parseStepToken("c#4")).toEqual({ type: "note", pitches: [61], velocity: 0.8 });
  });
  it("parses a chord as a multi-pitch note step", () => {
    expect(parseStepToken("A3+C4+E4")).toEqual({
      type: "note", pitches: [57, 60, 64], velocity: 0.8,
    });
  });
  it("rejects unknown tokens", () => {
    expect(parseStepToken("q")).toBeNull();
    expect(parseStepToken("A3+q")).toBeNull();
  });
});

describe("grid", () => {
  it("treats o/x/X/./_ as a grid string", () => {
    expect(isGridString("oxX._")).toBe(true);
    expect(isNoteToken("A3")).toBe(true);
  });
  it("expands grid characters to velocity hits / hold / rest", () => {
    expect(expandGrid("oxX._")).toEqual([
      { type: "hit", velocity: 0.5 },
      { type: "hit", velocity: 0.8 },
      { type: "hit", velocity: 1.0 },
      { type: "rest" },
      { type: "hold" },
    ]);
  });
});

describe("parseRowToken — counts", () => {
  it("expands a count into N copies of the token", () => {
    expect(parseRowToken("4x")).toEqual({ steps: [
      { type: "hit", velocity: 0.8 }, { type: "hit", velocity: 0.8 },
      { type: "hit", velocity: 0.8 }, { type: "hit", velocity: 0.8 },
    ] });
    expect(parseRowToken("3.")).toEqual({ steps: [{ type: "rest" }, { type: "rest" }, { type: "rest" }] });
    expect(parseRowToken("2_")).toEqual({ steps: [{ type: "hold" }, { type: "hold" }] });
    expect(parseRowToken("2o")).toEqual({ steps: [
      { type: "hit", velocity: 0.5 }, { type: "hit", velocity: 0.5 },
    ] });
  });
  it("returns a single-element list for non-count tokens", () => {
    expect(parseRowToken("A3")).toEqual({ steps: [{ type: "note", pitches: [57], velocity: 0.8 }] });
  });
  it("returns null for unknown tokens", () => {
    expect(parseRowToken("3A4")).toBeNull();
    expect(parseRowToken("q")).toBeNull();
  });
});

describe("degrees", () => {
  const aMinor = makeScale("A", "minor", 3);
  it("resolves a bare degree to a MIDI note under the scale", () => {
    expect(parseStepToken("5", aMinor)).toEqual({ type: "note", pitches: [64], velocity: 0.8 });
  });
  it("resolves a degree chord", () => {
    expect(parseStepToken("1+3+5", aMinor)).toEqual({ type: "note", pitches: [57, 60, 64], velocity: 0.8 });
  });
  it("resolves a note token to MIDI (absolute, scale-independent)", () => {
    expect(parseStepToken("A3", aMinor)).toEqual({ type: "note", pitches: [57], velocity: 0.8 });
  });
  it("resolves a mixed note+degree chord", () => {
    expect(parseStepToken("A3+5", aMinor)).toEqual({ type: "note", pitches: [57, 64], velocity: 0.8 });
  });
  it("defaults to C major when no scale is given", () => {
    expect(parseRowToken("3")).toEqual({ steps: [{ type: "note", pitches: [52], velocity: 0.8 }] });
  });
  it("rejects degree 0 and bad tokens", () => {
    expect(parseStepToken("0", aMinor)).toBeNull();
    expect(parseStepToken("q", aMinor)).toBeNull();
  });
});

// --- Phase 3: roll/maybe suffixes -------------------------------------------

describe("parseRowToken — roll suffix (*N)", () => {
  it("attaches roll N (2-9) to a hit", () => {
    expect(parseRowToken("x*3")).toEqual({ steps: [{ type: "hit", velocity: 0.8, roll: 3 }] });
  });
  it("attaches roll to a note / degree / chord", () => {
    expect(parseRowToken("C4*2")).toEqual({ steps: [{ type: "note", pitches: [60], velocity: 0.8, roll: 2 }] });
    expect(parseRowToken("1+3+5*2")).toEqual({
      steps: [{ type: "note", pitches: [48, 52, 55], velocity: 0.8, roll: 2 }],
    });
  });
  it("rejects roll 1, 10, and 0", () => {
    expect(parseRowToken("x*1")).toEqual({ error: 'roll count must be 2-9, got "1" in "x*1"' });
    expect(parseRowToken("x*10")).toEqual({ error: 'roll count must be 2-9, got "10" in "x*10"' });
    expect(parseRowToken("x*0")).toEqual({ error: 'roll count must be 2-9, got "0" in "x*0"' });
  });
});

describe("parseRowToken — maybe suffix (?P)", () => {
  it("bare ? gives prob 0.5", () => {
    expect(parseRowToken("x?")).toEqual({ steps: [{ type: "hit", velocity: 0.8, prob: 0.5 }] });
    expect(parseRowToken("5?")).toEqual({ steps: [{ type: "note", pitches: [55], velocity: 0.8, prob: 0.5 }] });
  });
  it("?P gives prob P/100 for P 1-99", () => {
    expect(parseRowToken("x?75")).toEqual({ steps: [{ type: "hit", velocity: 0.8, prob: 0.75 }] });
    expect(parseRowToken("x?1")).toEqual({ steps: [{ type: "hit", velocity: 0.8, prob: 0.01 }] });
    expect(parseRowToken("x?99")).toEqual({ steps: [{ type: "hit", velocity: 0.8, prob: 0.99 }] });
  });
  it("rejects ?0 and ?100", () => {
    expect(parseRowToken("x?0")).toEqual({ error: 'probability must be 1-99, got "0" in "x?0"' });
    expect(parseRowToken("x?100")).toEqual({ error: 'probability must be 1-99, got "100" in "x?100"' });
  });
});

describe("parseRowToken — combined suffixes (order atom[*N][?P])", () => {
  it("parses x*3?50", () => {
    expect(parseRowToken("x*3?50")).toEqual({ steps: [{ type: "hit", velocity: 0.8, roll: 3, prob: 0.5 }] });
  });
});

describe("parseRowToken — suffixes rejected on non-atoms", () => {
  it("rejects suffixes on rest / hold", () => {
    expect(parseRowToken(".*2")).toEqual({ error: 'suffixes are not allowed on ".*2"' });
    expect(parseRowToken("_?50")).toEqual({ error: 'suffixes are not allowed on "_?50"' });
  });
  it("rejects suffixes on count tokens", () => {
    expect(parseRowToken("4x*2")).toEqual({ error: 'count tokens cannot take suffixes: "4x*2"' });
    expect(parseRowToken("4x?50")).toEqual({ error: 'count tokens cannot take suffixes: "4x?50"' });
  });
});

// --- Phase 3: cycle / choice groups -----------------------------------------

describe("parseGroupToken — cycle <...>", () => {
  it("parses a space-separated cycle of degrees", () => {
    expect(parseGroupToken("<1 5 6 4>")).toEqual({
      steps: [{ type: "cycle", options: [
        { type: "note", pitches: [48], velocity: 0.8 },
        { type: "note", pitches: [55], velocity: 0.8 },
        { type: "note", pitches: [57], velocity: 0.8 },
        { type: "note", pitches: [53], velocity: 0.8 },
      ] }],
    });
  });
  it("allows a one-element cycle and plain hits / rests", () => {
    expect(parseGroupToken("<x>")).toEqual({
      steps: [{ type: "cycle", options: [{ type: "hit", velocity: 0.8 }] }],
    });
    expect(parseGroupToken("<x .>")).toEqual({
      steps: [{ type: "cycle", options: [{ type: "hit", velocity: 0.8 }, { type: "rest" }] }],
    });
  });
});

describe("parseGroupToken — choice [a|b|c]", () => {
  it("parses a pipe-separated choice", () => {
    expect(parseGroupToken("[1|5|8]")).toEqual({
      steps: [{ type: "choice", options: [
        { type: "note", pitches: [48], velocity: 0.8 },
        { type: "note", pitches: [55], velocity: 0.8 },
        { type: "note", pitches: [60], velocity: 0.8 },
      ] }],
    });
  });
});

describe("parseGroupToken — group errors", () => {
  it("rejects an empty group", () => {
    expect(parseGroupToken("<>")).toEqual({ error: 'empty group "<>"' });
    expect(parseGroupToken("[]")).toEqual({ error: 'empty group element in "[]"' });
  });
  it("rejects an empty choice element", () => {
    expect(parseGroupToken("[1||5]")).toEqual({ error: 'empty group element in "[1||5]"' });
  });
  it("rejects suffixes inside groups", () => {
    expect(parseGroupToken("<x*2>")).toEqual({ error: 'suffixes are not allowed inside groups: "<x*2>"' });
  });
  it("rejects nesting", () => {
    expect(parseGroupToken("<x [1|2]>")).toEqual({ error: 'groups cannot be nested: "<x [1|2]>"' });
  });
  it("rejects an unknown element", () => {
    expect(parseGroupToken("<x q>")).toEqual({ error: 'unknown group element "q" in "<x q>"' });
  });
});

describe("@N numeric velocity", () => {
  it("maps C4@100 to velocity 100/127", () => {
    const r = parseRowToken("C4@100", DEFAULT_SCALE);
    expect(r).toEqual({ steps: [{ type: "note", pitches: [60], velocity: 100 / 127 }] });
  });
  it("maps x@120 hit velocity", () => {
    const r = parseRowToken("x@120", DEFAULT_SCALE);
    expect(r).toEqual({ steps: [{ type: "hit", velocity: 120 / 127 }] });
  });
  it("rejects velocity > 127", () => {
    const r = parseRowToken("C4@200", DEFAULT_SCALE);
    expect(r).toMatchObject({ error: expect.stringContaining("velocity must be 0-127") });
  });
  it("rejects non-integer velocity", () => {
    const r = parseRowToken("C4@5.5", DEFAULT_SCALE);
    expect(r).toMatchObject({ error: expect.stringContaining("velocity must be 0-127") });
  });
  it("composes @N with roll suffix (x@64*3)", () => {
    expect(parseRowToken("x@64*3", DEFAULT_SCALE)).toEqual({ steps: [{ type: "hit", velocity: 64 / 127, roll: 3 }] });
  });
  it("composes @N with prob suffix (C4@100?50)", () => {
    expect(parseRowToken("C4@100?50", DEFAULT_SCALE)).toEqual({ steps: [{ type: "note", pitches: [60], velocity: 100 / 127, prob: 0.5 }] });
  });
  it("accepts @0 (silence) and @127 (max)", () => {
    expect(parseRowToken("C4@0", DEFAULT_SCALE)).toEqual({ steps: [{ type: "note", pitches: [60], velocity: 0 }] });
    expect(parseRowToken("C4@127", DEFAULT_SCALE)).toEqual({ steps: [{ type: "note", pitches: [60], velocity: 1 }] });
  });
  it("rejects @N on a rest", () => {
    expect(parseRowToken(".@64", DEFAULT_SCALE)).toMatchObject({ error: expect.stringContaining("not allowed") });
  });
});

describe("Hz literal", () => {
  it("440Hz parses to fractional MIDI 69", () => {
    const r = parseRowToken("440Hz", DEFAULT_SCALE);
    expect(r).toMatchObject({ steps: [{ type: "note", velocity: expect.any(Number) }] });
    if (r && "steps" in r && r.steps[0].type === "note") {
      expect(r.steps[0].pitches[0]).toBeCloseTo(69, 9);
    }
  });
  it("rejects non-positive Hz", () => {
    expect(parseRowToken("0Hz", DEFAULT_SCALE)).toMatchObject({ error: expect.stringContaining("Hz") });
  });
  it("261.6Hz parses through parseRowToken to a fractional pitch", () => {
    const r = parseRowToken("261.6Hz", DEFAULT_SCALE);
    if (r && "steps" in r && r.steps[0].type === "note") {
      expect(r.steps[0].pitches[0]).toBeCloseTo(60, 1); // ~middle C
    } else { throw new Error("expected a note step"); }
  });
  it("rejects 0Hz inside a group with the Hz error", () => {
    expect(parseRowToken("<0Hz>", DEFAULT_SCALE)).toMatchObject({ error: expect.stringContaining("Hz value must be positive") });
  });
});

describe("inline glide ->", () => {
  it("E4->G4 is a note with a glide target", () => {
    const r = parseRowToken("E4->G4", DEFAULT_SCALE);
    if (r && "steps" in r && r.steps[0].type === "note") {
      expect(r.steps[0].pitches[0]).toBe(64);     // E4
      expect(r.steps[0].glideTo).toBe(67);        // G4
    } else { throw new Error("expected a note step"); }
  });
  it("rejects a non-positive Hz on either side of a glide with the Hz error", () => {
    expect(parseRowToken("0Hz->C4", DEFAULT_SCALE)).toMatchObject({ error: expect.stringContaining("Hz value must be positive") });
  });
});

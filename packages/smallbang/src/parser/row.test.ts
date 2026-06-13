import { describe, it, expect } from "vitest";
import { parseRow, splitRowTokens, splitRowTokenSpans } from "./row";

describe("parseRow", () => {
  it("parses a contiguous drum grid as a drum track", () => {
    const r = parseRow("kick", "x...x...x...x...", 16, 5);
    expect(r.error).toBeUndefined();
    expect(r.track!.name).toBe("kick");
    expect(r.track!.kind).toBe("drum");
    expect(r.track!.steps).toHaveLength(16);
    expect(r.track!.steps[0]).toEqual({ type: "hit", velocity: 0.8 });
  });

  it("parses space-separated notes as a pitched track", () => {
    const r = parseRow("bass", "A1 . A1 . C2 . C2 . G1 . G1 . A1 . A1 .", 16, 9);
    expect(r.error).toBeUndefined();
    expect(r.track!.kind).toBe("pitched");
    expect(r.track!.steps[0]).toEqual({ type: "note", pitches: [33], velocity: 0.8 });
    expect(r.track!.steps[1]).toEqual({ type: "rest" });
  });

  it("accepts a 32-step (two-bar) note row", () => {
    const thirtyTwo = "A1 . ".repeat(16).trim(); // 32 tokens
    const r = parseRow("bass", thirtyTwo, 16, 9);
    expect(r.error).toBeUndefined();
    expect(r.track!.kind).toBe("pitched");
    expect(r.track!.steps).toHaveLength(32);
  });

  it("accepts a 32-char (two-bar) drum grid row", () => {
    const r = parseRow("kick", "x...x...x...x...x...x...x...x...", 16, 4);
    expect(r.error).toBeUndefined();
    expect(r.track!.kind).toBe("drum");
    expect(r.track!.steps).toHaveLength(32);
  });

  it("errors when the length is not a multiple of steps", () => {
    const r = parseRow("bass", "A1 . ".repeat(12).trim(), 16, 7); // 24 tokens
    expect(r.track).toBeUndefined();
    expect(r.error!.line).toBe(7);
    expect(r.error!.message).toMatch(/multiple of 16/);
  });

  it("treats a too-short row (not a multiple) as an error", () => {
    const r = parseRow("kick", "x...x...", 16, 3); // 8 steps
    expect(r.track).toBeUndefined();
    expect(r.error!.line).toBe(3);
    expect(r.error!.message).toMatch(/multiple of 16/);
  });

  it("errors on an unknown token", () => {
    const r = parseRow("bass", "A1 . wat . " + ". . . . . . . . . . . .", 16, 7);
    expect(r.error!.line).toBe(7);
    expect(r.error!.message).toMatch(/wat/);
  });

  it("expands counts when checking row length", () => {
    const r = parseRow("hat", "4x 4. 4x 4.", 16, 1);   // 4+4+4+4 = 16 steps
    expect(r.error).toBeUndefined();
    expect(r.track?.steps.length).toBe(16);
    expect(r.track?.kind).toBe("drum");
  });

  it("parses a degree row as pitched (default C-major scale)", () => {
    const r = parseRow("lead", "1 . 4 . 5 . 1 .", 8, 1);
    expect(r.error).toBeUndefined();
    expect(r.track?.steps.length).toBe(8);
    expect(r.track?.kind).toBe("pitched");
  });
});

// --- Phase 3: bracket-aware tokenizer ---------------------------------------

describe("splitRowTokens", () => {
  it("keeps a <...> group together despite inner spaces", () => {
    expect(splitRowTokens("<1 5 6 4> . x .")).toEqual(["<1 5 6 4>", ".", "x", "."]);
  });
  it("keeps a [a|b] group together", () => {
    expect(splitRowTokens("x [1|5|8] . .")).toEqual(["x", "[1|5|8]", ".", "."]);
  });
  it("returns null on unbalanced brackets", () => {
    expect(splitRowTokens("<1 5 . .")).toBeNull();
    expect(splitRowTokens("1 5> . .")).toBeNull();
    expect(splitRowTokens("[1|5 . .")).toBeNull();
  });
  it("splitRowTokenSpans gives correct column spans with a baseCol offset", () => {
    const spans = splitRowTokenSpans("x . .", 5);
    expect(spans).not.toBeNull();
    expect(spans![0]).toEqual({ token: "x", span: { line: 0, startCol: 5, endCol: 6 } });
    expect(spans![1]).toEqual({ token: ".", span: { line: 0, startCol: 7, endCol: 8 } });
  });
  it("splitRowTokenSpans spans a <...> group as one token", () => {
    const spans = splitRowTokenSpans("<1 5> .", 0);
    expect(spans![0].span).toEqual({ line: 0, startCol: 0, endCol: 5 });
  });
  it("splitRowTokenSpans returns null on unbalanced brackets", () => {
    expect(splitRowTokenSpans("<1 5 .", 0)).toBeNull();
  });
});

describe("parseRow — groups in a row", () => {
  it("expands a cycle token to one cycle step within the row", () => {
    const r = parseRow("lead", "<1 5 6 4> . . .", 4, 5);
    expect(r.error).toBeUndefined();
    expect(r.track!.steps).toHaveLength(4);
    expect(r.track!.steps[0].type).toBe("cycle");
    expect(r.track!.kind).toBe("pitched");
  });
  it("errors on unbalanced brackets", () => {
    const r = parseRow("lead", "<1 5 6 . . .", 4, 5);
    expect(r.error!.line).toBe(5);
    expect(r.error!.message).toMatch(/Unbalanced/);
  });
  it("surfaces a suffix-on-group as the group's friendly error", () => {
    // A group cannot take a suffix; the trailing *2 makes the bracket token unbalanced/invalid.
    const r = parseRow("lead", "<1 5>*2 . .", 4, 5);
    expect(r.error).toBeDefined();
  });
});

// --- Phase 3: row transforms ------------------------------------------------

describe("parseRow — transforms", () => {
  it("rev reverses the expanded steps", () => {
    const r = parseRow("kick", "x . . . rev", 4, 5);
    expect(r.error).toBeUndefined();
    expect(r.track!.steps.map((s) => s.type)).toEqual(["rest", "rest", "rest", "hit"]);
  });

  it("fast N folds the pattern: out[i] = in[(i*N) % L]", () => {
    const r = parseRow("kick", "x . x . fast 2", 4, 5);
    expect(r.error).toBeUndefined();
    // in = [hit,rest,hit,rest]; out[i]=in[(2i)%4] = [hit,hit,hit,hit]
    expect(r.track!.steps.map((s) => s.type)).toEqual(["hit", "hit", "hit", "hit"]);
  });

  it("slow N stretches: length becomes L*N, holds fill between", () => {
    const r = parseRow("kick", "x x x x slow 2", 4, 5); // L=4 -> 8
    expect(r.error).toBeUndefined();
    expect(r.track!.steps).toHaveLength(8);
    expect(r.track!.steps.map((s) => s.type)).toEqual(
      ["hit", "hold", "hit", "hold", "hit", "hold", "hit", "hold"],
    );
  });

  it("composes transforms left to right (rev fast 2)", () => {
    const r = parseRow("kick", "x x . . rev fast 2", 4, 5);
    expect(r.error).toBeUndefined();
    // rev: [rest,rest,hit,hit]; fast2: out[i]=in[(2i)%4] = [rest,hit,rest,hit]
    expect(r.track!.steps.map((s) => s.type)).toEqual(["rest", "hit", "rest", "hit"]);
  });

  it("allows duplicate transforms (rev rev)", () => {
    const r = parseRow("kick", "x . . . rev rev", 4, 5);
    expect(r.error).toBeUndefined();
    expect(r.track!.steps.map((s) => s.type)).toEqual(["hit", "rest", "rest", "rest"]);
  });

  it("arp up sets the track flag without changing steps", () => {
    const r = parseRow("pad", "1+3+5 . . . arp up", 4, 5);
    expect(r.error).toBeUndefined();
    expect(r.track!.arp).toBe("up");
    expect(r.track!.steps).toHaveLength(4);
  });

  it("arp down sets the down flag", () => {
    const r = parseRow("pad", "1+3+5 . . . arp down", 4, 5);
    expect(r.track!.arp).toBe("down");
  });

  it("rejects fast 0 / fast 1 / non-integer", () => {
    expect(parseRow("k", "x . . . fast 0", 4, 5).error!.message).toMatch(/fast needs a whole number/);
    expect(parseRow("k", "x . . . fast 1", 4, 5).error!.message).toMatch(/fast needs a whole number/);
    expect(parseRow("k", "x . . . fast q", 4, 5).error!.message).toMatch(/fast needs a whole number/);
  });

  it("rejects slow 0 and arp without a direction", () => {
    expect(parseRow("k", "x . . . slow 0", 4, 5).error!.message).toMatch(/slow needs a whole number/);
    expect(parseRow("k", "x . . . arp sideways", 4, 5).error!.message).toMatch(/arp needs/);
  });
});

// --- Phase 3: euclidean spread ----------------------------------------------

describe("parseRow — spread", () => {
  it("spread K lays K hits over `steps` slots", () => {
    const r = parseRow("kick", "spread 4", 16, 5);
    expect(r.error).toBeUndefined();
    expect(r.track!.steps).toHaveLength(16);
    expect(r.track!.kind).toBe("drum");
    const grid = r.track!.steps.map((s) => (s.type === "hit" ? "x" : ".")).join("");
    expect(grid).toBe("x...x...x...x...");
    expect(r.track!.steps[0]).toEqual({ type: "hit", velocity: 0.8 });
  });

  it("spread K rotate R rotates the pattern right", () => {
    const r = parseRow("kick", "spread 4 rotate 2", 16, 5);
    expect(r.error).toBeUndefined();
    const grid = r.track!.steps.map((s) => (s.type === "hit" ? "x" : ".")).join("");
    expect(grid).toBe("..x...x...x...x.");
  });

  it("spread may be followed by transforms (spread 5 rev)", () => {
    const r = parseRow("hat", "spread 5 rev", 8, 5);
    expect(r.error).toBeUndefined();
    const plain = parseRow("hat", "spread 5", 8, 5).track!.steps.map((s) => (s.type === "hit" ? "x" : ".")).join("");
    const reversed = r.track!.steps.map((s) => (s.type === "hit" ? "x" : ".")).join("");
    expect(reversed).toBe([...plain].reverse().join(""));
  });

  it("rejects spread K outside 1..steps", () => {
    expect(parseRow("k", "spread 0", 16, 5).error!.message).toMatch(/spread count must be 1-16/);
    expect(parseRow("k", "spread 17", 16, 5).error!.message).toMatch(/spread count must be 1-16/);
  });

  it("rejects spread combined with a pattern", () => {
    const r = parseRow("kick", "x . . . spread 3", 16, 5);
    expect(r.error!.message).toMatch(/spread must be the only pattern/);
  });
});

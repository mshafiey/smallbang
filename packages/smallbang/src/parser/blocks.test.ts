import { describe, it, expect } from "vitest";
import { readBlocks } from "./blocks";

describe("readBlocks", () => {
  it("collects an indented body until dedent", () => {
    const text = ["tempo", "  0  120", "  4  140", "bpm 120"].join("\n");
    const { blocks } = readBlocks(text);
    expect(blocks).toEqual([
      { keyword: "tempo", args: "", body: ["0  120", "4  140"], bodyLines: [2, 3], startLine: 1 },
    ]);
  });
  it("bodyLines gives the raw 1-based line of each body entry, skipping blanks/comments", () => {
    const text = ["tempo", "  0 120", "", "  # note", "  4 140"].join("\n");
    const { blocks } = readBlocks(text);
    expect(blocks[0].body).toEqual(["0 120", "4 140"]);
    expect(blocks[0].bodyLines).toEqual([2, 5]); // 1-based raw lines of the two real body entries
  });
  it("handles two adjacent blocks", () => {
    const text = ["bend lead", "  0  0", "auto lead cc74", "  0  40"].join("\n");
    const { blocks } = readBlocks(text);
    expect(blocks.map((b) => b.keyword)).toEqual(["bend", "auto"]);
    expect(blocks[0].args).toBe("lead");
    expect(blocks[1].args).toBe("lead cc74");
  });
  it("ignores non-block lines", () => {
    expect(readBlocks("bpm 120\nkick x x x x").blocks).toEqual([]);
  });
  it("handles a block that ends at EOF with no trailing newline", () => {
    const text = "tempo\n  0  120\n  4  140";
    const { blocks } = readBlocks(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].body).toEqual(["0  120", "4  140"]);
  });
  it("handles an opener with an empty body", () => {
    const { blocks } = readBlocks("tempo\nbpm 120");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].body).toEqual([]);
  });
});

import { describe, it, expect } from "vitest";
import { readBlocks } from "./blocks";

describe("readBlocks", () => {
  it("collects an indented body until dedent", () => {
    const text = ["tempo", "  0  120", "  4  140", "bpm 120"].join("\n");
    const blocks = readBlocks(text);
    expect(blocks).toEqual([
      { keyword: "tempo", args: "", body: ["0  120", "4  140"], startLine: 1 },
    ]);
  });
  it("handles two adjacent blocks", () => {
    const text = ["bend lead", "  0  0", "auto lead cc74", "  0  40"].join("\n");
    const blocks = readBlocks(text);
    expect(blocks.map((b) => b.keyword)).toEqual(["bend", "auto"]);
    expect(blocks[0].args).toBe("lead");
    expect(blocks[1].args).toBe("lead cc74");
  });
  it("ignores non-block lines", () => {
    expect(readBlocks("bpm 120\nkick x x x x")).toEqual([]);
  });
});

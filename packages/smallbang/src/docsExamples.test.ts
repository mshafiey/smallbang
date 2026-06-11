import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseTrack } from "./parser/parser";

const here = dirname(fileURLToPath(import.meta.url));
const docsDir = join(here, "..", "..", "..", "docs");

// A fenced block is validated iff its tag is "" or "track".
// Tag anything that is not a complete parseable .track file (shell, diagrams,
// cheat sheets, deliberately-broken error examples) as ```text / ```bash etc.
function trackBlocks(markdown: string): { index: number; code: string }[] {
  const blocks: { index: number; code: string }[] = [];
  const re = /^```([^\n]*)\n([\s\S]*?)^```\s*$/gm;
  let m: RegExpExecArray | null;
  let index = 0;
  while ((m = re.exec(markdown)) !== null) {
    const tag = m[1].trim();
    index++;
    if (tag === "" || tag === "track") blocks.push({ index, code: m[2] });
  }
  return blocks;
}

describe.each(["language-reference.md", "language-tutorial.md"])("%s", (doc) => {
  const text = readFileSync(join(docsDir, doc), "utf8");
  const blocks = trackBlocks(text);

  it("contains track examples", () => {
    expect(blocks.length).toBeGreaterThan(0);
  });

  it.each(blocks.map((b) => [b.index, b] as const))(
    "block #%i parses without errors",
    (_i, block) => {
      const { errors } = parseTrack(block.code);
      expect(errors, errors.map((e) => `line ${e.line}: ${e.message}`).join("\n")).toEqual([]);
    },
  );
});

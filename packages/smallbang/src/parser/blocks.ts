export interface RawBlock {
  keyword: "timeline" | "bend" | "auto" | "tempo";
  args: string;       // text after the keyword on the opener line, trimmed
  body: string[];     // trimmed body lines (comments/blank removed)
  bodyLines: number[]; // 1-based raw line of each body entry (parallel to body)
  startLine: number;  // 1-based line of the opener
}

export const LANE_KEYWORDS = ["timeline", "bend", "auto", "tempo"] as const;
const OPENER_RE = new RegExp(`^(${LANE_KEYWORDS.join("|")})\\b\\s*(.*)$`);
const indentOf = (s: string): number => s.length - s.replace(/^[ \t]+/, "").length;

export interface ReadBlocksResult {
  blocks: RawBlock[];
  // 0-based indexes of every line a block consumed: opener lines plus all body lines
  // (including blank/comment lines skipped inside a block's span). The dedent line that
  // terminates a block is NOT included. Lets Pass-2 skip exactly these lines.
  consumedLines: Set<number>;
}

// Read all lane blocks. A block opens on a keyword line at indent D; body lines are those with
// indent > D until a line with indent <= D (or EOF). Blank/comment lines inside are skipped.
export function readBlocks(text: string): ReadBlocksResult {
  const lines = text.split(/\r?\n/);
  const blocks: RawBlock[] = [];
  const consumedLines = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const m = OPENER_RE.exec(trimmed);
    if (!m || indentOf(raw) !== 0) continue; // openers live at column 0
    const block: RawBlock = {
      keyword: m[1] as RawBlock["keyword"],
      args: m[2].trim(),
      body: [],
      bodyLines: [],
      startLine: i + 1,
    };
    consumedLines.add(i); // opener line
    let j = i + 1;
    for (; j < lines.length; j++) {
      const bl = lines[j];
      const bt = bl.trim();
      if (indentOf(bl) === 0 && bt !== "" && !bt.startsWith("#")) break; // dedent ends the block
      consumedLines.add(j); // body line (incl. skipped blank/comment lines within the span)
      if (bt === "" || bt.startsWith("#")) continue;
      block.body.push(bt);
      block.bodyLines.push(j + 1); // 1-based raw line of this body entry
    }
    blocks.push(block);
    i = j - 1;
  }
  return { blocks, consumedLines };
}

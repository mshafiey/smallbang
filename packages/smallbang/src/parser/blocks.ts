export interface RawBlock {
  keyword: "timeline" | "bend" | "auto" | "tempo";
  args: string;       // text after the keyword on the opener line, trimmed
  body: string[];     // trimmed body lines (comments/blank removed)
  startLine: number;  // 1-based line of the opener
}

const OPENER_RE = /^(timeline|bend|auto|tempo)\b\s*(.*)$/;
const indentOf = (s: string): number => s.length - s.replace(/^[ \t]+/, "").length;

// Read all lane blocks. A block opens on a keyword line at indent D; body lines are those with
// indent > D until a line with indent <= D (or EOF). Blank/comment lines inside are skipped.
export function readBlocks(text: string): RawBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: RawBlock[] = [];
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
      startLine: i + 1,
    };
    let j = i + 1;
    for (; j < lines.length; j++) {
      const bl = lines[j];
      const bt = bl.trim();
      if (bt === "" || bt.startsWith("#")) continue;
      if (indentOf(bl) === 0) break; // dedent to column 0 ends the block
      block.body.push(bt);
    }
    blocks.push(block);
    i = j - 1;
  }
  return blocks;
}

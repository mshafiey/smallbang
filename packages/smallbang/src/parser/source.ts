// One contiguous run of source text. `line` is 1-based (matches ParseError.line);
// columns are 0-based, half-open [startCol, endCol) into that line's raw text.
export interface SourceSpan { line: number; startCol: number; endCol: number }

// Threaded through the parser when provenance is requested. Carries the raw lines so any
// construction site can compute a span against the original text.
export interface SourceCtx { lines: string[] }

export function leadingWs(line: string): number {
  return line.match(/^[ \t]*/)?.[0].length ?? 0;
}

// Whitespace-delimited tokens with their columns. Does NOT keep <...>/[...] groups intact —
// for row patterns use splitRowTokenSpans (row.ts), which mirrors the grouping rule.
// `fromCol` should sit at a token start or in whitespace; passing a column mid-token will
// truncate that token (callers always pass a boundary column).
export function tokenColumns(line: string, fromCol = 0): { token: string; startCol: number; endCol: number }[] {
  const out: { token: string; startCol: number; endCol: number }[] = [];
  const re = /\S+/g;
  re.lastIndex = fromCol;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    out.push({ token: m[0], startCol: m.index, endCol: m.index + m[0].length });
  }
  return out;
}

// Per-character spans for a grid string (`x...x`) whose first char is at `startCol` on `line1`.
export function gridColumns(grid: string, line1: number, startCol: number): SourceSpan[] {
  return [...grid].map((_ch, i) => ({ line: line1, startCol: startCol + i, endCol: startCol + i + 1 }));
}

export interface Range { startLine: number; startCol: number; endLine: number; endCol: number }

export function lineAt(text: string, line: number): string { return text.split(/\r?\n/)[line] ?? ""; }

export interface TokenSpan { token: string; startCol: number; endCol: number }
// The whitespace-delimited token containing (or ending at) `col` on the given line text.
export function tokenAt(lineText: string, col: number): TokenSpan | null {
  const re = /\S+/g; let m: RegExpExecArray | null;
  while ((m = re.exec(lineText)) !== null) {
    if (col >= m.index && col <= m.index + m[0].length) return { token: m[0], startCol: m.index, endCol: m.index + m[0].length };
  }
  return null;
}

export type ContextKind = "lineStart" | "preset" | "sample" | "kit" | "scaleFlavour" | "param" | "autoTarget" | "other";
// Classify what a completion at `col` on `lineText` should offer, from the prefix.
export function classifyContext(lineText: string, col: number): { kind: ContextKind } {
  const prefix = lineText.slice(0, col);
  const toks = prefix.split(/\s+/).filter(Boolean);
  if (toks.length === 0) return { kind: "lineStart" };
  if (/=\s*preset\s+\S*$/.test(prefix)) return { kind: "preset" };
  if (/=\s*sample\s+\S*$/.test(prefix)) return { kind: "sample" };
  if (/^use\s+kit\s+\S*$/.test(prefix)) return { kind: "kit" };
  if (/^scale\s+\S+\s+\S*$/.test(prefix)) return { kind: "scaleFlavour" };
  if (/^auto\s+\S+\s+\S*$/.test(prefix)) return { kind: "autoTarget" };
  if (/^inst\s+\S+\s*=\s*\S+\s+/.test(prefix)) return { kind: "param" }; // past the source token on an inst line
  return { kind: "other" };
}

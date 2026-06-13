// Shared span helpers for the four lane parsers (tempo/bend/auto/timeline). Keeping them here
// stops the parsers from drifting apart when one is edited.
import type { SourceSpan } from "../source";
import { leadingWs, tokenColumns } from "../source";

// Span of the opener line's content (leading whitespace dropped, to end of line).
export function openerSpan(lines: string[], openerLine: number): SourceSpan {
  const raw = lines[openerLine - 1];
  return { line: openerLine, startCol: leadingWs(raw), endCol: raw.length };
}

// Find the span of the `target` token on the opener line (first match).
export function targetSpan(
  lines: string[], openerLine: number, target: string,
): SourceSpan | undefined {
  const raw = lines[openerLine - 1];
  const tok = tokenColumns(raw).find((c) => c.token === target);
  return tok ? { line: openerLine, startCol: tok.startCol, endCol: tok.endCol } : undefined;
}

// Whole-content span of a body line PLUS its tokenColumns, so callers can pick value/field tokens
// without re-tokenizing.
export function laneLineSpan(
  lines: string[], lineNo: number,
): { span: SourceSpan; cols: { token: string; startCol: number; endCol: number }[] } {
  const raw = lines[lineNo - 1];
  return {
    span: { line: lineNo, startCol: leadingWs(raw), endCol: raw.length },
    cols: tokenColumns(raw),
  };
}

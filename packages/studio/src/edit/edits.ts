import type { SourceSpan } from "smallbang";

// A surgical replacement on one line. line is 1-based; cols are 0-based, half-open [startCol,endCol).
export interface TextEdit { line: number; startCol: number; endCol: number; text: string }

export function spanToEdit(loc: SourceSpan, text: string): TextEdit {
  return { line: loc.line, startCol: loc.startCol, endCol: loc.endCol, text };
}

// Apply one edit, preserving the document's existing line separators.
export function applyEdit(text: string, edit: TextEdit): string {
  const sep = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const i = edit.line - 1;
  if (i < 0 || i >= lines.length) return text;
  const ln = lines[i];
  lines[i] = ln.slice(0, edit.startCol) + edit.text + ln.slice(edit.endCol);
  return lines.join(sep);
}

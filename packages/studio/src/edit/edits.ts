import type { SourceSpan } from "smallbang-sound-engine";

// A surgical replacement on one line. line is 1-based; cols are 0-based, half-open [startCol,endCol).
export interface TextEdit { line: number; startCol: number; endCol: number; text: string }
// Insert `text` as a NEW line after `afterLine` (1-based; 0 = before the first line).
export interface LineInsert { afterLine: number; text: string }
// Delete the line at `deleteLine` (1-based).
export interface LineDelete { deleteLine: number }
export type Edit = TextEdit | LineInsert | LineDelete | ReplaceAll;
// Replace the ENTIRE document (used by structural project edits that re-serialize a block).
export interface ReplaceAll { replaceAll: string }
export function isReplaceAll(e: Edit): e is ReplaceAll { return (e as ReplaceAll).replaceAll !== undefined; }

export function isLineInsert(e: Edit): e is LineInsert {
  return (e as LineInsert).afterLine !== undefined;
}
export function isLineDelete(e: Edit): e is LineDelete {
  return (e as LineDelete).deleteLine !== undefined;
}
export function spanToEdit(loc: SourceSpan, text: string): TextEdit {
  return { line: loc.line, startCol: loc.startCol, endCol: loc.endCol, text };
}

// Apply one edit (replacement or line-insert), preserving the document's existing line separators.
export function applyEdit(text: string, edit: Edit): string {
  if (isReplaceAll(edit)) return edit.replaceAll;
  const sep = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  if (isLineInsert(edit)) {
    const at = Math.max(0, Math.min(edit.afterLine, lines.length));
    lines.splice(at, 0, edit.text);
    return lines.join(sep);
  }
  if (isLineDelete(edit)) {
    const at = edit.deleteLine - 1;
    if (at < 0 || at >= lines.length) return text;
    lines.splice(at, 1);
    return lines.join(sep);
  }
  const i = edit.line - 1;
  if (i < 0 || i >= lines.length) return text;
  const ln = lines[i];
  lines[i] = ln.slice(0, edit.startCol) + edit.text + ln.slice(edit.endCol);
  return lines.join(sep);
}

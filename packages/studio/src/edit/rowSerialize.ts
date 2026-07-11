import type { GridRow } from "../model/gridModel";
import type { TextEdit } from "./edits";

function sameLoc(a?: { line: number; startCol: number; endCol: number }, b?: { line: number; startCol: number; endCol: number }): boolean {
  return !!a && !!b && a.line === b.line && a.startCol === b.startCol && a.endCol === b.endCol;
}

// Rebuild a row's step-token region with `overrides` (cellIndex -> token). One TextEdit spanning
// firstCell.startCol..lastCell.endCol on the row's line; un-overridden cells reproduce `source`.
// Shared-loc runs (one token covering several cells) are emitted once; an override onto such a
// shared cell is rejected (return null) — it is not individually editable.
export function serializeRow(row: GridRow, overrides: Map<number, string>): TextEdit | null {
  const cells = row.cells;
  if (cells.length === 0) return null;
  const line = cells[0].loc?.line;
  const tokens: string[] = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (!c.loc || c.loc.line !== line) return null; // need single-line, located cells
    const sharedPrev = i > 0 && sameLoc(c.loc, cells[i - 1].loc);
    const sharedNext = i < cells.length - 1 && sameLoc(c.loc, cells[i + 1].loc);
    if (overrides.has(i) && (sharedPrev || sharedNext)) return null; // can't edit one cell of a shared token
    if (sharedPrev) continue; // shared-loc run: already emitted by the first cell
    tokens.push(overrides.get(i) ?? c.source ?? c.display);
  }
  const first = cells[0].loc!;
  const last = cells[cells.length - 1].loc!;
  return { line: first.line, startCol: first.startCol, endCol: last.endCol, text: tokens.join(" ") };
}

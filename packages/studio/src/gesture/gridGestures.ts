// packages/studio/src/gesture/gridGestures.ts
import type { GridCell } from "../model/gridModel";
import { spanToEdit, type TextEdit } from "../edit/edits";

// rest <-> hit. For a note cell, toggle the note off (-> rest); a rest toggles to a default hit "x".
export function toggleCell(cell: GridCell): TextEdit | null {
  if (!cell.editable || !cell.loc) return null;
  if (cell.value === "rest") return spanToEdit(cell.loc, "x");
  // hit/ghost/accent/note -> rest
  return spanToEdit(cell.loc, ".");
}

// Cycle a drum hit's level: o -> x -> X -> o. Only on hit-family cells.
export function cycleVelocity(cell: GridCell): TextEdit | null {
  if (!cell.editable || !cell.loc) return null;
  const next: Record<string, string> = { o: "x", x: "X", X: "o" };
  const cur = cell.display;
  if (!(cur in next)) return null; // not a drum-glyph cell (e.g. a note)
  return spanToEdit(cell.loc, next[cur]);
}

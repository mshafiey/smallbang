import { spanToEdit, type TextEdit } from "../edit/edits";
import type { GridCell } from "../model/gridModel";
import { midiToName } from "../util/noteName";

const chordToken = (midis: number[]): string => midis.map(midiToName).join("+");

// Write a chord onto an editable empty (rest) cell as ONE token.
export function addChord(restCell: GridCell, midis: number[]): TextEdit | null {
  if (restCell.value !== "rest" || !restCell.editable || !restCell.loc) return null;
  return spanToEdit(restCell.loc, chordToken(midis));
}

// Convert an editable single note into a chord (its own pitch is the caller-chosen root).
export function noteToChord(cell: GridCell, midis: number[]): TextEdit | null {
  if (cell.value !== "note" || !cell.editable || !cell.loc) return null;
  return spanToEdit(cell.loc, chordToken(midis));
}

// Remove a whole chord: the token becomes a rest.
export function removeChord(cell: GridCell): TextEdit | null {
  if (!cell.chordEditable || !cell.loc) return null;
  return spanToEdit(cell.loc, ".");
}

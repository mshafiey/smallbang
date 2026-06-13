import type { PianoNote } from "../model/pianoModel";
import { spanToEdit, type TextEdit } from "../edit/edits";
import { midiToName } from "../util/noteName";

export function setPitch(note: PianoNote, newMidi: number): TextEdit | null {
  if (!note.editable || !note.loc) return null;
  return spanToEdit(note.loc, midiToName(newMidi));
}
export function removeNote(note: PianoNote): TextEdit | null {
  if (!note.editable || !note.loc) return null;
  return spanToEdit(note.loc, ".");
}
export function addNote(restLoc: { line: number; startCol: number; endCol: number }, midi: number): TextEdit {
  // The view passes the rest cell's loc (a "." with its own span) to convert it to a note.
  return spanToEdit(restLoc, midiToName(midi));
}

// stretch(note, gateSteps) — tie add/remove — DEFERRED to E2: requires multi-cell loc lookup for the row's `_` tie tokens, which the piano model doesn't yet expose.

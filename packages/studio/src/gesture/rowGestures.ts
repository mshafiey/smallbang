import type { GridRow, GridCell } from "../model/gridModel";
import { serializeRow } from "../edit/rowSerialize";
import type { TextEdit } from "../edit/edits";
import { spanToEdit } from "../edit/edits";
import { midiToName } from "../util/noteName";

function sameLoc(a?: GridCell["loc"], b?: GridCell["loc"]): boolean {
  return !!a && !!b && a.line === b.line && a.startCol === b.startCol && a.endCol === b.endCol;
}

// A cell whose loc is shared with a neighbor (count-shorthand runs like "3_"/"2." collapse several
// steps onto one source token — see gridModel's shared-loc dedupe). Such a cell can't be individually
// overridden: serializeRow rejects any override onto it. Treat it as a hard boundary, same as a note.
function isSharedLoc(cells: GridCell[], i: number): boolean {
  return (i > 0 && sameLoc(cells[i].loc, cells[i - 1].loc)) || (i < cells.length - 1 && sameLoc(cells[i].loc, cells[i + 1].loc));
}

// Paint editable cells in [from,to] on ("x") or off (".").
export function paintRow(row: GridRow, fromStep: number, toStep: number, mode: "on" | "off"): TextEdit | null {
  const lo = Math.min(fromStep, toStep), hi = Math.max(fromStep, toStep);
  const glyph = mode === "on" ? "x" : ".";
  const overrides = new Map<number, string>();
  for (let i = lo; i <= hi; i++) {
    const c = row.cells[i];
    if (c && c.editable) overrides.set(i, glyph);
  }
  if (overrides.size === 0) return null;
  return serializeRow(row, overrides);
}

// Set a note's duration. The note at `step` stays; following steps become "_" up to step+gate-1,
// over editable rest/hold cells only, capped before the next note or non-editable cell. Steps beyond
// the new gate that currently hold a tie ("_") revert to ".".
export function setGate(row: GridRow, step: number, gateSteps: number): TextEdit | null {
  const note = row.cells[step];
  if (!note || note.value !== "note" || !note.editable) return null;
  const gate = Math.max(1, gateSteps);
  const overrides = new Map<number, string>();
  let capped = false;
  for (let i = step + 1; i < row.cells.length; i++) {
    const c = row.cells[i];
    const shared = isSharedLoc(row.cells, i);
    const within = i <= step + gate - 1;
    const isTie = c.display === "_";
    const isRest = c.value === "rest";
    if (within && !capped) {
      if (shared) capped = true; // shared-loc run: hard boundary, don't write into it — like hitting a note
      else if (isRest || isTie) overrides.set(i, "_");
      else capped = true; // hit a note/locked cell: stop extending
    } else if (shared) {
      break; // beyond the gate: a shared-loc tie run can't be individually reverted
    } else if (isTie) {
      overrides.set(i, "."); // beyond the gate: drop a leftover tie
    } else {
      break; // a non-tie cell beyond the gate ends this note's region
    }
  }
  if (overrides.size === 0) return null;
  return serializeRow(row, overrides);
}

export function setCellPitch(cell: GridCell, midi: number): TextEdit | null {
  if (cell.value !== "note" || !cell.editable || !cell.loc) return null;
  return spanToEdit(cell.loc, midiToName(midi));
}

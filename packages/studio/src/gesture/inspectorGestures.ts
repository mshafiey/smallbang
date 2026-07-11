// src/gesture/inspectorGestures.ts
import type { InspectorInstrument } from "../model/inspectorModel";
import { spanToEdit, type Edit } from "../edit/edits";

// Format a number compactly (avoid trailing-zero noise): 800 -> "800", 0.4 -> "0.4".
export function fmt(n: number): string { return Number.isInteger(n) ? String(n) : String(+n.toFixed(4)); }

export function setParam(inst: InspectorInstrument, name: string, value: number): Edit | null {
  if (!inst.instLoc) return null;
  const p = inst.params.find((q) => q.name === name);
  if (p?.present && p.loc) return spanToEdit(p.loc, fmt(value));      // replace existing value
  // append " name value" at the END of the inst line (zero-width same-line edit)
  // NOTE: the gesture caller must supply the inst line's current length via instLoc-derived col;
  // we use a sentinel large endCol — applyEdit slices safely (ln.slice(0, BIG) = whole line).
  const line = inst.instLoc.line;
  return { line, startCol: Number.MAX_SAFE_INTEGER, endCol: Number.MAX_SAFE_INTEGER, text: ` ${name} ${fmt(value)}` };
}

// Swap what the instrument sounds like: replace the whole source expression (`saw`,
// `preset pluck`, `sample x`) with a new one. Params after the expression are untouched by
// construction — an authored `cutoff 800` survives a pluck→supersaw swap.
export function setSound(inst: InspectorInstrument, sourceText: string): Edit | null {
  if (!inst.sourceLoc) return null; // no source provenance -> no surgical edit
  return spanToEdit(inst.sourceLoc, sourceText);
}

// src/gesture/sectionGestures.ts
import type { ArrangementModel } from "../model/arrangementModel";
import { spanToEdit, type Edit } from "../edit/edits";
import { reorder } from "./arrangementGestures";

// Rewrite a section header's repeat count in place: `[name]` for 1, `[name xN]` above, keeping
// any `fade in|out` suffix. Null when the section is implicit (no header loc) or unchanged.
export function setRepeat(model: ArrangementModel, sectionIdx: number, n: number): Edit | null {
  const sec = model.sections[sectionIdx];
  if (!sec?.loc) return null;
  const rep = Math.max(1, Math.min(64, Math.round(n)));
  if (rep === sec.repeat) return null;
  return spanToEdit(sec.loc, `[${sec.name}${rep > 1 ? ` x${rep}` : ""}${sec.fade ? ` fade ${sec.fade}` : ""}]`);
}

// Append one play entry (a section may appear multiple times). Creating the line when absent
// seeds it with the current effective order, so play order is otherwise unchanged.
export function addPlay(model: ArrangementModel, name: string): Edit | null {
  if (!model.sections.some((s) => s.name === name)) return null;
  return reorder(model, [...model.order.map((o) => o.name), name]);
}

// Remove the index-th play entry. Removing the last one deletes the whole arrange line
// (the engine then plays sections in source order).
export function removePlay(model: ArrangementModel, index: number): Edit | null {
  if (index < 0 || index >= model.order.length) return null;
  const names = model.order.map((o) => o.name);
  names.splice(index, 1);
  if (names.length === 0)
    return model.hasArrangeLine && model.arrangeLoc ? { deleteLine: model.arrangeLoc.line } : null;
  return reorder(model, names);
}

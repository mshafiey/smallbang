// src/gesture/arrangementGestures.ts
import type { ArrangementModel } from "../model/arrangementModel";
import { spanToEdit, type Edit } from "../edit/edits";
export function reorder(model: ArrangementModel, newOrder: string[]): Edit | null {
  const known = new Set(model.sections.map((s) => s.name));
  if (!newOrder.every((n) => known.has(n))) return null;
  const line = `arrange ${newOrder.join(" ")}`;
  if (model.hasArrangeLine && model.arrangeLoc) return spanToEdit(model.arrangeLoc, line);
  // No arrange line: append one at the end of the document.
  return { afterLine: Number.MAX_SAFE_INTEGER, text: line };
}

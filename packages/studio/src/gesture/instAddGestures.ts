// packages/studio/src/gesture/instAddGestures.ts
import { applyEdit, type LineInsert, type ReplaceAll } from "../edit/edits";
import type { InspectorModel } from "../model/inspectorModel";
import type { StepGridModel } from "../model/gridModel";

// "preset supersaw" -> "supersaw"; "sine" -> "sine"; deduped case-insensitively vs taken names.
export function autoName(sourceText: string, taken: string[]): string {
  const t = sourceText.trim().split(/\s+/);
  const head = t[0].toLowerCase();
  const base = ((head === "preset" || head === "sample") ? t[1] ?? head : t[0]).toLowerCase().replace(/[^a-z0-9]/g, "");
  const low = new Set(taken.map((n) => n.toLowerCase()));
  if (!low.has(base)) return base;
  for (let n = 2; ; n++) if (!low.has(base + n)) return `${base}${n}`;
}

// Create a new instrument: the `inst` line plus an empty pattern row at the end of every section,
// computed as LineInserts against the CURRENT text and folded bottom-up into ONE ReplaceAll —
// one edit, one undo step, no line-shift ordering hazards.
export function addInstrument(text: string, inspector: InspectorModel, grid: StepGridModel, sourceText: string): { edit: ReplaceAll; name: string } {
  const name = autoName(sourceText, inspector.instruments.map((i) => i.name));
  const inserts: LineInsert[] = [];
  for (const sec of grid.sections) {
    const rowLines = sec.rows.map((r) => r.loc?.line ?? 0).filter((l) => l > 0);
    const after = rowLines.length ? Math.max(...rowLines) : sec.loc?.line;
    if (after) inserts.push({ afterLine: after, text: `${name} ${Array(grid.steps).fill(".").join(" ")}` });
  }
  const instLines = inspector.instruments.map((i) => i.instLoc?.line ?? 0).filter((l) => l > 0);
  const sectionLines = grid.sections.map((s) => s.loc?.line ?? 0).filter((l) => l > 0);
  const after = instLines.length ? Math.max(...instLines)
    : sectionLines.length ? Math.min(...sectionLines) - 1
    : text.split(/\r?\n/).length;
  inserts.push({ afterLine: after, text: `inst ${name} = ${sourceText}` });
  let out = text;
  for (const ins of [...inserts].sort((a, b) => b.afterLine - a.afterLine)) out = applyEdit(out, ins);
  return { edit: { replaceAll: out }, name };
}

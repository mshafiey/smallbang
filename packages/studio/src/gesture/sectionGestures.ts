// src/gesture/sectionGestures.ts
import type { ArrangementModel } from "../model/arrangementModel";
import { spanToEdit, type Edit, applyEdit, type ReplaceAll } from "../edit/edits";
import { reorder } from "./arrangementGestures";
import type { StepGridModel } from "../model/gridModel";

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

// "part", "part2", … (or base, base2, … when duplicating) — the parser rejects duplicate
// section names, so dedupe case-insensitively against every existing name.
export function autoSectionName(taken: string[], base = "part"): string {
  const low = new Set(taken.map((n) => n.toLowerCase()));
  if (!low.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!low.has(`${base.toLowerCase()}${n}`)) return `${base}${n}`;
}

// 1-based inclusive source line range of a section: header line .. last row line. Null when the
// section is implicit (no header loc).
function sectionLineRange(grid: StepGridModel, arrangement: ArrangementModel, i: number): { start: number; end: number } | null {
  const header = arrangement.sections[i]?.loc?.line;
  if (!header) return null;
  const rowLines = grid.sections[i]?.rows.map((r) => r.loc?.line ?? 0).filter((l) => l > 0) ?? [];
  return { start: header, end: Math.max(header, ...rowLines) };
}

// fx lines and lane blocks are position-independent in the grammar — one may legally sit between
// two rows of a section, inside the line range above. Copying or deleting the range would then
// touch unrelated content, so gestures that consume the whole span must refuse unless every line
// after the header is one of the section's own rows, blank, or a comment.
function spanHasOnlySectionContent(text: string, grid: StepGridModel, i: number, range: { start: number; end: number }): boolean {
  const rowLines = new Set(grid.sections[i]?.rows.map((r) => r.loc?.line ?? 0) ?? []);
  const docLines = text.split(/\r?\n/);
  for (let l = range.start + 1; l <= range.end; l++) {
    const t = docLines[l - 1]?.trim() ?? "";
    if (!rowLines.has(l) && t !== "" && !t.startsWith("#")) return false;
  }
  return true;
}

// Shared tail for addSection/duplicateSection: rewrite arrange FIRST (a span edit shifts no
// lines), then insert the new block lines top-down (reverse-order LineInserts at one anchor),
// then create the arrange line at EOF when there was none. One ReplaceAll = one undo.
function insertSectionBlock(text: string, arrangement: ArrangementModel, afterLine: number, block: string[], newName: string): ReplaceAll {
  const names = [...arrangement.order.map((o) => o.name), newName];
  const line = `arrange ${names.join(" ")}`;
  const hasLine = arrangement.hasArrangeLine && !!arrangement.arrangeLoc;
  let out = text;
  if (hasLine) out = applyEdit(out, spanToEdit(arrangement.arrangeLoc!, line));
  for (let k = block.length - 1; k >= 0; k--) out = applyEdit(out, { afterLine, text: block[k] });
  if (!hasLine) out = applyEdit(out, { afterLine: Number.MAX_SAFE_INTEGER, text: line });
  return { replaceAll: out };
}

// New empty section: auto-named header + one all-rests row per instrument (row order of the
// first section), inserted after the last section (before the arrange line / at EOF when none).
export function addSection(text: string, grid: StepGridModel, arrangement: ArrangementModel): { edit: ReplaceAll; name: string } | null {
  const name = autoSectionName(arrangement.sections.map((s) => s.name));
  let after = 0;
  for (let i = 0; i < grid.sections.length; i++) {
    const r = sectionLineRange(grid, arrangement, i);
    if (r) after = Math.max(after, r.end);
  }
  if (after === 0) after = arrangement.arrangeLoc ? arrangement.arrangeLoc.line - 1 : text.split(/\r?\n/).length;
  const rests = Array(grid.steps).fill(".").join(" ");
  const insts = grid.sections[0]?.rows.map((r) => r.name) ?? [];
  const block = ["", `[${name}]`, ...insts.map((n) => `${n} ${rests}`)];
  return { edit: insertSectionBlock(text, arrangement, after, block, name), name };
}

// Verbatim copy of a section under a fresh name (repeat/fade ride along in the copied header).
export function duplicateSection(text: string, grid: StepGridModel, arrangement: ArrangementModel, sectionIdx: number): { edit: ReplaceAll; name: string } | null {
  const range = sectionLineRange(grid, arrangement, sectionIdx);
  const src = arrangement.sections[sectionIdx];
  if (!range || !src || !spanHasOnlySectionContent(text, grid, sectionIdx, range)) return null;
  const name = autoSectionName(arrangement.sections.map((s) => s.name), src.name);
  const docLines = text.split(/\r?\n/);
  const copied = docLines.slice(range.start - 1, range.end);
  copied[0] = copied[0].replace(/\[\w+/, `[${name}`);
  return { edit: insertSectionBlock(text, arrangement, range.end, ["", ...copied], name), name };
}

// Delete a section's lines (plus one adjacent blank) and every arrange occurrence of its name;
// an emptied arrange line is deleted whole. All line math is against the ORIGINAL text (a drop
// set + one in-place span rewrite), so nothing shifts under us. Null on the last section.
export function removeSection(text: string, grid: StepGridModel, arrangement: ArrangementModel, sectionIdx: number): ReplaceAll | null {
  if (arrangement.sections.length <= 1) return null;
  const range = sectionLineRange(grid, arrangement, sectionIdx);
  const name = arrangement.sections[sectionIdx]?.name;
  if (!range || !name || !spanHasOnlySectionContent(text, grid, sectionIdx, range)) return null;
  const sep = text.includes("\r\n") ? "\r\n" : "\n";
  const docLines = text.split(/\r?\n/);
  const drop = new Set<number>(); // 1-based line numbers
  for (let l = range.start; l <= range.end; l++) drop.add(l);
  if (range.start > 1 && docLines[range.start - 2].trim() === "") drop.add(range.start - 1);
  else if (docLines[range.end]?.trim() === "") drop.add(range.end + 1);
  if (arrangement.hasArrangeLine && arrangement.arrangeLoc) {
    const keep = arrangement.order.map((o) => o.name).filter((n) => n !== name);
    const al = arrangement.arrangeLoc;
    if (keep.length === 0) drop.add(al.line);
    else docLines[al.line - 1] = docLines[al.line - 1].slice(0, al.startCol) + `arrange ${keep.join(" ")}` + docLines[al.line - 1].slice(al.endCol);
  }
  return { replaceAll: docLines.filter((_, idx) => !drop.has(idx + 1)).join(sep) };
}

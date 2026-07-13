import type { StepGridModel } from "../model/gridModel";
import type { InspectorModel } from "../model/inspectorModel";
import { applyEdit, type ReplaceAll, type LineInsert } from "../edit/edits";
import { scalePcs, snapToScale, type ScaleInfo } from "../util/harmony";
import { midiToName, noteNameToMidi } from "../util/noteName";

export type Rng = () => number;
export type BeatStyle = "house" | "breaks" | "hiphop";

const FALLBACK: ScaleInfo = { root: "A", flavour: "minor" };
const FALLBACK_PCS = new Set([0, 2, 4, 5, 7, 9, 11]); // C major shape, only when scale is unusable
const mod12 = (n: number): number => ((n % 12) + 12) % 12;

// Move `count` scale degrees from `midi` (negative = down) within the pitch-class set.
function stepDegrees(midi: number, count: number, pcs: Set<number>): number {
  let cur = midi;
  const dir = count < 0 ? -1 : 1;
  for (let k = 0; k < Math.abs(count); k++)
    for (let d = 1; d <= 12; d++) if (pcs.has(mod12(cur + dir * d))) { cur += dir * d; break; }
  return cur;
}

// Stretch/shrink a 16-char pattern string ("x"/".") to `steps` cells.
const scalePattern = (p16: string, steps: number): string[] =>
  Array.from({ length: steps }, (_, i) => (p16[Math.floor((i * 16) / steps)] === "x" ? "x" : "."));

// Write (replace-or-append) whole rows in ONE section, adding missing `inst` lines, folded into
// one ReplaceAll. Row replacements rewrite lines in place (no shift); inserts apply bottom-up.
// Rows are pushed in reverse so same-anchor inserts land top-down in the given order.
export function upsertRows(text: string, grid: StepGridModel, inspector: InspectorModel, sectionIdx: number,
  rows: { name: string; source: string; cells: string[] }[]): ReplaceAll | null {
  const sec = grid.sections[sectionIdx];
  if (!sec) return null;
  const sep = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const rowLines = sec.rows.map((r) => r.loc?.line ?? 0).filter((l) => l > 0);
  const rowAnchor = rowLines.length ? Math.max(...rowLines) : sec.loc?.line;
  if (!rowAnchor) return null; // implicit section with no locatable lines
  const instLines = inspector.instruments.map((i) => i.instLoc?.line ?? 0).filter((l) => l > 0);
  const sectionLines = grid.sections.map((s) => s.loc?.line ?? 0).filter((l) => l > 0);
  const instAnchor = instLines.length ? Math.max(...instLines)
    : sectionLines.length ? Math.min(...sectionLines) - 1 : lines.length;
  const inserts: LineInsert[] = [];
  for (const r of [...rows].reverse()) {
    if (!inspector.instruments.some((i) => i.name === r.name))
      inserts.push({ afterLine: instAnchor, text: `inst ${r.name} = ${r.source}` });
    const existing = sec.rows.find((row) => row.name === r.name);
    const body = `${r.name} ${r.cells.join(" ")}`;
    if (existing?.loc) lines[existing.loc.line - 1] = body;
    else inserts.push({ afterLine: rowAnchor, text: body });
  }
  let out = lines.join(sep);
  for (const ins of inserts.sort((a, b) => b.afterLine - a.afterLine)) out = applyEdit(out, ins);
  return { replaceAll: out };
}

const STYLES: Record<BeatStyle, { kick: string; snare: string; hat: string }> = {
  house:  { kick: "x...x...x...x...", snare: "....x.......x...", hat: ".x.x.x.x.x.x.x.x" },
  breaks: { kick: "x..x......x.x...", snare: "....x......x..x.", hat: "x.x.x.xxx.x.x.xx" },
  hiphop: { kick: "x.....x...x.....", snare: "....x.......x...", hat: "x.x.x.x.x.x.x.x." },
};

export function generateBeat(text: string, grid: StepGridModel, inspector: InspectorModel,
  sectionIdx: number, style: BeatStyle, rng: Rng): ReplaceAll | null {
  const s = STYLES[style];
  if (!s || !grid.sections[sectionIdx]) return null;
  // Small odd-step jitter so repeated clicks differ without wrecking the style's skeleton.
  const jitter = (cells: string[]): string[] =>
    cells.map((c, i) => (c === "." && i % 2 === 1 && rng() < 0.15 ? "x" : c));
  return upsertRows(text, grid, inspector, sectionIdx, [
    { name: "kick", source: "preset kick808", cells: scalePattern(s.kick, grid.steps) },
    { name: "snare", source: "preset snare808", cells: scalePattern(s.snare, grid.steps) },
    { name: "hat", source: "preset hat808", cells: jitter(scalePattern(s.hat, grid.steps)) },
  ]);
}

export function generateBassline(text: string, grid: StepGridModel, inspector: InspectorModel,
  sectionIdx: number, rng: Rng): ReplaceAll | null {
  if (!grid.sections[sectionIdx]) return null;
  const scale = grid.scale ?? FALLBACK;
  const root = noteNameToMidi(scale.root, 2);
  const beat = Math.max(1, Math.round(grid.steps / 4));
  const cells = Array.from({ length: grid.steps }, (_, i) => {
    const on = i % beat === 0 ? rng() < 0.9 : rng() < 0.25;
    if (!on) return ".";
    const r = rng();
    const midi = r < 0.55 ? root : r < 0.8 ? root + 7 : r < 0.9 ? root + 12 : root - 5;
    return midiToName(snapToScale(midi, scale));
  });
  return upsertRows(text, grid, inspector, sectionIdx, [{ name: "bass", source: "preset reese", cells }]);
}

export function generateMelody(text: string, grid: StepGridModel, inspector: InspectorModel,
  sectionIdx: number, rng: Rng): ReplaceAll | null {
  if (!grid.sections[sectionIdx]) return null;
  const scale = grid.scale ?? FALLBACK;
  const pcs = scalePcs(scale) ?? FALLBACK_PCS;
  const home = snapToScale(noteNameToMidi(scale.root, 4), scale);
  let cur = home;
  const cells = Array.from({ length: grid.steps }, () => {
    if (rng() < 0.4) return ".";
    const r = rng();
    const move = r < 0.35 ? 1 : r < 0.7 ? -1 : r < 0.85 ? 3 : -3;
    cur = Math.max(home - 7, Math.min(home + 14, stepDegrees(cur, move, pcs)));
    return midiToName(cur);
  });
  return upsertRows(text, grid, inspector, sectionIdx, [{ name: "lead", source: "preset supersaw", cells }]);
}

// Mutate ~15% of the target section's editable cells IN PLACE via their source spans (span
// rewrites shift no lines, so all mutations fold into one ReplaceAll). Drum cells flip x<->.
// (rest-heavy rows therefore gain off-beat hits); single-note cells move +-1 scale degree or
// (20%) become a rest. Holds/rolls/chords/probability cells are not eligible — never corrupted.
export function generateVariation(text: string, grid: StepGridModel, sectionIdx: number, rng: Rng): ReplaceAll | null {
  const sec = grid.sections[sectionIdx];
  if (!sec) return null;
  const pcs = scalePcs(grid.scale) ?? FALLBACK_PCS;
  const eligible: { line: number; startCol: number; endCol: number; kind: "drum" | "pitched"; value: string; pitch?: number }[] = [];
  for (const row of sec.rows) for (const c of row.cells) {
    if (!c.loc || !c.editable) continue;
    if (row.kind === "drum") eligible.push({ line: c.loc.line, startCol: c.loc.startCol, endCol: c.loc.endCol, kind: "drum", value: c.value });
    else if (c.value === "note" && c.pitch != null) eligible.push({ line: c.loc.line, startCol: c.loc.startCol, endCol: c.loc.endCol, kind: "pitched", value: c.value, pitch: c.pitch });
  }
  if (!eligible.length) return null;
  const want = Math.max(1, Math.round(eligible.length * 0.15));
  const picked = new Set<number>();
  while (picked.size < want) picked.add(Math.floor(rng() * eligible.length));
  const muts = [...picked].map((idx) => {
    const e = eligible[idx];
    const t = e.kind === "drum"
      ? (e.value === "rest" ? "x" : ".")
      : (rng() < 0.2 ? "." : midiToName(stepDegrees(snapToScale(e.pitch!, grid.scale), rng() < 0.5 ? 1 : -1, pcs)));
    return { ...e, text: t };
  });
  const sep = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  // Right-to-left per line so earlier spans on the same line keep their columns.
  for (const m of muts.sort((a, b) => b.line - a.line || b.startCol - a.startCol))
    lines[m.line - 1] = lines[m.line - 1].slice(0, m.startCol) + m.text + lines[m.line - 1].slice(m.endCol);
  return { replaceAll: lines.join(sep) };
}

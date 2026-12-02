import { parseProject, type SourceSpan } from "smallbang-sound-engine";
import { fmt } from "../gesture/inspectorGestures";

export interface ProjectLayerRow {
  name: string; kind: "note" | "clip"; file: string;
  gain: number; pan: number;
  gainLoc?: SourceSpan; panLoc?: SourceSpan;
  // The verbatim `layer ...` source line PLUS its indented `at` placement block, if any
  // (multi-line). Preserved across structural edits so re-serialization never drops placements.
  rawLine: string;
}
export interface ProjectModel {
  layers: ProjectLayerRow[];
  master: number | null; masterLoc?: SourceSpan;
  bpm: number;
  headerLines: string[]; // everything before the first layer line (bpm + comments) — preserved
  valid: boolean;
}

export const dbStr = (n: number): string => `${fmt(n)}dB`;

// Verbatim line for a layer that has no source loc yet (freshly added).
export function serializeLayerLine(row: { kind: "note" | "clip"; name: string; file: string }): string {
  return row.kind === "note" ? `layer ${row.name} = "${row.file}"` : `layer ${row.name} = clip "${row.file}" at 0`;
}

// The layer line at 1-based `line1` plus any indented `at ...` placement-block lines under it.
function layerBlock(lines: string[], line1: number): string {
  const out = [lines[line1 - 1]];
  for (let j = line1; j < lines.length && /^[ \t]+at\b/.test(lines[j]); j++) out.push(lines[j]);
  return out.join("\n");
}

export function deriveProjectModel(text: string): ProjectModel {
  const lines = text.split(/\r?\n/);
  const { spec, errors } = parseProject(text, { source: true });
  if (!spec) return { layers: [], master: null, bpm: 120, headerLines: lines, valid: false };
  const firstLayerLine = spec.layers[0]?.loc?.line ?? lines.length + 1;
  const headerLines = lines.slice(0, firstLayerLine - 1);
  const layers = spec.layers.map((l): ProjectLayerRow => ({
    name: l.name, kind: l.kind, file: l.file, gain: l.gain ?? 0, pan: l.pan ?? 0,
    gainLoc: spec.mixLocs?.[`${l.name}.gain`], panLoc: spec.mixLocs?.[`${l.name}.pan`],
    rawLine: l.loc && lines[l.loc.line - 1] != null ? layerBlock(lines, l.loc.line) : serializeLayerLine(l),
  }));
  return { layers, master: spec.master?.limitDb ?? null, masterLoc: spec.masterLoc, bpm: spec.bpm, headerLines, valid: errors.length === 0 };
}

// Re-serialize the project: preserved header + verbatim layer lines (current order) + a full mix
// block (one entry per layer, so gain/pan always have a token to edit surgically) + master.
export function serializeProject(model: ProjectModel): string {
  const parts: string[] = [];
  const header = model.headerLines.join("\n").replace(/\s+$/, "");
  if (header.trim()) parts.push(header);
  if (model.layers.length) parts.push(model.layers.map((l) => l.rawLine).join("\n"));
  if (model.layers.length) {
    parts.push(["mix", ...model.layers.map((l) => `  ${l.name} gain ${dbStr(l.gain)} pan ${fmt(l.pan)}`)].join("\n"));
  }
  if (model.master != null) parts.push(`master limit ${dbStr(model.master)}`);
  return parts.join("\n\n") + "\n";
}

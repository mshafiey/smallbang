import * as path from "path";
import { applyEdit, type Edit } from "@track/studio";
import { parseProject } from "smallbang";

// Compute the next full document text after applying one studio edit. Pure.
export function applyEditToText(text: string, edit: Edit): string { return applyEdit(text, edit); }

// Normalise + reject any project-relative path that escapes the project folder or is absolute.
export function safeRel(rel: string): string | null {
  if (path.isAbsolute(rel)) return null;
  const norm = rel.split(/[\\/]/).join("/");
  if (norm.split("/").some((seg) => seg === "..")) return null;
  return norm;
}

export interface ProjectLayerInfo {
  index: number;
  name: string;
  file: string;
  gain: number;
  pan: number;
  kind: "note" | "clip";
}

// Parse a .sb into an indexed layer list (gain in dB, pan -1..1). [] if it doesn't parse.
export function projectLayerList(projectText: string): ProjectLayerInfo[] {
  const { spec } = parseProject(projectText);
  if (!spec) return [];
  return spec.layers.map((l, index) => ({
    index,
    name: l.name,
    file: l.file,
    gain: l.gain ?? 0,
    pan: l.pan ?? 0,
    kind: l.kind,
  }));
}

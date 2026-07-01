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

export interface ProjectClipInfo {
  index: number; name: string; file: string;
  atBeat?: number; atSeconds?: number; gain: number; pan: number;
  loop?: boolean; trim?: { startBeat: number; endBeat: number }; fade?: { dir: "in" | "out"; seconds: number };
}

// Parse a .sb into an indexed list of clip layers. [] if it doesn't parse or has no clips.
export function projectClipList(projectText: string): ProjectClipInfo[] {
  const { spec } = parseProject(projectText);
  if (!spec) return [];
  const out: ProjectClipInfo[] = [];
  spec.layers.forEach((l, index) => {
    if (l.kind !== "clip") return;
    const p0 = l.placements[0];  // Task 6 replaces this with full multi-placement plumbing
    out.push({
      index, name: l.name, file: l.file,
      ...(p0.atSeconds != null ? { atSeconds: p0.atSeconds } : { atBeat: p0.atBeat ?? 0 }),
      gain: l.gain ?? 0, pan: l.pan ?? 0,
      ...(p0.loop ? { loop: true } : {}),
      ...(p0.trim ? { trim: p0.trim } : {}),
      ...(p0.fade ? { fade: p0.fade } : {}),
    });
  });
  return out;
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

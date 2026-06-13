import type { ProjectSpec, LayerSpec } from "../ir/types";
import type { ParseError } from "./errors";
import type { SourceSpan } from "./source";
import { leadingWs, tokenColumns } from "./source";

// The project-grammar keywords, in source order. Exported so the catalog derives its
// `projectKeywords` entries from the same list the parser recognises (drift-guarded in
// catalog.test.ts). Covers structural openers plus the clip/mix/master option words.
export const PROJECT_KEYWORDS = ["layer", "clip", "mix", "master", "at", "gain", "pan", "fade", "trim", "loop", "limit"] as const;

export function isProject(text: string): boolean { return /^\s*layer\b/m.test(text); }

// Whole-content span of a raw line (leading whitespace dropped, to end of line).
function lineSpan(raw: string, line: number): SourceSpan {
  return { line, startCol: leadingWs(raw), endCol: raw.length };
}

// "G" or "GdB" → dB number (bare number is dB in project mix context).
function parseGainDb(tok: string): number | null {
  const m = /^(-?\d+(?:\.\d+)?)(dB)?$/i.exec(tok);
  return m ? Number(m[1]) : null;
}
// "N" (beats) or "Ns" (seconds) → { beat?, seconds? }.
function parseAt(tok: string): { beat?: number; seconds?: number } | null {
  const s = /^(-?\d+(?:\.\d+)?)s$/.exec(tok);
  if (s) return { seconds: Number(s[1]) };
  const b = Number(tok);
  return Number.isNaN(b) ? null : { beat: b };
}

const NOTE_LAYER_RE = /^layer\s+(\w+)\s*=\s*"([^"]+)"\s*$/;
const CLIP_LAYER_RE = /^layer\s+(\w+)\s*=\s*clip\s+"([^"]+)"\s+at\s+(\S+)(.*)$/;

export function parseProject(text: string, opts?: { source?: boolean }): { spec?: ProjectSpec; errors: ParseError[] } {
  const lines = text.split(/\r?\n/);
  const errors: ParseError[] = [];
  const source = opts?.source === true;
  let bpm = 120;
  const layers: LayerSpec[] = [];
  let master: ProjectSpec["master"];
  const mixLocs: Record<string, SourceSpan> = {};
  let masterLoc: SourceSpan | undefined;
  let inMix = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const t = raw.trim();
    const line = i + 1;
    if (t === "" || t.startsWith("#")) continue;
    if (/^bpm\s+/.test(t)) { const v = Number(t.split(/\s+/)[1]); if (!Number.isNaN(v)) bpm = v; continue; }
    if (t === "mix") { inMix = true; continue; }
    if (/^[ \t]/.test(raw) && inMix) {
      // mix body: NAME gain G pan P
      const cols = tokenColumns(raw);
      const toks = cols.map((c) => c.token);
      const layer = layers.find((l) => l.name === toks[0]);
      if (!layer) { errors.push({ line, message: `mix references unknown layer "${toks[0]}"` }); continue; }
      const span = (k: number): SourceSpan => ({ line, startCol: cols[k].startCol, endCol: cols[k].endCol });
      for (let k = 1; k + 1 < toks.length; k += 2) {
        if (toks[k] === "gain") { const g = parseGainDb(toks[k + 1]); if (g === null) errors.push({ line, message: `bad gain "${toks[k + 1]}"` }); else { layer.gain = g; if (source) mixLocs[`${layer.name}.gain`] = span(k + 1); } }
        else if (toks[k] === "pan") { const p = Number(toks[k + 1]); if (Number.isNaN(p)) errors.push({ line, message: `bad pan "${toks[k + 1]}"` }); else { layer.pan = p; if (source) mixLocs[`${layer.name}.pan`] = span(k + 1); } }
        else errors.push({ line, message: `unknown mix key "${toks[k]}"` });
      }
      continue;
    }
    inMix = false;
    const ml = /^master\s+limit\s+(\S+)\s*$/.exec(t);
    if (ml) {
      const g = parseGainDb(ml[1]);
      if (g === null) errors.push({ line, message: `bad master limit "${ml[1]}"` });
      else { master = { limitDb: g }; if (source) { const cols = tokenColumns(raw); const last = cols[cols.length - 1]; masterLoc = { line, startCol: last.startCol, endCol: last.endCol }; } }
      continue;
    }
    const nm = NOTE_LAYER_RE.exec(t);
    if (nm) { layers.push({ kind: "note", name: nm[1], file: nm[2], ...(source ? { loc: lineSpan(raw, line) } : {}) }); continue; }
    const cm = CLIP_LAYER_RE.exec(t);
    if (cm) {
      const at = parseAt(cm[3]);
      if (!at) { errors.push({ line, message: `bad clip 'at' time "${cm[3]}"` }); continue; }
      const layer: LayerSpec = { kind: "clip", name: cm[1], file: cm[2], atBeat: at.beat ?? -1, ...(at.seconds != null ? { atSeconds: at.seconds } : {}), ...(source ? { loc: lineSpan(raw, line) } : {}) };
      // optional trailing: gain G | pan P | loop | fade in|out S | trim A B
      const rest = cm[4].trim().split(/\s+/).filter(Boolean);
      for (let k = 0; k < rest.length; ) {
        const key = rest[k];
        if (key === "gain") { const g = parseGainDb(rest[k + 1]); if (g !== null) layer.gain = g; k += 2; }
        else if (key === "pan") { layer.pan = Number(rest[k + 1]); k += 2; }
        else if (key === "loop") { layer.loop = true; k += 1; }
        else if (key === "fade") { layer.fade = { dir: rest[k + 1] as "in" | "out", seconds: Number((parseAt(rest[k + 2]) ?? {}).seconds ?? Number(rest[k + 2])) }; k += 3; }
        else if (key === "trim") { layer.trim = { startBeat: Number(rest[k + 1]), endBeat: Number(rest[k + 2]) }; k += 3; }
        else { errors.push({ line, message: `unknown clip option "${key}"` }); k += 1; }
      }
      layers.push(layer); continue;
    }
    errors.push({ line, message: `Could not understand project line: "${t}"` });
  }
  if (errors.length > 0) return { spec: undefined, errors };
  const spec: ProjectSpec = { bpm, layers, master };
  if (source) {
    if (Object.keys(mixLocs).length > 0) spec.mixLocs = mixLocs;
    if (masterLoc) spec.masterLoc = masterLoc;
  }
  return { spec, errors: [] };
}

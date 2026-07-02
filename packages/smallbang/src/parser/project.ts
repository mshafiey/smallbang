import type { ProjectSpec, LayerSpec, Placement, PlacementLocs } from "../ir/types";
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

const NOTE_LAYER_RE = /^layer\s+(\w+)\s*=\s*"([^"]+)"\s*(.*)$/;
const CLIP_LAYER_RE = /^layer\s+(\w+)\s*=\s*clip\s+"([^"]+)"\s*(.*)$/;

// Shared option-scanner for placement params. `cols` are the tokenColumns of the whole raw line,
// `k0` the index of the first option token (after the at-value). `noteOnly` restricts to gain.
function scanPlacementOpts(
  p: Placement, cols: { token: string; startCol: number; endCol: number }[], k0: number,
  line: number, noteOnly: boolean, source: boolean, errors: ParseError[],
  laneTarget?: LayerSpec,                       // inline form: gain/pan route to the lane
): void {
  // `??=` only evaluates its right side when p.locs is still unset, so a fresh zero-width `at`
  // span is the correct fallback (callers that parsed an at-value set p.locs beforehand).
  const locs: PlacementLocs | undefined = source ? (p.locs ??= { line, at: { line, startCol: 0, endCol: 0 } }) : undefined;
  for (let k = k0; k < cols.length; ) {
    const key = cols[k].token;
    const span = (a: number, b: number): SourceSpan => ({ line, startCol: cols[a].startCol, endCol: cols[b].endCol });
    if (key === "gain" && cols[k + 1]) {
      const g = parseGainDb(cols[k + 1].token);
      if (g === null) { errors.push({ line, message: `bad gain "${cols[k + 1].token}"` }); k += 2; continue; }
      if (laneTarget) laneTarget.gain = g; else { p.gain = g; if (locs) locs.gain = span(k + 1, k + 1); }
      k += 2;
    } else if (key === "pan" && laneTarget && cols[k + 1]) {
      const v = Number(cols[k + 1].token);
      if (Number.isNaN(v)) errors.push({ line, message: `bad pan "${cols[k + 1].token}"` }); else laneTarget.pan = v;
      k += 2;
    } else if (!noteOnly && key === "loop") {
      p.loop = true; if (locs) locs.loop = span(k, k); k += 1;
    } else if (!noteOnly && key === "trim" && cols[k + 2]) {
      p.trim = { startBeat: Number(cols[k + 1].token), endBeat: Number(cols[k + 2].token) };
      if (locs) locs.trim = span(k + 1, k + 2); k += 3;
    } else if (!noteOnly && key === "fade" && cols[k + 2]) {
      const at = parseAt(cols[k + 2].token);
      const seconds = at?.seconds ?? Number(cols[k + 2].token);
      p.fade = { dir: cols[k + 1].token as "in" | "out", seconds };
      if (locs) locs.fade = span(k + 1, k + 2); k += 3;
    } else if (noteOnly && (key === "loop" || key === "trim" || key === "fade" || key === "pan")) {
      errors.push({ line, message: `note-layer placements accept only 'at' and 'gain' (trim/fade/loop are clip-only)` });
      k += 1;
    } else {
      errors.push({ line, message: `unknown placement option "${key}"` }); k += 1;
    }
  }
}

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
  let openLayer: LayerSpec | null = null;
  let openLayerInlinePlacement = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const t = raw.trim();
    const line = i + 1;
    if (t === "" || t.startsWith("#")) continue;

    const isIndented = /^[ \t]/.test(raw);

    if (!isIndented) {
      // Any non-indented line closes the open placement block and resets mix state.
      inMix = false;
      openLayer = null;
      openLayerInlinePlacement = false;
    }

    if (!isIndented && /^bpm\s+/.test(t)) { const v = Number(t.split(/\s+/)[1]); if (!Number.isNaN(v)) bpm = v; continue; }
    if (!isIndented && t === "mix") { inMix = true; continue; }

    if (isIndented && inMix) {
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

    if (isIndented && !inMix) {
      // Indented line outside the mix block: must be a placement `at` line.
      const cols = tokenColumns(raw);
      if (cols.length > 0 && cols[0].token === "at") {
        if (!openLayer) {
          errors.push({ line, message: `placement line outside a layer block` });
          continue;
        }
        if (openLayerInlinePlacement) {
          errors.push({ line, message: `layer "${openLayer.name}" has both inline placement options and an at-block; put all placements in the block` });
          continue;
        }
        const atTok = cols[1]?.token;
        if (!atTok) { errors.push({ line, message: `bad placement 'at' time ""` }); continue; }
        const at = parseAt(atTok);
        if (!at) { errors.push({ line, message: `bad placement 'at' time "${atTok}"` }); continue; }
        const p: Placement = at.seconds != null ? { atSeconds: at.seconds } : { atBeat: at.beat ?? 0 };
        if (source) p.locs = { line, at: { line, startCol: cols[1].startCol, endCol: cols[1].endCol } };
        scanPlacementOpts(p, cols, 2, line, openLayer.kind === "note", source, errors);
        openLayer.placements.push(p);
      } else {
        errors.push({ line, message: `Could not understand project line: "${t}"` });
      }
      continue;
    }

    // Non-indented: master, layer, or error.
    const ml = /^master\s+limit\s+(\S+)\s*$/.exec(t);
    if (ml) {
      const g = parseGainDb(ml[1]);
      if (g === null) errors.push({ line, message: `bad master limit "${ml[1]}"` });
      else { master = { limitDb: g }; if (source) { const cols = tokenColumns(raw); const last = cols[cols.length - 1]; masterLoc = { line, startCol: last.startCol, endCol: last.endCol }; } }
      continue;
    }

    const nm = NOTE_LAYER_RE.exec(t);
    if (nm) {
      const layer: LayerSpec = { kind: "note", name: nm[1], file: nm[2], placements: [], ...(source ? { loc: lineSpan(raw, line) } : {}) };
      // Parse optional inline `at` (note layers: at + gain only; gain routes to the lane).
      const cols = tokenColumns(raw);
      const atIdx = cols.findIndex((c) => c.token === "at");
      if (atIdx >= 0 && cols[atIdx + 1]) {
        const at = parseAt(cols[atIdx + 1].token);
        if (!at) {
          errors.push({ line, message: `bad placement 'at' time "${cols[atIdx + 1].token}"` });
        } else {
          const p: Placement = at.seconds != null ? { atSeconds: at.seconds } : { atBeat: at.beat ?? 0 };
          if (source) p.locs = { line, at: { line, startCol: cols[atIdx + 1].startCol, endCol: cols[atIdx + 1].endCol } };
          scanPlacementOpts(p, cols, atIdx + 2, line, true, source, errors, layer);
          layer.placements.push(p);
          openLayerInlinePlacement = true;
        }
      }
      openLayer = layer;
      layers.push(layer);
      continue;
    }

    const cm = CLIP_LAYER_RE.exec(t);
    if (cm) {
      const layer: LayerSpec = { kind: "clip", name: cm[1], file: cm[2], placements: [], ...(source ? { loc: lineSpan(raw, line) } : {}) };
      // Parse optional inline `at` and per-placement options; gain/pan route to the lane.
      const cols = tokenColumns(raw);
      const atIdx = cols.findIndex((c) => c.token === "at");
      if (atIdx >= 0 && cols[atIdx + 1]) {
        const at = parseAt(cols[atIdx + 1].token);
        if (!at) {
          errors.push({ line, message: `bad clip 'at' time "${cols[atIdx + 1].token}"` });
        } else {
          const p: Placement = at.seconds != null ? { atSeconds: at.seconds } : { atBeat: at.beat ?? 0 };
          if (source) p.locs = { line, at: { line, startCol: cols[atIdx + 1].startCol, endCol: cols[atIdx + 1].endCol } };
          scanPlacementOpts(p, cols, atIdx + 2, line, false, source, errors, layer);
          layer.placements.push(p);
          openLayerInlinePlacement = true;
        }
      } else {
        openLayerInlinePlacement = false;
      }
      openLayer = layer;
      layers.push(layer);
      continue;
    }

    errors.push({ line, message: `Could not understand project line: "${t}"` });
  }

  // Default: layers with no `at` anywhere get a single placement at beat 0.
  for (const l of layers) if (l.placements.length === 0) l.placements.push({ atBeat: 0 });

  if (errors.length > 0) return { spec: undefined, errors };
  const spec: ProjectSpec = { bpm, layers, master };
  if (source) {
    if (Object.keys(mixLocs).length > 0) spec.mixLocs = mixLocs;
    if (masterLoc) spec.masterLoc = masterLoc;
  }
  return { spec, errors: [] };
}

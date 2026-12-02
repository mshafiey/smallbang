import type { ProjectSpec, Placement, PlacementLocs } from "smallbang-sound-engine";
import type { NotePreview } from "./notePreview";

export type AssetEntry =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; detail?: string }
  | { status: "ok"; kind: "clip"; durationSec: number; peaks: Float32Array }
  | { status: "ok"; kind: "note"; lengthBeats: number; preview: NotePreview };

export interface TimelinePlacement {
  atBeat: number;
  atIsSeconds: boolean;
  lengthBeats: number;
  bodyBeats: number;
  gainDb: number | null;
  trim: { startBeat: number; endBeat: number } | null;
  fade: { dir: "in" | "out"; seconds: number } | null;
  loop: boolean;
  locs?: PlacementLocs;
}
export interface TimelineLane {
  name: string; kind: "note" | "clip"; file: string;
  line: number | null;
  gainDb: number; pan: number;
  // True when `gainDb` was written by a `mix` block (not an inline layer-line gain). Inline gain and
  // mix gain share `layer.gain`; only a mix block leaves a `<name>.gain` entry in spec.mixLocs.
  gainFromMix: boolean;
  // Explicit-presence flags: an inline `gain 0` / `pan 0` equals the default numerically but is
  // real text that conversions must preserve — the value alone can't tell written from absent.
  gainExplicit: boolean;
  panFromMix: boolean;
  panExplicit: boolean;
  status: "loading" | "ok" | "missing" | "error";
  placements: TimelinePlacement[];
  peaks: Float32Array | null;
  preview: NotePreview | null;
}
export interface TimelineModel { bpm: number; lanes: TimelineLane[]; masterLimitDb: number | null; endBeat: number }

// Body width drawn while an asset is still resolving — the model never blocks on I/O.
const PROVISIONAL_BEATS = 4;

const atBeatOf = (p: Placement, bpm: number): number =>
  p.atSeconds != null ? p.atSeconds * (bpm / 60) : p.atBeat ?? 0;
const bodyBeatsOf = (p: Placement, laneBody: number): number =>
  p.trim ? Math.max(0, p.trim.endBeat - p.trim.startBeat) : laneBody;

// Beat-domain mirror of the engine planner (dsp/placement.ts): same overlap-cut and
// loop-until-next-or-end rules, so what the timeline draws is what the engine plays.
export function deriveTimelineModel(
  spec: ProjectSpec,
  asset: (rel: string, kind: "note" | "clip") => AssetEntry | undefined,
): TimelineModel {
  const bpm = spec.bpm;
  const entries = spec.layers.map((l) => asset(l.file, l.kind));
  const laneBodies = spec.layers.map((l, i) => {
    const a = entries[i];
    if (a?.status === "ok") return a.kind === "clip" ? a.durationSec * (bpm / 60) : a.lengthBeats;
    return PROVISIONAL_BEATS;
  });
  let endBeat = 1;
  spec.layers.forEach((l, i) => {
    for (const p of l.placements) endBeat = Math.max(endBeat, atBeatOf(p, bpm) + bodyBeatsOf(p, laneBodies[i]));
  });
  const lanes = spec.layers.map((l, i): TimelineLane => {
    const a = entries[i];
    const sorted = l.placements.map((p) => ({ p, at: atBeatOf(p, bpm) })).sort((x, y) => x.at - y.at);
    const placements = sorted.map(({ p, at }, k): TimelinePlacement => {
      const gap = (sorted[k + 1] ? sorted[k + 1].at : Infinity) - at;
      const body = bodyBeatsOf(p, laneBodies[i]);
      const natural = p.loop ? Math.max(0, endBeat - at) : body;
      return {
        atBeat: at,
        atIsSeconds: p.atSeconds !== undefined,
        lengthBeats: Math.max(0, Math.min(natural, gap)),
        bodyBeats: body,
        gainDb: p.gain ?? null,
        trim: p.trim ?? null,
        fade: p.fade ?? null,
        loop: p.loop === true,
        ...(p.locs ? { locs: p.locs } : {}),
      };
    });
    return {
      name: l.name, kind: l.kind, file: l.file,
      line: l.loc?.line ?? null,
      gainDb: l.gain ?? 0, pan: l.pan ?? 0,
      gainFromMix: spec.mixLocs?.[`${l.name}.gain`] !== undefined,
      gainExplicit: l.gain !== undefined,
      panFromMix: spec.mixLocs?.[`${l.name}.pan`] !== undefined,
      panExplicit: l.pan !== undefined,
      status: a == null || a.status === "loading" ? "loading" : a.status === "ok" ? "ok" : a.status,
      placements,
      peaks: a?.status === "ok" && a.kind === "clip" ? a.peaks : null,
      preview: a?.status === "ok" && a.kind === "note" ? a.preview : null,
    };
  });
  return { bpm, lanes, masterLimitDb: spec.master?.limitDb ?? null, endBeat };
}

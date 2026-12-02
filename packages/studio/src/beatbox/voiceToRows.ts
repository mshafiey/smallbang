// packages/studio/src/beatbox/voiceToRows.ts
import { decodeWav } from "smallbang-sound-engine";
import type { StepGridModel } from "../model/gridModel";
import type { InspectorModel } from "../model/inspectorModel";
import type { ReplaceAll } from "../edit/edits";
import { upsertRows } from "../generate/generators";
import { detectOnsets } from "./onsets";
import { classifyHits, type Lane } from "./classify";
import { quantizeToGrid } from "./quantize";

// align: how to cancel the constant latency between the count-in and the user's first hit (reaction
//   time + ffmpeg spawn + message RTT), which otherwise shifts the whole beat off-grid.
//   "downbeat" — the count-in cues the user to start on beat 1, so slide the take so the first hit
//     lands on step 0 (used by the recorder). "nearest" — slide the first hit to the nearest step
//     only, correcting sub-step jitter without assuming beat 1 (used for arbitrary WAV files).
//     undefined — no shift.
// sensitivity: onset-detection threshold (0..1, higher = more hits); passed to detectOnsets.
export interface BeatboxCtx {
  bpm: number; beats: number; steps: number; bars: number; sectionIdx: number; startSec: number;
  sensitivity?: number; align?: "downbeat" | "nearest";
}

// Why a voice→beat attempt produced no edit — each maps to a distinct, actionable message.
// "no-section": the song has no section at all to write into.
// "no-hits":    the recording had no detectable onsets (silence / too quiet).
// "no-anchor":  the target section exists but has no locatable line to append rows after
//               (an implicit/synthesised section) — upsertRows couldn't place the edit.
export type BeatboxFail = "no-section" | "no-hits" | "no-anchor";
export type BeatboxResult = { ok: true; edit: ReplaceAll } | { ok: false; reason: BeatboxFail };

const PRESET: Record<Lane, string> = { kick: "preset kick808", snare: "preset snare808", hat: "preset hat808" };
const LANES: Lane[] = ["kick", "snare", "hat"];

// Decode a voice/beatbox WAV and write kick/snare/hat rows into one section as a single
// ReplaceAll. bars <= 0 auto-derives the bar count from the WAV length. A sectionIdx outside
// the song's sections is clamped to the first section (writing to "main" is a sane default)
// rather than failing — only a song with ZERO sections yields "no-section".
export function voiceToRows(text: string, wav: Uint8Array, grid: StepGridModel, inspector: InspectorModel, ctx: BeatboxCtx): BeatboxResult {
  if (!grid.sections.length) return { ok: false, reason: "no-section" };
  const sectionIdx = ctx.sectionIdx >= 0 && ctx.sectionIdx < grid.sections.length ? ctx.sectionIdx : 0;
  const { samples, sampleRate } = decodeWav(wav);
  const barSec = (ctx.beats * 60) / ctx.bpm;
  const durSec = samples.length / sampleRate;
  const bars = ctx.bars > 0 ? ctx.bars : Math.max(1, Math.round((durSec - ctx.startSec) / barSec));
  const times = detectOnsets(samples, sampleRate, { sensitivity: ctx.sensitivity }).filter((t) => t >= ctx.startSec);
  if (!times.length) return { ok: false, reason: "no-hits" };
  // Classify the whole set together on the ORIGINAL onset offsets: kick/snare/hat are separated by
  // RELATIVE brightness within this take, so real recordings (whose absolute spectral balance
  // varies) still split sensibly.
  const lanes0 = classifyHits(samples, sampleRate, times);
  // Cancel the constant count-in→first-hit latency by sliding the QUANTIZATION timeline so the first
  // onset aligns to the grid (see BeatboxCtx.align). Only the snap times move, not the audio windows.
  let shift = 0;
  if (ctx.align) {
    const stepSec = barSec / ctx.steps;
    const firstLocal = times[0] - ctx.startSec;
    shift = ctx.align === "downbeat" ? firstLocal : firstLocal - Math.round(firstLocal / stepSec) * stepSec;
  }
  const hits = times.map((t, i) => ({ timeSec: t - shift, lane: lanes0[i] }));
  const lanes = quantizeToGrid(hits, { bpm: ctx.bpm, beats: ctx.beats, steps: ctx.steps, bars, startSec: ctx.startSec });
  const rows = LANES
    .filter((l) => lanes[l].some(Boolean))
    .map((l) => ({ name: l, source: PRESET[l], cells: lanes[l].map((on) => (on ? "x" : ".")) }));
  if (!rows.length) return { ok: false, reason: "no-hits" };
  const edit = upsertRows(text, grid, inspector, sectionIdx, rows);
  if (!edit) return { ok: false, reason: "no-anchor" };
  return { ok: true, edit };
}

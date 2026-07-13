// packages/studio/src/beatbox/voiceToRows.ts
import { decodeWav } from "smallbang";
import type { StepGridModel } from "../model/gridModel";
import type { InspectorModel } from "../model/inspectorModel";
import type { ReplaceAll } from "../edit/edits";
import { upsertRows } from "../generate/generators";
import { detectOnsets } from "./onsets";
import { classifyHits, type Lane } from "./classify";
import { quantizeToGrid } from "./quantize";

export interface BeatboxCtx { bpm: number; beats: number; steps: number; bars: number; sectionIdx: number; startSec: number }

const PRESET: Record<Lane, string> = { kick: "preset kick808", snare: "preset snare808", hat: "preset hat808" };
const LANES: Lane[] = ["kick", "snare", "hat"];

// Decode a voice/beatbox WAV and write kick/snare/hat rows into one section as a
// single ReplaceAll. bars <= 0 auto-derives the bar count from the WAV length.
// Returns null when the section is bad or no lane has any hits.
export function voiceToRows(text: string, wav: Uint8Array, grid: StepGridModel, inspector: InspectorModel, ctx: BeatboxCtx): ReplaceAll | null {
  if (!grid.sections[ctx.sectionIdx]) return null;
  const { samples, sampleRate } = decodeWav(wav);
  const barSec = (ctx.beats * 60) / ctx.bpm;
  const durSec = samples.length / sampleRate;
  const bars = ctx.bars > 0 ? ctx.bars : Math.max(1, Math.round((durSec - ctx.startSec) / barSec));
  const times = detectOnsets(samples, sampleRate).filter((t) => t >= ctx.startSec);
  if (!times.length) return null;
  // Classify the whole set together: kick/snare/hat are separated by RELATIVE brightness within
  // this take, so real recordings (whose absolute spectral balance varies) still split sensibly.
  const lanes0 = classifyHits(samples, sampleRate, times);
  const hits = times.map((t, i) => ({ timeSec: t, lane: lanes0[i] }));
  const lanes = quantizeToGrid(hits, { bpm: ctx.bpm, beats: ctx.beats, steps: ctx.steps, bars, startSec: ctx.startSec });
  const rows = LANES
    .filter((l) => lanes[l].some(Boolean))
    .map((l) => ({ name: l, source: PRESET[l], cells: lanes[l].map((on) => (on ? "x" : ".")) }));
  if (!rows.length) return null;
  return upsertRows(text, grid, inspector, ctx.sectionIdx, rows);
}

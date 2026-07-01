import type { SongIR } from "../ir/types";
import { buildTimeline } from "./timeline";
import { stepDuration } from "./timing";
import { TempoMap } from "./tempoMap";

// The loopable (musical) length of a song in samples: frames × per-step duration, honoring a
// tempo lane when present. This is render.ts's `gridSec` WITHOUT the release tail — the length
// a placement schedule uses for a note layer's body.
export function songLengthSamples(ir: SongIR, sampleRate: number): number {
  const frames = buildTimeline(ir);
  const stepDur = stepDuration(ir.bpm, ir.steps, ir.beats);
  const beatsPerStep = ir.beats / ir.steps;
  const tempoMap = ir.lanes?.tempo ? new TempoMap(ir.bpm, ir.lanes.tempo.points) : null;
  const gridSec = tempoMap ? tempoMap.beatToSeconds(frames.length * beatsPerStep) : frames.length * stepDur;
  return Math.max(1, Math.round(gridSec * sampleRate));
}

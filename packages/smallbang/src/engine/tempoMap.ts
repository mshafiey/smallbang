// src/engine/tempoMap.ts
import type { Interp } from "../ir/types";
export interface TempoPoint { beat: number; bpm: number; interp: Interp }

// Seconds spanned by the segment that STARTS at `a` and ends at `b`.
// a.interp governs the segment: "step" => constant a.bpm; "ramp" => linear a.bpm -> b.bpm.
function segSeconds(a: TempoPoint, b: TempoPoint): number {
  const dBeat = b.beat - a.beat;
  if (a.interp !== "ramp" || Math.abs(b.bpm - a.bpm) < 1e-9) {
    return (dBeat * 60) / a.bpm;
  }
  return (60 * dBeat * Math.log(b.bpm / a.bpm)) / (b.bpm - a.bpm);
}

// Seconds from a.beat to an interior beat x in [a.beat, b.beat].
function partialSeconds(a: TempoPoint, b: TempoPoint, x: number): number {
  const u = x - a.beat;
  if (a.interp !== "ramp" || Math.abs(b.bpm - a.bpm) < 1e-9) {
    return (u * 60) / a.bpm;
  }
  const dBeat = b.beat - a.beat;
  const bpmAtX = a.bpm + ((b.bpm - a.bpm) * u) / dBeat;
  return (60 * dBeat * Math.log(bpmAtX / a.bpm)) / (b.bpm - a.bpm);
}

// Returns the index of the last entry in `keys` whose value is <= `target`.
// Assumes keys is sorted ascending and has at least one element.
function lastIndexLE(keys: number[], target: number): number {
  let i = 0;
  for (let k = 0; k < keys.length; k++) {
    if (keys[k] <= target) i = k;
    else break;
  }
  return i;
}

export class TempoMap {
  private points: TempoPoint[];
  private secAt: number[]; // cumulative seconds at each point's beat
  private beatKeys: number[]; // each point's beat (cached for segmentFor's hot-path lookup)

  constructor(baseBpm: number, points: TempoPoint[] = []) {
    const pts = [...points].sort((p, q) => p.beat - q.beat);
    // Seed beat-0 with the first user-supplied point's BPM (or baseBpm if none)
    // so that any pre-downbeat time is consistent with the opening tempo.
    if (pts.length === 0 || pts[0].beat > 0) {
      pts.unshift({ beat: 0, bpm: pts[0]?.bpm ?? baseBpm, interp: "step" });
    }
    this.points = pts;
    this.beatKeys = pts.map(p => p.beat);
    this.secAt = [0];
    for (let i = 1; i < pts.length; i++) {
      this.secAt[i] = this.secAt[i - 1] + segSeconds(pts[i - 1], pts[i]);
    }
  }

  private segmentFor(beat: number): number {
    return lastIndexLE(this.beatKeys, beat);
  }

  beatToSeconds(beat: number): number {
    const i = this.segmentFor(beat);
    const from = this.points[i];
    const next = this.points[i + 1];
    // The last (open-ended) segment is always treated as constant BPM; a ramp requires a following point.
    if (!next) return this.secAt[i] + ((beat - from.beat) * 60) / from.bpm;
    return this.secAt[i] + partialSeconds(from, next, beat);
  }

  beatToSample(beat: number, sampleRate: number): number {
    return Math.round(this.beatToSeconds(beat) * sampleRate);
  }

  secondsToBeat(sec: number): number {
    const i = lastIndexLE(this.secAt, sec);
    const from = this.points[i];
    const next = this.points[i + 1];
    const into = sec - this.secAt[i];
    // The last (open-ended) segment is always treated as constant BPM; a ramp requires a following point.
    if (!next || from.interp !== "ramp" || Math.abs(next.bpm - from.bpm) < 1e-9) {
      return from.beat + (into * from.bpm) / 60;
    }
    // Invert the ramp integral for beat offset u: into = 60*dBeat/da * ln(bpmU/a)
    const dBeat = next.beat - from.beat;
    const da = next.bpm - from.bpm;
    const bpmU = from.bpm * Math.exp((into * da) / (60 * dBeat));
    const u = ((bpmU - from.bpm) * dBeat) / da;
    return from.beat + u;
  }
}

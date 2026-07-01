import type { Placement } from "../ir/types";
import { TempoMap } from "../engine/tempoMap";

export interface PlannedPlacement { offset: number; window: number; placement: Placement }
export interface LaneBody { placements: Placement[]; bodyLen: number }

export function placementOffset(p: Placement, bpm: number, sampleRate: number): number {
  if (p.atSeconds != null) return Math.round(p.atSeconds * sampleRate);
  return new TempoMap(bpm, []).beatToSample(p.atBeat ?? 0, sampleRate);
}

export function effectiveBodyLen(p: Placement, bodyLen: number, bpm: number, sampleRate: number): number {
  if (!p.trim) return bodyLen;
  const map = new TempoMap(bpm, []);
  return Math.max(0, map.beatToSample(p.trim.endBeat, sampleRate) - map.beatToSample(p.trim.startBeat, sampleRate));
}

export function projectEndSamples(lanes: LaneBody[], bpm: number, sampleRate: number): number {
  let end = 1;
  for (const lane of lanes)
    for (const p of lane.placements)
      end = Math.max(end, placementOffset(p, bpm, sampleRate) + effectiveBodyLen(p, lane.bodyLen, bpm, sampleRate));
  return end;
}

export function planLane(lane: LaneBody, bpm: number, sampleRate: number, projectEnd: number): PlannedPlacement[] {
  const sorted = lane.placements
    .map((placement) => ({ placement, offset: placementOffset(placement, bpm, sampleRate) }))
    .sort((a, b) => a.offset - b.offset);
  return sorted.map((cur, i) => {
    const next = sorted[i + 1];
    const gap = (next ? next.offset : Infinity) - cur.offset;
    const natural = cur.placement.loop
      ? Math.max(0, projectEnd - cur.offset)
      : effectiveBodyLen(cur.placement, lane.bodyLen, bpm, sampleRate);
    return { offset: cur.offset, window: Math.max(0, Math.min(natural, gap)), placement: cur.placement };
  });
}

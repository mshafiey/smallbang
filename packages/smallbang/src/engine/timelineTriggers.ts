import type { Timeline } from "../ir/types";
import type { TempoMap } from "./tempoMap";
import { midiToFreq } from "./notes";

export interface TimelineTrigger {
  name: string; startSample: number; gateSeconds: number; freq: number; velocity: number;
}

export function buildTimelineTriggers(
  timelines: Timeline[], map: TempoMap, sampleRate: number,
): TimelineTrigger[] {
  const out: TimelineTrigger[] = [];
  for (const tl of timelines) {
    for (const e of tl.events) {
      const startBeat = e.timeSeconds != null ? map.secondsToBeat(e.timeSeconds) : e.beat;
      const startSample = map.beatToSample(startBeat, sampleRate);
      // End time in seconds = absolute start time + durSeconds. When timeSeconds is absent
      // (a beat-positioned start carrying a seconds duration), back-convert startBeat to seconds
      // first so both terms live in one time domain before adding the duration.
      const endBeat = e.durSeconds != null
        ? map.secondsToBeat((e.timeSeconds ?? map.beatToSeconds(startBeat)) + e.durSeconds)
        : startBeat + e.durBeats;
      const gateSeconds = map.beatToSeconds(endBeat) - map.beatToSeconds(startBeat);
      out.push({ name: tl.name, startSample, gateSeconds, freq: midiToFreq(e.pitch), velocity: e.velocity });
    }
  }
  return out;
}

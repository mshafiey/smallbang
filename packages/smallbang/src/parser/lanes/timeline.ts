import type { Timeline, TimelineEvent } from "../../ir/types";
import type { ParseError } from "../errors";
import { type Scale } from "../../engine/notes";
import { parseRowToken } from "../steps";

// Parse "TIME NOTE[@VEL] DURATION". TIME/DURATION are beats, or seconds with an `s` suffix.
function parseTimeOrSeconds(tok: string): { beats: number; seconds?: number } | null {
  const s = /^(\d+(?:\.\d+)?)s$/.exec(tok);
  if (s) return { beats: -1, seconds: Number(s[1]) };
  const b = Number(tok);
  return Number.isNaN(b) ? null : { beats: b };
}

export function parseTimelineLane(
  name: string, body: string[], startLine: number, scale: Scale,
): { timeline?: Timeline; error?: ParseError } {
  const events: TimelineEvent[] = [];
  for (let k = 0; k < body.length; k++) {
    const line = startLine + 1 + k;
    const toks = body[k].trim().split(/\s+/);
    if (toks.length !== 3) {
      return { error: { line, message: `timeline line needs "TIME NOTE DURATION", got "${body[k]}"` } };
    }
    const time = parseTimeOrSeconds(toks[0]);
    const dur = parseTimeOrSeconds(toks[2]);
    if (!time || !dur) return { error: { line, message: `bad time/duration in "${body[k]}"` } };
    const note = parseRowToken(toks[1], scale);
    if (note === null || "error" in note || note.steps[0].type !== "note") {
      return { error: { line, message: `bad note "${toks[1]}" in timeline "${name}"` } };
    }
    const step = note.steps[0];
    events.push({
      beat: time.beats, durBeats: dur.beats,
      timeSeconds: time.seconds, durSeconds: dur.seconds,
      pitch: step.pitches[0], velocity: step.velocity,
    });
  }
  return { timeline: { name, events } };
}

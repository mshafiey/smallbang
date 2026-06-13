import type { Timeline, TimelineEvent } from "../../ir/types";
import type { ParseError } from "../errors";
import { type Scale } from "../../engine/notes";
import { parseRowToken } from "../steps";
import { tokenColumns } from "../source";
import type { LaneSrc } from "./tempo";
import { openerSpan } from "./tempo";
import { targetSpan } from "./bend";

// Parse "TIME NOTE[@VEL] DURATION". TIME/DURATION are beats, or seconds with an `s` suffix.
function parseTimeOrSeconds(tok: string): { beats: number; seconds?: number } | null {
  const s = /^(\d+(?:\.\d+)?)s$/.exec(tok);
  if (s) return { beats: -1, seconds: Number(s[1]) };
  const b = Number(tok);
  return Number.isNaN(b) ? null : { beats: b };
}

export function parseTimelineLane(
  name: string, body: string[], bodyLines: number[], openerLine: number, scale: Scale, src?: LaneSrc,
): { timeline?: Timeline; error?: ParseError } {
  const events: TimelineEvent[] = [];
  for (let k = 0; k < body.length; k++) {
    const line = bodyLines[k];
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
    const event: TimelineEvent = {
      beat: time.beats, durBeats: dur.beats,
      timeSeconds: time.seconds, durSeconds: dur.seconds,
      pitch: step.pitches[0], velocity: step.velocity,
    };
    if (src) {
      const raw = src.lines[line - 1];
      event.loc = { line, startCol: raw.length - raw.trimStart().length, endCol: raw.length };
      const cols = tokenColumns(raw);
      if (cols[0]) event.timeLoc = { line, startCol: cols[0].startCol, endCol: cols[0].endCol };
      if (cols[1]) event.noteLoc = { line, startCol: cols[1].startCol, endCol: cols[1].endCol };
      if (cols[2]) event.durLoc = { line, startCol: cols[2].startCol, endCol: cols[2].endCol };
    }
    events.push(event);
  }
  const timeline: Timeline = { name, events };
  if (src) {
    timeline.loc = openerSpan(src, openerLine);
    timeline.targetLoc = targetSpan(src, openerLine, name);
  }
  return { timeline };
}

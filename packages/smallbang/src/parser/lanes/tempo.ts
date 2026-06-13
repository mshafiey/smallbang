// src/parser/lanes/tempo.ts
import type { TempoLane, Interp } from "../../ir/types";
import type { ParseError } from "../errors";
import type { SourceCtx } from "../source";
import { openerSpan, laneLineSpan } from "./spans";

// Each body line: `BEAT  BPM [: ramp]`. interp belongs to the segment STARTING at this point.
// `bodyLines` carries the real 1-based raw line of each body entry (used for error lines + spans);
// `openerLine` is the 1-based raw line of the lane keyword.
export function parseTempoLane(
  body: string[], bodyLines: number[], openerLine: number, src?: SourceCtx,
): { lane?: TempoLane; error?: ParseError } {
  const points: TempoLane["points"] = [];
  for (let k = 0; k < body.length; k++) {
    const line = bodyLines[k];
    const [main, ramp] = body[k].split(":").map((s) => s.trim());
    const toks = main.split(/\s+/);
    const beat = Number(toks[0]);
    const bpm = Number(toks[1]);
    if (toks.length !== 2 || Number.isNaN(beat) || Number.isNaN(bpm)) {
      return { error: { line, message: `tempo line needs "BEAT BPM", got "${body[k]}"` } };
    }
    let interp: Interp = "step";
    if (ramp !== undefined) {
      if (ramp !== "ramp") return { error: { line, message: `tempo modifier must be ": ramp", got ":${ramp}"` } };
      interp = "ramp";
    }
    const point: TempoLane["points"][number] = { beat, bpm, interp };
    if (src) {
      const { span, cols } = laneLineSpan(src.lines, line);
      point.loc = span;
      const valTok = cols[1];
      if (valTok) point.valueLoc = { line, startCol: valTok.startCol, endCol: valTok.endCol };
    }
    points.push(point);
  }
  const lane: TempoLane = { points };
  if (src) lane.loc = openerSpan(src.lines, openerLine);
  return { lane };
}

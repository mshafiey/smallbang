import type { BendLane, Interp } from "../../ir/types";
import type { ParseError } from "../errors";
import type { SourceCtx } from "../source";
import { openerSpan, targetSpan, laneLineSpan } from "./spans";

// Each body line: `BEAT  SEMITONES [: step]`. SEMITONES is signed (e.g. `+2`, `-1.5`); interp
// belongs to the segment STARTING at this point. Default is a linear ramp; `: step` jumps.
export function parseBendLane(
  target: string, body: string[], bodyLines: number[], openerLine: number, src?: SourceCtx,
): { lane?: BendLane; error?: ParseError } {
  const points: BendLane["points"] = [];
  for (let k = 0; k < body.length; k++) {
    const line = bodyLines[k];
    const [main, mod] = body[k].split(":").map((s) => s.trim());
    const toks = main.split(/\s+/);
    const beat = Number(toks[0]); const value = Number(toks[1]);
    if (toks.length !== 2 || Number.isNaN(beat) || Number.isNaN(value)) {
      return { error: { line, message: `bend line needs "BEAT SEMITONES", got "${body[k]}"` } };
    }
    let interp: Interp = "ramp";
    if (mod !== undefined) {
      if (mod !== "step") return { error: { line, message: `bend modifier must be ": step", got ":${mod}"` } };
      interp = "step";
    }
    const point: BendLane["points"][number] = { beat, value, interp };
    if (src) {
      const { span, cols } = laneLineSpan(src.lines, line);
      point.loc = span;
      const valTok = cols[1];
      if (valTok) point.valueLoc = { line, startCol: valTok.startCol, endCol: valTok.endCol };
    }
    points.push(point);
  }
  const lane: BendLane = { target, points };
  if (src) {
    lane.loc = openerSpan(src.lines, openerLine);
    lane.targetLoc = targetSpan(src.lines, openerLine, target);
  }
  return { lane };
}

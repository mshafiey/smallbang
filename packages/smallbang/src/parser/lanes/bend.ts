import type { BendLane, Interp } from "../../ir/types";
import type { ParseError } from "../errors";
import { tokenColumns } from "../source";
import type { LaneSrc } from "./tempo";
import { openerSpan } from "./tempo";

// Each body line: `BEAT  SEMITONES [: step]`. SEMITONES is signed (e.g. `+2`, `-1.5`); interp
// belongs to the segment STARTING at this point. Default is a linear ramp; `: step` jumps.
export function parseBendLane(
  target: string, body: string[], bodyLines: number[], openerLine: number, src?: LaneSrc,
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
      const raw = src.lines[line - 1];
      point.loc = { line, startCol: raw.length - raw.trimStart().length, endCol: raw.length };
      const cols = tokenColumns(raw);
      const valTok = cols[1];
      if (valTok) point.valueLoc = { line, startCol: valTok.startCol, endCol: valTok.endCol };
    }
    points.push(point);
  }
  const lane: BendLane = { target, points };
  if (src) {
    lane.loc = openerSpan(src, openerLine);
    lane.targetLoc = targetSpan(src, openerLine, target);
  }
  return { lane };
}

// Find the span of `target` (first token after the lane keyword) on the opener line.
export function targetSpan(
  src: LaneSrc, openerLine: number, target: string,
): { line: number; startCol: number; endCol: number } | undefined {
  const raw = src.lines[openerLine - 1];
  const cols = tokenColumns(raw); // [keyword, target, ...]
  const tok = cols.find((c) => c.token === target);
  return tok ? { line: openerLine, startCol: tok.startCol, endCol: tok.endCol } : undefined;
}

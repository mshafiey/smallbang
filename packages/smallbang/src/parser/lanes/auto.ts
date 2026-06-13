import type { AutoLane, Interp } from "../../ir/types";
import type { ParseError } from "../errors";
import { resolveCcTarget } from "../../engine/ccMap";
import { tokenColumns } from "../source";
import type { LaneSrc } from "./tempo";
import { openerSpan } from "./tempo";
import { targetSpan } from "./bend";

// args = "NAME TARGET" e.g. "lead cc74" or "lead pan". Body lines: `BEAT VALUE [: step]`
// (ramp is the default interpolation between points).
export function parseAutoLane(
  args: string, body: string[], bodyLines: number[], openerLine: number, src?: LaneSrc,
): { lane?: AutoLane; error?: ParseError } {
  const parts = args.split(/\s+/);
  if (parts.length !== 2) {
    return { error: { line: openerLine, message: `auto needs "NAME TARGET", got "${args}"` } };
  }
  const [name, ccTarget] = parts;
  const cc = resolveCcTarget(ccTarget);
  if (!cc) return { error: { line: openerLine, message: `unknown auto target "${ccTarget}"` } };
  const points: AutoLane["points"] = [];
  for (let k = 0; k < body.length; k++) {
    const line = bodyLines[k];
    const [main, mod] = body[k].split(":").map((s) => s.trim());
    const toks = main.split(/\s+/);
    const beat = Number(toks[0]);
    const value = Number(toks[1]);
    if (toks.length !== 2 || Number.isNaN(beat) || Number.isNaN(value)) {
      return { error: { line, message: `auto line needs "BEAT VALUE", got "${body[k]}"` } };
    }
    let interp: Interp = "ramp";
    if (mod !== undefined) {
      if (mod !== "step") return { error: { line, message: `auto modifier must be ": step", got ":${mod}"` } };
      interp = "step";
    }
    const point: AutoLane["points"][number] = { beat, value, interp };
    if (src) {
      const raw = src.lines[line - 1];
      point.loc = { line, startCol: raw.length - raw.trimStart().length, endCol: raw.length };
      const cols = tokenColumns(raw);
      const valTok = cols[1];
      if (valTok) point.valueLoc = { line, startCol: valTok.startCol, endCol: valTok.endCol };
    }
    points.push(point);
  }
  const lane: AutoLane = { target: name, cc: cc.cc, param: cc.param, points };
  if (src) {
    lane.loc = openerSpan(src, openerLine);
    lane.targetLoc = targetSpan(src, openerLine, name);
  }
  return { lane };
}

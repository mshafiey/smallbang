import type { AutoLane, Interp } from "../../ir/types";
import type { ParseError } from "../errors";
import { resolveCcTarget } from "../../engine/ccMap";

// args = "NAME TARGET" e.g. "lead cc74" or "lead pan". Body lines: `BEAT VALUE [: step]`
// (ramp is the default interpolation between points).
export function parseAutoLane(args: string, body: string[], startLine: number): { lane?: AutoLane; error?: ParseError } {
  const parts = args.split(/\s+/);
  if (parts.length !== 2) {
    return { error: { line: startLine, message: `auto needs "NAME TARGET", got "${args}"` } };
  }
  const [name, ccTarget] = parts;
  const cc = resolveCcTarget(ccTarget);
  if (!cc) return { error: { line: startLine, message: `unknown auto target "${ccTarget}"` } };
  const points: AutoLane["points"] = [];
  for (let k = 0; k < body.length; k++) {
    const line = startLine + 1 + k;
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
    points.push({ beat, value, interp });
  }
  return { lane: { target: name, cc: cc.cc, param: cc.param, points } };
}

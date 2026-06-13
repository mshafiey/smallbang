import type { BendLane, Interp } from "../../ir/types";
import type { ParseError } from "../errors";

// Each body line: `BEAT  SEMITONES [: step]`. SEMITONES is signed (e.g. `+2`, `-1.5`); interp
// belongs to the segment STARTING at this point. Default is a linear ramp; `: step` jumps.
export function parseBendLane(target: string, body: string[], startLine: number): { lane?: BendLane; error?: ParseError } {
  const points: BendLane["points"] = [];
  for (let k = 0; k < body.length; k++) {
    const line = startLine + 1 + k;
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
    points.push({ beat, value, interp });
  }
  return { lane: { target, points } };
}

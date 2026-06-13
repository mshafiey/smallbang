// src/parser/lanes/tempo.ts
import type { TempoLane, Interp } from "../../ir/types";
import type { ParseError } from "../errors";

// Each body line: `BEAT  BPM [: ramp]`. interp belongs to the segment STARTING at this point.
export function parseTempoLane(body: string[], startLine: number): { lane?: TempoLane; error?: ParseError } {
  const points: TempoLane["points"] = [];
  for (let k = 0; k < body.length; k++) {
    const line = startLine + 1 + k;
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
    points.push({ beat, bpm, interp });
  }
  return { lane: { points } };
}

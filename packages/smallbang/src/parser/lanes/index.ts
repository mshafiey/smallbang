import type { Lanes } from "../../ir/types";
import type { RawBlock } from "../blocks";
import type { ParseError } from "../errors";
import type { Scale } from "../../engine/notes";
import { parseTempoLane } from "./tempo";

export interface LanesResult { lanes?: Lanes; errors: ParseError[] }

// Per-lane parsers are filled in by later tasks; for now blocks parse to empty lanes.
export function parseLanes(blocks: RawBlock[], _scale: Scale): LanesResult {
  const errors: ParseError[] = [];
  const lanes: Lanes = { bends: [], autos: [], timelines: [] };
  for (const b of blocks) {
    if (b.keyword === "tempo") {
      const r = parseTempoLane(b.body, b.startLine);
      if (r.error) errors.push(r.error);
      else lanes.tempo = r.lane;
    }
  }
  return { lanes: blocks.length > 0 ? lanes : undefined, errors };
}

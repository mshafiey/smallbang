import type { Lanes } from "../../ir/types";
import type { RawBlock } from "../blocks";
import type { ParseError } from "../errors";
import type { Scale } from "../../engine/notes";
import { parseTempoLane } from "./tempo";
import { parseTimelineLane } from "./timeline";
import { parseBendLane } from "./bend";
import { parseAutoLane } from "./auto";

export interface LanesResult { lanes?: Lanes; errors: ParseError[] }

// Per-lane parsers are filled in by later tasks; for now blocks parse to empty lanes.
export function parseLanes(blocks: RawBlock[], scale: Scale): LanesResult {
  const errors: ParseError[] = [];
  const lanes: Lanes = { bends: [], autos: [], timelines: [] };
  for (const b of blocks) {
    if (b.keyword === "tempo") {
      const r = parseTempoLane(b.body, b.startLine);
      if (r.error) errors.push(r.error);
      else lanes.tempo = r.lane;
    }
    if (b.keyword === "timeline") {
      const r = parseTimelineLane(b.args.trim(), b.body, b.startLine, scale);
      if (r.error) errors.push(r.error);
      else if (r.timeline) lanes.timelines.push(r.timeline);
    }
    if (b.keyword === "bend") {
      const r = parseBendLane(b.args.trim(), b.body, b.startLine);
      if (r.error) errors.push(r.error);
      else if (r.lane) lanes.bends.push(r.lane);
    }
    if (b.keyword === "auto") {
      const r = parseAutoLane(b.args.trim(), b.body, b.startLine);
      if (r.error) errors.push(r.error);
      else if (r.lane) lanes.autos.push(r.lane);
    }
  }
  const populated =
    lanes.tempo !== undefined ||
    lanes.bends.length > 0 ||
    lanes.autos.length > 0 ||
    lanes.timelines.length > 0;
  return { lanes: populated ? lanes : undefined, errors };
}

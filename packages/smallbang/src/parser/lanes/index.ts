import type { Lanes } from "../../ir/types";
import type { RawBlock } from "../blocks";
import type { ParseError } from "../errors";
import type { Scale } from "../../engine/notes";
import type { SourceCtx } from "../source";
import { parseTempoLane } from "./tempo";
import type { LaneSrc } from "./tempo";
import { parseTimelineLane } from "./timeline";
import { parseBendLane } from "./bend";
import { parseAutoLane } from "./auto";

export interface LanesResult { lanes?: Lanes; errors: ParseError[] }

// Per-lane parsers receive `bodyLines` (real 1-based raw line per body entry) and the opener line,
// so error lines + spans map to the original text even when blanks/comments sit inside a block.
export function parseLanes(blocks: RawBlock[], scale: Scale, src?: SourceCtx): LanesResult {
  const errors: ParseError[] = [];
  const lanes: Lanes = { bends: [], autos: [], timelines: [] };
  const laneSrc: LaneSrc | undefined = src ? { lines: src.lines } : undefined;
  for (const b of blocks) {
    if (b.keyword === "tempo") {
      const r = parseTempoLane(b.body, b.bodyLines, b.startLine, laneSrc);
      if (r.error) errors.push(r.error);
      else lanes.tempo = r.lane;
    }
    if (b.keyword === "timeline") {
      const r = parseTimelineLane(b.args.trim(), b.body, b.bodyLines, b.startLine, scale, laneSrc);
      if (r.error) errors.push(r.error);
      else if (r.timeline) lanes.timelines.push(r.timeline);
    }
    if (b.keyword === "bend") {
      const r = parseBendLane(b.args.trim(), b.body, b.bodyLines, b.startLine, laneSrc);
      if (r.error) errors.push(r.error);
      else if (r.lane) lanes.bends.push(r.lane);
    }
    if (b.keyword === "auto") {
      const r = parseAutoLane(b.args.trim(), b.body, b.bodyLines, b.startLine, laneSrc);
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

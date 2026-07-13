import type { Lane } from "./classify";

export interface Hit { timeSec: number; lane: Lane }
export interface GridCtx { bpm: number; beats: number; steps: number; bars: number; startSec: number }

// Snap each hit to the nearest grid step within [0, steps*bars). One hit per
// (lane, cell); collisions are dropped. stepSec = one bar (beats beats) / steps.
export function quantizeToGrid(hits: Hit[], ctx: GridCtx): Record<Lane, boolean[]> {
  const total = ctx.steps * ctx.bars;
  const stepSec = (ctx.beats * 60) / ctx.bpm / ctx.steps;
  const out: Record<Lane, boolean[]> = {
    kick: new Array(total).fill(false),
    snare: new Array(total).fill(false),
    hat: new Array(total).fill(false),
  };
  for (const h of hits) {
    const idx = Math.round((h.timeSec - ctx.startSec) / stepSec);
    if (idx >= 0 && idx < total) out[h.lane][idx] = true;
  }
  return out;
}

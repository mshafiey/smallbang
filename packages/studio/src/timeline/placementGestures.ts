import { spanToEdit, type Edit, type TextEdit } from "../edit/edits";
import type { TimelineLane, TimelinePlacement } from "./timelineModel";

export interface PlacementCtx { lane: TimelineLane; p: TimelinePlacement; bpm: number }

export function fmtNum(n: number): string { return Number.isInteger(n) ? String(n) : String(+n.toFixed(4)); }

export function formOf(lane: TimelineLane, p: TimelinePlacement): "block" | "inline" | "default" {
  if (!p.locs) return "default";
  return lane.line !== null && p.locs.line === lane.line ? "inline" : "block";
}

function fmtAt(ctx: PlacementCtx, beat: number): string {
  return ctx.p.atIsSeconds ? `${fmtNum((beat * 60) / ctx.bpm)}s` : fmtNum(beat);
}

function bareLayerLine(lane: TimelineLane): string {
  return lane.kind === "clip" ? `layer ${lane.name} = clip "${lane.file}"` : `layer ${lane.name} = "${lane.file}"`;
}

// Canonical param order: at gain trim fade loop. `atText` lets callers override the at value.
function placementLine(ctx: PlacementCtx, atText: string): string {
  const { p } = ctx;
  let s = `  at ${atText}`;
  if (p.gainDb !== null) s += ` gain ${fmtNum(p.gainDb)}`;
  if (p.trim) s += ` trim ${fmtNum(p.trim.startBeat)} ${fmtNum(p.trim.endBeat)}`;
  if (p.fade) s += ` fade ${p.fade.dir} ${fmtNum(p.fade.seconds)}`;
  if (p.loop) s += ` loop`;
  return s;
}

export function movePlacement(ctx: PlacementCtx, newAtBeat: number): Edit | null {
  const { lane, p } = ctx;
  const form = formOf(lane, p);
  if (form === "default") {
    if (lane.line === null) return null;
    return { afterLine: lane.line, text: `  at ${fmtAt(ctx, newAtBeat)}` };
  }
  return spanToEdit(p.locs!.at, fmtAt(ctx, newAtBeat));
}

export function deletePlacement(ctx: PlacementCtx): Edit | null {
  const { lane, p } = ctx;
  const form = formOf(lane, p);
  if (form === "default") return null;
  if (form === "inline") return { line: lane.line!, startCol: 0, endCol: Number.MAX_SAFE_INTEGER, text: bareLayerLine(lane) };
  return { deleteLine: p.locs!.line };
}

export function duplicatePlacement(ctx: PlacementCtx, newAtBeat: number): Edit | null {
  const { lane, p } = ctx;
  const form = formOf(lane, p);
  if (form === "block") return { afterLine: p.locs!.line, text: placementLine(ctx, fmtAt(ctx, newAtBeat)) };
  if (lane.line === null) return null;
  if (form === "default") {
    const copy = placementLine(ctx, fmtAt(ctx, newAtBeat));
    return { afterLine: lane.line, text: `${placementLine(ctx, fmtAt(ctx, p.atBeat))}\n${copy}` };
  }
  // inline → block conversion + insert, as ONE TextEdit spanning the layer line (text contains newlines).
  // Inline `gain` parses onto the lane, not the placement (project.ts: laneTarget.gain = g on the inline
  // path), while lane gain and placement gain stack additively in the DSP (renderProject.ts). Fold the
  // lane's gain back into the placement so an inline gain isn't dropped when materialized as a block line.
  // But ONLY when the gain is genuinely inline: inline gain and mix gain share `layer.gain`, and a mix
  // block survives this conversion — folding a mix gain would double-count it (mix + folded placement).
  const inlineGain = !lane.gainFromMix && lane.gainDb !== 0 ? lane.gainDb : null;
  const gainDb = p.gainDb ?? inlineGain;
  const inlineCtx: PlacementCtx = { ...ctx, p: { ...p, gainDb } };
  const original = placementLine(inlineCtx, fmtAt(ctx, p.atBeat));
  const copy = placementLine(inlineCtx, fmtAt(ctx, newAtBeat));
  return { line: lane.line, startCol: 0, endCol: Number.MAX_SAFE_INTEGER, text: `${bareLayerLine(lane)}\n${original}\n${copy}` } as TextEdit;
}

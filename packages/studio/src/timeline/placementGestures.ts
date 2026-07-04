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
  const inlineGain = !lane.gainFromMix && lane.gainExplicit ? lane.gainDb : null;
  const gainDb = p.gainDb ?? inlineGain;
  const inlineCtx: PlacementCtx = { ...ctx, p: { ...p, gainDb } };
  const original = placementLine(inlineCtx, fmtAt(ctx, p.atBeat));
  const copy = placementLine(inlineCtx, fmtAt(ctx, newAtBeat));
  // Inline `pan` also routes to the lane, but unlike gain it is ILLEGAL on block at-lines, and the
  // bare layer line ignores trailing options (the parser only scans them after an `at`) — the only
  // legal home left is a mix block, appended inside this same one-line TextEdit. Safe: the next
  // non-blank line after the rewrite is guaranteed non-indented (an indented line here was already
  // a parse error under the inline form), so the appended block can't capture foreign lines. When
  // the pan already comes FROM a mix block, that block survives the rewrite — emit nothing.
  const panBlock = !lane.panFromMix && lane.panExplicit ? `\nmix\n  ${lane.name} pan ${fmtNum(lane.pan)}` : "";
  return { line: lane.line, startCol: 0, endCol: Number.MAX_SAFE_INTEGER, text: `${bareLayerLine(lane)}\n${original}\n${copy}${panBlock}` } as TextEdit;
}

export const MIN_TRIM_BEATS = 0.25;

function clipEditable(ctx: PlacementCtx): boolean {
  return ctx.lane.kind === "clip" && formOf(ctx.lane, ctx.p) !== "default";
}

// Insert point for a new param, keeping the canonical order `at gain trim fade loop`: anchor to
// the end of the last existing param that canonically precedes the one being inserted. The parser
// is order-independent, so this is purely about emitting tidy text.
function appendAfter(ctx: PlacementCtx, inserting: "trim" | "fade" | "loop"): { line: number; col: number } {
  const locs = ctx.p.locs!;
  const anchor = (inserting === "loop" ? locs.fade : undefined)
    ?? (inserting !== "trim" ? locs.trim : undefined)
    ?? locs.gain ?? locs.at;
  return { line: anchor.line, col: anchor.endCol };
}

export function setTrim(ctx: PlacementCtx, startBeat: number, endBeat: number): Edit | null {
  if (!clipEditable(ctx)) return null;
  const text = `${fmtNum(startBeat)} ${fmtNum(endBeat)}`;
  const locs = ctx.p.locs!;
  if (locs.trim) return spanToEdit(locs.trim, text);
  const at = appendAfter(ctx, "trim");
  return { line: at.line, startCol: at.col, endCol: at.col, text: ` trim ${text}` };
}

export function insertLoop(ctx: PlacementCtx): Edit | null {
  if (!clipEditable(ctx) || ctx.p.loop) return null;
  const at = appendAfter(ctx, "loop");
  return { line: at.line, startCol: at.col, endCol: at.col, text: " loop" };
}

export function removeLoop(ctx: PlacementCtx): Edit | null {
  if (!clipEditable(ctx) || !ctx.p.loop) return null;
  const span = ctx.p.locs!.loop!;
  return { line: span.line, startCol: Math.max(0, span.startCol - 1), endCol: span.endCol, text: "" };
}

export function setFade(ctx: PlacementCtx, dir: "in" | "out", seconds: number): Edit | null {
  if (!clipEditable(ctx)) return null;
  const text = `${dir} ${fmtNum(seconds)}`;
  const locs = ctx.p.locs!;
  if (locs.fade) return spanToEdit(locs.fade, text);
  const at = appendAfter(ctx, "fade");
  return { line: at.line, startCol: at.col, endCol: at.col, text: ` fade ${text}` };
}

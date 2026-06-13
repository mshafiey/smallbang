// src/gesture/mixerGestures.ts
import type { MixerModel, MixerStrip } from "../model/mixerModel";
import type { InspectorInstrument } from "../model/inspectorModel";
import { spanToEdit, type Edit } from "../edit/edits";
import { setParam } from "./inspectorGestures";

function fmt(n: number): string { return Number.isInteger(n) ? String(n) : String(+n.toFixed(4)); }

// pan/duck are instrument params -> reuse setParam by adapting the strip to the inspector shape.
function asInst(strip: MixerStrip, param: "pan" | "duck"): InspectorInstrument {
  const loc = param === "pan" ? strip.panLoc : strip.duckLoc;
  const value = param === "pan" ? strip.pan : strip.duck;
  return { name: strip.name, source: "wave", instLoc: strip.instLoc, params: [{ name: param, value, unit: "", present: !!loc, loc }] };
}
export function setPan(strip: MixerStrip, value: number): Edit | null { return setParam(asInst(strip, "pan"), "pan", value); }
export function setDuck(strip: MixerStrip, value: number): Edit | null { return setParam(asInst(strip, "duck"), "duck", value); }

// fx: replace the value if the key exists, else insert a new `fx bus key value` line.
export function setFx(model: MixerModel, bus: "delay" | "reverb" | "master", key: string, value: number): Edit | null {
  const existing = model.fx.find((f) => f.bus === bus && f.key === key);
  if (existing?.loc) return spanToEdit(existing.loc, fmt(value));
  // new line: insert after the last existing fx line, else after line 0 (top of file region).
  // We don't have the fx line numbers here cheaply; insert at top (afterLine 0) is always valid
  // since fx lines are position-independent headers. Keep it simple + correct.
  return { afterLine: 0, text: `fx ${bus} ${key} ${fmt(value)}` };
}

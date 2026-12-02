// src/model/inspectorModel.ts
import type { SongIR, InstrumentSpec, SourceSpan } from "smallbang-sound-engine";
import { LANGUAGE_CATALOG } from "smallbang-sound-engine";

export interface InspectorParam { name: string; value: number; unit: string; present: boolean; loc?: SourceSpan }
export interface InspectorInstrument {
  name: string; source: "preset" | "wave" | "sample"; presetOrWave?: string;
  sourceLoc?: SourceSpan; sourceText?: string; sourceKind?: "wave" | "preset" | "sample";
  instLoc?: SourceSpan; params: InspectorParam[];
}
export interface InspectorModel { instruments: InspectorInstrument[] }

// Map a catalog param name -> the InstrumentSpec field that stores it (octave/delay/reverb differ).
// Mirrors PARAM_KEYS in smallbang's parser/instrument.ts exactly.
const FIELD: Record<string, keyof InstrumentSpec> = {
  cutoff: "cutoff", resonance: "resonance", attack: "attack", decay: "decay", sustain: "sustain",
  release: "release", octave: "octaveShift", delay: "delaySend", reverb: "reverbSend", pan: "pan",
  glide: "glide", vibrato: "vibrato", unison: "unison", detune: "detune", sub: "sub", fm: "fm",
  hp: "hp", bp: "bp", hpf: "hpf", wobble: "wobble", drive: "drive", crush: "crush", chorus: "chorus",
  reverse: "reverse", start: "start", speed: "speed", duck: "duck",
};

export function deriveInspectorModel(ir: SongIR): InspectorModel {
  const instruments = Object.entries(ir.instruments).map(([name, spec]): InspectorInstrument => {
    const source: InspectorInstrument["source"] = spec.voice === "sample" ? "sample" : spec.voice === "synth" && spec.wave ? "wave" : "preset";
    const params = LANGUAGE_CATALOG.instrumentParams.map(({ name: pn, unit }): InspectorParam => {
      const field = FIELD[pn];
      const present = !!spec.paramLocs?.[pn];
      const raw = field ? (spec as unknown as Record<string, unknown>)[field] : undefined;
      return { name: pn, value: typeof raw === "number" ? raw : 0, unit, present, loc: spec.paramLocs?.[pn] };
    });
    const st = spec.sourceText?.trim().toLowerCase();
    return {
      name, source,
      presetOrWave: source === "wave" ? spec.wave : source === "sample" ? spec.sample : undefined,
      sourceLoc: spec.sourceLoc, sourceText: spec.sourceText,
      sourceKind: !st ? undefined : st.startsWith("preset") ? "preset" : st.startsWith("sample") ? "sample" : "wave",
      instLoc: spec.loc, params,
    };
  });
  return { instruments };
}

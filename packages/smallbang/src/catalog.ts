import type { Wave } from "./ir/types";
import { HEADER_KEYWORDS } from "./parser/parser";
import { WAVES, PARAM_KEYS } from "./parser/instrument";
import { SCALE_FLAVOURS } from "./engine/notes";
import { PRESETS, KITS } from "./sounds/presets";
import { SAMPLES } from "./sounds/samples";

export interface LanguageCatalog {
  header: string[];
  scaleFlavours: string[];
  waves: Wave[];
  instrumentParams: { name: string; unit: string }[];
  presets: string[];
  kits: Record<string, Record<string, string>>;
  samples: string[];
}

// Catalog-only metadata: the unit/range a parameter value is expressed in. Keys must cover
// PARAM_KEYS exactly — catalog.test.ts enforces it, so adding a parser param without a unit
// here fails the build.
const PARAM_UNITS: Record<string, string> = {
  cutoff: "Hz",
  resonance: "Q",
  attack: "seconds",
  decay: "seconds",
  sustain: "0-1",
  release: "seconds",
  octave: "integer",
  delay: "0-1",
  reverb: "0-1",
  pan: "-1..1",
  glide: "seconds",
  vibrato: "0-1",
  unison: "voices 1-7",
  detune: "cents",
  sub: "0-1",
  fm: "0-1",
  hp: "Hz",
  bp: "Hz",
  hpf: "Hz",
  wobble: "Hz",
  drive: "0-1",
  crush: "bits 1-16",
  chorus: "0-1",
  reverse: "0|1",
  start: "0-1",
  speed: "rate",
  duck: "0-1",
};

// Machine-readable vocabulary of the `.track` language, derived from the same tables the
// parser executes (HEADER_KEYWORDS, WAVES, PARAM_KEYS) and the real sound registries, so the
// catalog cannot drift from what the engine actually supports.
export const LANGUAGE_CATALOG: LanguageCatalog = {
  header: [...HEADER_KEYWORDS],
  scaleFlavours: Object.keys(SCALE_FLAVOURS),
  waves: [...new Set(Object.values(WAVES))],
  instrumentParams: Object.keys(PARAM_KEYS).map((name) => ({ name, unit: PARAM_UNITS[name] ?? "" })),
  presets: Object.keys(PRESETS),
  kits: KITS,
  samples: Object.keys(SAMPLES),
};

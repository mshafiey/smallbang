import type { Wave } from "./ir/types";
import { HEADER_KEYWORDS } from "./parser/parser";
import { WAVES, PARAM_KEYS } from "./parser/instrument";
import { SCALE_FLAVOURS } from "./engine/notes";
import { PRESETS, KITS } from "./sounds/presets";
import { SAMPLES } from "./sounds/samples";
import { LANE_KEYWORDS } from "./parser/blocks";
import { PACK_KEYWORDS } from "./parser/pack";
import { CC_ALIASES } from "./engine/ccMap";

export interface LanguageCatalog {
  header: string[];
  scaleFlavours: string[];
  waves: Wave[];
  instrumentParams: { name: string; unit: string }[];
  presets: string[];
  kits: Record<string, Record<string, string>>;
  samples: string[];
  lanes: { keyword: string; syntax: string }[];
  samplePack: { keyword: string; syntax: string }[];
  autoAliases: { name: string; cc: number; param?: string }[];
  tokenModifiers: { token: string; meaning: string }[];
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

// Per-lane one-line syntax sketch (catalog-only metadata, keyed by the lane keyword).
const LANE_SYNTAX: Record<string, string> = {
  timeline: "timeline NAME / lines: TIME NOTE[@VEL] DURATION",
  bend: "bend TARGET / lines: BEAT SEMITONES [: step]",
  auto: "auto NAME CC / lines: BEAT VALUE [: step]",
  tempo: "tempo / lines: BEAT BPM [: ramp]",
};

// Per-keyword one-line syntax sketch for the `pack.track` grammar (catalog-only metadata,
// keyed by the pack keyword). Drift-guarded against PACK_KEYWORDS in catalog.test.ts.
const PACK_SYNTAX: Record<string, string> = {
  sample: "sample NAME (first line; names the pack)",
  art: 'art NAME [key NOTE] (articulation; "key" sets a keyswitch note)',
  zone: 'zone LOW-HIGH vLO-HI "file" root NOTE [loop START END] [rr N]',
  release: 'release "file" (one-shot played on note-off)',
  amp: "amp adsr ATTACK DECAY SUSTAIN RELEASE (seconds, sustain 0-1)",
};

// Machine-readable vocabulary of the `.track` language, derived from the same tables the
// parser executes (HEADER_KEYWORDS, WAVES, PARAM_KEYS, LANE_KEYWORDS, CC_ALIASES) and the real
// sound registries, so the catalog cannot drift from what the engine actually supports.
export const LANGUAGE_CATALOG: LanguageCatalog = {
  header: [...HEADER_KEYWORDS],
  scaleFlavours: Object.keys(SCALE_FLAVOURS),
  waves: [...new Set(Object.values(WAVES))],
  instrumentParams: Object.keys(PARAM_KEYS).map((name) => ({ name, unit: PARAM_UNITS[name] ?? "" })),
  presets: Object.keys(PRESETS),
  kits: KITS,
  samples: Object.keys(SAMPLES),
  lanes: LANE_KEYWORDS.map((k) => ({ keyword: k, syntax: LANE_SYNTAX[k] })),
  samplePack: PACK_KEYWORDS.map((k) => ({ keyword: k, syntax: PACK_SYNTAX[k] })),
  autoAliases: Object.entries(CC_ALIASES).map(([name, t]) => ({ name, cc: t.cc, param: t.param })),
  tokenModifiers: [
    { token: "@N", meaning: "numeric velocity 0-127 suffix on a hit/note" },
    { token: "Hz", meaning: "explicit-pitch literal (e.g. 440Hz)" },
    { token: "->", meaning: "inline glide between two pitches (A->B)" },
  ],
};

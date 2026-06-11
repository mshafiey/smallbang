import type { Wave } from "./types";

export const DEFAULTS = {
  bpm: 120,
  beats: 4,
  steps: 16,
  swing: 0,
  master: 1,
  seed: 1,
  humanize: 0,
} as const;

// The single source of truth for a bare/default synth's parameters. Consumed by the parser
// (bare-wave spec), the sound defaults (DEFAULT_PITCHED), and the DSP voice layer — no inline
// `?? <literal>` synth defaults should exist elsewhere.
export const DEFAULT_SYNTH = {
  wave: "sawtooth",
  cutoff: 1500,
  resonance: 1,
  attack: 0.01,
  decay: 0.2,
  sustain: 0.2,
  release: 0.1,
} as const satisfies { wave: Wave; cutoff: number; resonance: number; attack: number; decay: number; sustain: number; release: number };

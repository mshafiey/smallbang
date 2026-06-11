import type { InstrumentSpec } from "../ir/types";

export const PRESETS: Record<string, InstrumentSpec> = {
  pluck:      { voice: "synth", wave: "sawtooth", cutoff: 2500, resonance: 4, attack: 0.005, decay: 0.12, sustain: 0,   release: 0.1 },
  reese:      { voice: "synth", wave: "sawtooth", cutoff: 450,  resonance: 8, attack: 0.01,  decay: 0.2,  sustain: 0.6, release: 0.2, octaveShift: -1 },
  sub:        { voice: "synth", wave: "sine",     cutoff: 200,  attack: 0.005, decay: 0.2,   sustain: 0.8, release: 0.1, octaveShift: -1 },
  stab:       { voice: "synth", wave: "square",   cutoff: 1800, resonance: 2, attack: 0.005, decay: 0.18, sustain: 0,   release: 0.08 },
  softpad:    { voice: "synth", wave: "triangle", cutoff: 1200, attack: 0.2,  decay: 0.3,   sustain: 0.7, release: 0.6, delaySend: 0.2 },
  brightlead: { voice: "synth", wave: "sawtooth", cutoff: 3000, resonance: 5, attack: 0.01, decay: 0.2,  sustain: 0.4, release: 0.2, delaySend: 0.25 },
  bell:       { voice: "synth", wave: "sine",     cutoff: 4000, attack: 0.005, decay: 0.4,   sustain: 0,   release: 0.4 },
  organ:      { voice: "synth", wave: "square",   cutoff: 2000, attack: 0.01, decay: 0.1,   sustain: 0.8, release: 0.1 },
  // --- Phase 5 presets ---
  supersaw:   { voice: "synth", wave: "sawtooth", cutoff: 2600, attack: 0.01,  decay: 0.25, sustain: 0.5, release: 0.25, unison: 5, detune: 18 },
  // attack/decay/release tuned tight (spec gave latitude): a .005 d .15 r .15
  wobblebass: { voice: "synth", wave: "sawtooth", cutoff: 900,  resonance: 6, attack: 0.005, decay: 0.15, sustain: 0.8, release: 0.15, octaveShift: -1, wobble: 4, drive: 0.3 },
  epiano:     { voice: "synth", wave: "sine",     cutoff: 2200, attack: 0.005, decay: 0.35, sustain: 0.3, release: 0.3,  fm: 0.35 },
  choir:      { voice: "synth", wave: "triangle", cutoff: 1500, attack: 0.3,   decay: 0.2,  sustain: 0.8, release: 0.8,  unison: 3, detune: 10, chorus: 0.6, reverbSend: 0.35 },
  kick808:  { voice: "sample", sample: "808kick" },
  snare808: { voice: "sample", sample: "808snare" },
  hat808:   { voice: "sample", sample: "808hat" },
  clap808:  { voice: "sample", sample: "808clap" },
};

// kit name -> (track name -> preset name)
export const KITS: Record<string, Record<string, string>> = {
  synthwave: { lead: "brightlead", bass: "reese", pad: "softpad" },
  house:     { lead: "stab",       bass: "sub",   pad: "organ" },
  chip:      { lead: "organ",      bass: "stab",  pad: "bell" },
  "808": { kick: "kick808", snare: "snare808", hat: "hat808", clap: "clap808" },
};

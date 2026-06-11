import type { TrackKind, InstrumentSpec, VoiceType } from "../ir/types";
import { DEFAULT_SYNTH } from "../ir/defaults";

export type { InstrumentSpec, VoiceType };

const DRUM_MAP: Record<string, InstrumentSpec> = {
  kick: { voice: "kick" },
  hat: { voice: "hat" },
  hihat: { voice: "hat" },
  hh: { voice: "hat" },
  clap: { voice: "clap" },
  snare: { voice: "clap" },
};

const PITCHED_MAP: Record<string, InstrumentSpec> = {
  bass: { voice: "synth", wave: "sawtooth", cutoff: 600, attack: 0.005, decay: 0.18, sustain: 0.0, release: 0.05 },
  lead: { voice: "synth", wave: "sawtooth", cutoff: 1800, attack: 0.005, decay: 0.2, sustain: 0.3, release: 0.12, delaySend: 0.25 },
  pad: { voice: "synth", wave: "triangle", cutoff: 1200, attack: 0.08, decay: 0.2, sustain: 0.6, release: 0.4, delaySend: 0.2 },
};

const DEFAULT_DRUM: InstrumentSpec = { voice: "clap" };
const DEFAULT_PITCHED: InstrumentSpec = { voice: "synth", ...DEFAULT_SYNTH };

export function getInstrument(name: string, kind: TrackKind): InstrumentSpec {
  const key = name.toLowerCase();
  if (kind === "drum") return DRUM_MAP[key] ?? DEFAULT_DRUM;
  return PITCHED_MAP[key] ?? DEFAULT_PITCHED;
}

export function resolveInstrument(
  name: string,
  kind: TrackKind,
  instruments: Record<string, InstrumentSpec>,
): InstrumentSpec {
  return instruments[name] ?? getInstrument(name, kind);
}

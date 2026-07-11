import type { SourceSpan } from "../parser/source";
export type { SourceSpan } from "../parser/source";

export type Step =
  | { type: "rest"; loc?: SourceSpan }
  | { type: "hold"; loc?: SourceSpan }
  | { type: "hit"; velocity: number; roll?: number; prob?: number; loc?: SourceSpan }
  | { type: "note"; pitches: number[]; velocity: number; roll?: number; prob?: number; glideTo?: number; loc?: SourceSpan }
  | { type: "cycle"; options: Step[]; loc?: SourceSpan }
  | { type: "choice"; options: Step[]; loc?: SourceSpan };

export type TrackKind = "drum" | "pitched";

export type VoiceType = "kick" | "hat" | "clap" | "synth" | "sample";

export type Wave = "sine" | "square" | "sawtooth" | "triangle";

export interface InstrumentSpec {
  voice: VoiceType;
  sample?: string; // sample name (for voice "sample")
  pack?: string;   // sampled-instrument pack id (for voice "sample" via quoted `sample "pack"`)
  wave?: Wave;
  cutoff?: number;
  resonance?: number; // low-pass filter Q
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  octaveShift?: number;
  delaySend?: number;
  reverbSend?: number;
  pan?: number;        // -1 (full left) to +1 (full right), default 0 (center)
  glide?: number;      // portamento time in seconds (≥ 0, default 0); clamp at use
  vibrato?: number;    // pitch-LFO depth, 0-1 (default 0): sine 5.5 Hz, ±40·v cents, 0.3 s fade-in
  // --- Phase 5 synth-oriented params (DSP clamps; defaults applied in dsp/) ---
  unison?: number;     // stacked detuned oscillator copies, voices 1-7 (default 1)
  detune?: number;     // unison spread width in cents (default 12 when unison > 1)
  sub?: number;        // sub-oscillator level (sine one octave below), 0-1 (default 0)
  fm?: number;         // 2-op FM amount, 0-1 (default 0); index = fm × 4
  hp?: number;         // main filter becomes high-pass at this cutoff (Hz)
  bp?: number;         // main filter becomes band-pass at this cutoff (Hz)
  hpf?: number;        // extra series high-pass to thin out (Hz, default 0 = off)
  wobble?: number;     // filter-cutoff LFO rate (Hz, default 0 = off)
  drive?: number;      // tanh saturation amount, 0-1 (default 0)
  crush?: number;      // bit-crush depth in bits 1-16 (default 0 = off)
  chorus?: number;     // per-voice chorus amount, 0-1 (default 0)
  // --- Phase 5 sample-oriented params ---
  reverse?: number;    // play sample backwards, 0|1 (sample voice)
  start?: number;      // start offset fraction, 0-1 (sample voice)
  speed?: number;      // playback rate (repitches), rate > 0 (sample voice, default 1)
  // --- Phase 6 mix ---
  duck?: number;       // sidechain duck amount, 0-1 (default 0): how much this voice ducks when
                       // the `kick` row fires (DSP applies the follower; clamp at use)
  // --- Source provenance (populated only under parseTrack(text, { source: true })) ---
  loc?: SourceSpan;                       // the instrument NAME token (append-anchor)
  paramLocs?: Record<string, SourceSpan>; // value span per param present in source
  sourceLoc?: SourceSpan;                 // the whole source expression after `=` (`saw`, `preset pluck`, `sample x`)
  sourceText?: string;                    // verbatim source expression at sourceLoc
}

// --- Sampled-instrument pack spec (parsed from `pack.track`; no I/O — decoding lands later) ---
export interface ZoneSpec {
  noteLow: number; noteHigh: number; velLow: number; velHigh: number;
  file: string; rootNote: number; loopStart?: number; loopEnd?: number; roundRobin?: number;
  loc?: SourceSpan;
}
export interface ArticulationSpec { name: string; keyswitch?: number; zones: ZoneSpec[]; loc?: SourceSpan; keyswitchLoc?: SourceSpan }
export interface PackSpec { name: string; articulations: ArticulationSpec[]; releaseFile?: string; amp?: { attack: number; decay: number; sustain: number; release: number }; loc?: SourceSpan }

// --- Multi-layer project model (parsed from a project `.track`; no I/O — rendering lands later) ---
export interface PlacementLocs { line: number; at: SourceSpan; gain?: SourceSpan; trim?: SourceSpan; fade?: SourceSpan; loop?: SourceSpan }
export interface Placement {
  atBeat?: number; atSeconds?: number;                    // exactly one is set
  gain?: number;                                          // dB, per-placement (stacks on lane gain)
  trim?: { startBeat: number; endBeat: number };
  fade?: { dir: "in" | "out"; seconds: number };
  loop?: boolean;
  locs?: PlacementLocs;                                   // only with { source: true }
}
export type LayerSpec =
  | { kind: "note"; name: string; file: string; gain?: number; pan?: number; placements: Placement[]; loc?: SourceSpan }
  | { kind: "clip"; name: string; file: string; gain?: number; pan?: number; placements: Placement[]; loc?: SourceSpan };
export interface ProjectSpec {
  bpm: number; layers: LayerSpec[]; master?: { limitDb: number };
  mixLocs?: Record<string, SourceSpan>; masterLoc?: SourceSpan; loc?: SourceSpan;
}

// --- Decoded sampled-instrument model (assembled by the loader; consumed by the sampled voice) ---
export interface DecodedZone { noteLow: number; noteHigh: number; velLow: number; velHigh: number; rootNote: number; loopStart?: number; loopEnd?: number; takes: Float32Array[] }
export interface DecodedArticulation { name: string; keyswitch?: number; zones: DecodedZone[] }
export interface SampledInstrument { articulations: DecodedArticulation[]; release?: Float32Array; amp: { attack: number; decay: number; sustain: number; release: number } }

// Mix-bus FX config (top-level, position-independent like headers; last-wins per bus key).
// Omitted keys keep the DSP defaults. `delay.sync` (steps ≥ 1) wins over `delay.time` in the DSP.
export interface FxConfig {
  delay?: { time?: number; sync?: number; feedback?: number; wet?: number };
  reverb?: { room?: number; damp?: number; wet?: number };
  master?: { compress?: number };
}

export interface Track {
  name: string;
  kind: TrackKind;
  steps: Step[];
  arp?: "up" | "down";
  loc?: SourceSpan;     // the row-name token
  // first..last pattern token (whole-row gestures). May be undefined even on a successfully parsed
  // row (e.g. transform/spread rows whose steps carry no individual span).
  bodyLoc?: SourceSpan;
}

export interface Section {
  name: string;
  repeat: number;
  tracks: Track[];
  fade?: "in" | "out"; // section-level velocity fade across the whole instance (per-trigger ramp)
  loc?: SourceSpan;    // the full `[...]` section header
}

export interface SongIR {
  bpm: number;
  beats: number;
  steps: number;
  swing: number;
  master: number;
  seed?: number;
  humanize?: number;
  sections: Section[];
  arrange: string[];
  instruments: Record<string, InstrumentSpec>;
  scale?: { root: string; flavour: string; baseOctave: number };
  fx?: FxConfig; // merged mix-bus config from `fx` lines; undefined when none present
  lanes?: Lanes; // parsed timeline/bend/auto/tempo blocks; undefined when no blocks present
  // --- Source provenance (populated only under parseTrack(text, { source: true })) ---
  headerLocs?: Record<string, SourceSpan>; // value span per header keyword present in source
  scaleLoc?: SourceSpan;                    // whole `scale ...` line content
  arrangeLoc?: SourceSpan;                  // whole `arrange ...` line content
  arrangeTokenLocs?: SourceSpan[];          // one span per section name (drops `arrange` keyword)
  fxLocs?: Record<string, SourceSpan>;      // value span per fx param, keyed "<bus>.<key>"
}

// --- Lane IR (indentation-delimited blocks: timeline / bend / auto / tempo) ---
export type Interp = "ramp" | "step";
export interface LanePoint { beat: number; value: number; interp: Interp; loc?: SourceSpan; valueLoc?: SourceSpan }
export interface BendLane { target: string; points: LanePoint[]; loc?: SourceSpan; targetLoc?: SourceSpan }
export interface AutoLane { target: string; cc: number; param?: string; points: LanePoint[]; loc?: SourceSpan; targetLoc?: SourceSpan }
export interface TempoLane { points: { beat: number; bpm: number; interp: Interp; loc?: SourceSpan; valueLoc?: SourceSpan }[]; loc?: SourceSpan }
export interface TimelineEvent {
  beat: number;       // -1 when the source used seconds (see timeSeconds)
  pitch: number;      // fractional MIDI
  velocity: number;
  durBeats: number;   // -1 when the source used seconds (see durSeconds)
  timeSeconds?: number;
  durSeconds?: number;
  loc?: SourceSpan;
  timeLoc?: SourceSpan;
  noteLoc?: SourceSpan;
  durLoc?: SourceSpan;
}
export interface Timeline { name: string; events: TimelineEvent[]; loc?: SourceSpan; targetLoc?: SourceSpan }
export interface Lanes {
  bends: BendLane[];
  autos: AutoLane[];
  timelines: Timeline[];
  tempo?: TempoLane;
}

export interface Trigger {
  name: string;    // track name — used for instrument resolution + caching
  kind: TrackKind; // drum | pitched
  step: Step;      // always a "hit" or "note" (rests/holds are omitted)
  // Gate length in steps: 1 + the count of consecutive `hold` steps following this trigger in its
  // row (multi-bar indexed, bounded by the section instance end). Drives the gate-driven ADSR;
  // ignored by one-shot drum/sample voices. Every emitted trigger carries one.
  gateSteps: number;
  // Glide source (portamento): for note triggers only, the first pitch (MIDI) of the most recent
  // earlier note trigger on the same row within the same section instance. Absent = no slide.
  glideFrom?: number;
  // Inline glide target (note triggers only): MIDI to slide TO across the gate, from the `A->B`
  // token. Mirrors glideFrom but ramps the playback frequency forward to this pitch. Absent = none.
  glideTo?: number;
  // Sub-step expansion (roll/arp): this trigger is sub-hit `i` of `n` within its step.
  // Offset within the step is the fraction i/n of one step duration. Absent = on the beat.
  sub?: { i: number; n: number };
  // --- Naturalness (humanize > 0). All absent / neutral when humanize is 0. ---
  // Lay-back timing: push this trigger LATER by this many seconds (≥ 0, never negative).
  // Sub-hits of one event share the parent's draw. Render adds round(timeOffset·sr) to the onset.
  timeOffset?: number;
  // Per-note pitch jitter (NOTE triggers only): multiply the playback frequency by this factor
  // (2^(cents/1200), cents = ±3·h). Sub-hits share the parent's draw.
  freqScale?: number;
  // Per-note brightness jitter (NOTE triggers only): multiply the MAIN filter cutoff by this
  // factor (1 ± 6%·h). Sub-hits share the parent's draw.
  cutoffScale?: number;
}

export interface Frame {
  section: string;     // section name this global step belongs to (for the UI indicator)
  pos: number;         // position within the section instance (0-based)
  triggers: Trigger[]; // what to fire on this step
}

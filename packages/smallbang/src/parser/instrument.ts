import type { InstrumentSpec, Wave } from "../ir/types";
import type { ParseError } from "./errors";
import { DEFAULT_SYNTH } from "../ir/defaults";
import { PRESETS } from "../sounds/presets";
import { SAMPLES } from "../sounds/samples";

export interface InstrumentResult {
  name?: string;
  spec?: InstrumentSpec;
  error?: ParseError;
}

export const WAVES: Record<string, Wave> = {
  saw: "sawtooth",
  sawtooth: "sawtooth",
  square: "square",
  sine: "sine",
  triangle: "triangle",
  tri: "triangle",
};

export const PARAM_KEYS: Record<string, keyof InstrumentSpec> = {
  cutoff: "cutoff",
  resonance: "resonance",
  attack: "attack",
  decay: "decay",
  sustain: "sustain",
  release: "release",
  octave: "octaveShift",
  delay: "delaySend",
  reverb: "reverbSend",
  pan: "pan",
  glide: "glide",
  vibrato: "vibrato",
  unison: "unison",
  detune: "detune",
  sub: "sub",
  fm: "fm",
  hp: "hp",
  bp: "bp",
  hpf: "hpf",
  wobble: "wobble",
  drive: "drive",
  crush: "crush",
  chorus: "chorus",
  reverse: "reverse",
  start: "start",
  speed: "speed",
  duck: "duck",
};

const INST_RE = /^inst\s+(\w+)\s*=\s*(\S+)\s*(.*)$/;

function applyParams(spec: InstrumentSpec, tokens: string[], name: string, lineNo: number): ParseError | null {
  if (tokens.length % 2 !== 0) {
    return { line: lineNo, message: `inst "${name}" has a parameter with no value` };
  }
  for (let i = 0; i < tokens.length; i += 2) {
    const key = tokens[i].toLowerCase();
    const field = PARAM_KEYS[key];
    if (!field) {
      return { line: lineNo, message: `Unknown parameter "${tokens[i]}" in inst "${name}"` };
    }
    const value = Number(tokens[i + 1]);
    if (Number.isNaN(value)) {
      return { line: lineNo, message: `inst "${name}" parameter "${key}" needs a number, got "${tokens[i + 1]}"` };
    }
    (spec as unknown as Record<string, unknown>)[field] = value;
  }
  return null;
}

export function parseInstrument(line: string, lineNo: number): InstrumentResult {
  const m = INST_RE.exec(line.trim());
  if (!m) {
    return { error: { line: lineNo, message: `Malformed inst definition: "${line.trim()}"` } };
  }
  const name = m[1];
  const source = m[2].toLowerCase();
  const restTokens = m[3].trim().length ? m[3].trim().split(/\s+/) : [];

  let spec: InstrumentSpec;
  let paramTokens: string[];

  if (source === "preset") {
    const presetName = restTokens[0];
    if (!presetName) {
      return { error: { line: lineNo, message: `inst "${name}" = preset needs a preset name` } };
    }
    const preset = PRESETS[presetName.toLowerCase()];
    if (!preset) {
      return { error: { line: lineNo, message: `Unknown preset "${presetName}" in inst "${name}"` } };
    }
    spec = { ...preset };
    paramTokens = restTokens.slice(1);
  } else if (source === "sample") {
    const sampleName = restTokens[0];
    if (!sampleName) {
      return { error: { line: lineNo, message: `inst "${name}" = sample needs a sample name` } };
    }
    if (!SAMPLES[sampleName.toLowerCase()]) {
      return { error: { line: lineNo, message: `Unknown sample "${sampleName}" in inst "${name}"` } };
    }
    spec = { voice: "sample", sample: sampleName.toLowerCase() };
    paramTokens = restTokens.slice(1);
  } else {
    const wave = WAVES[source];
    if (!wave) {
      return { error: { line: lineNo, message: `Unknown wave "${m[2]}" in inst "${name}"` } };
    }
    spec = { voice: "synth", ...DEFAULT_SYNTH, wave };
    paramTokens = restTokens;
  }

  const err = applyParams(spec, paramTokens, name, lineNo);
  if (err) return { error: err };
  return { name, spec };
}

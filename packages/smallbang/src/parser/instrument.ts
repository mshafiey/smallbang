import type { InstrumentSpec, Wave } from "../ir/types";
import type { ParseError } from "./errors";
import { DEFAULT_SYNTH } from "../ir/defaults";
import { PRESETS } from "../sounds/presets";
import { SAMPLES } from "../sounds/samples";
import { tokenColumns } from "./source";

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

export function parseInstrument(
  line: string,
  lineNo: number,
  src?: { lineNo: number },
): InstrumentResult {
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
    const rawArg = restTokens[0];
    if (!rawArg) {
      return { error: { line: lineNo, message: `inst "${name}" = sample needs a name or "pack"` } };
    }
    // A quoted first arg (`sample "violin-pack"`) references a sampled-instrument PACK supplied via
    // RenderOptions.packs; a bare name (`sample 808clap`) stays the built-in SAMPLES registry.
    // Pack ids have no spaces, so the quoted id is a single token.
    if (rawArg.startsWith('"') && rawArg.endsWith('"') && rawArg.length >= 2) {
      spec = { voice: "sample", pack: rawArg.slice(1, -1) };
      paramTokens = restTokens.slice(1);
    } else {
      const sampleName = rawArg.toLowerCase();
      if (!SAMPLES[sampleName]) {
        return { error: { line: lineNo, message: `Unknown sample "${rawArg}" in inst "${name}"` } };
      }
      spec = { voice: "sample", sample: sampleName };
      paramTokens = restTokens.slice(1);
    }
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

  if (src) {
    // Spans computed against the RAW line so columns match the source file. Params are always the
    // TRAILING `key value` pairs, so the value-token index is anchored from the end of `cols`,
    // robust regardless of `=` spacing or the `preset NAME`/`sample NAME` leading tokens.
    // WHY anchor from the end: the token count BEFORE the params varies by source type
    // (`= wave` has 4 prefix tokens; `= preset NAME` / `= sample NAME` have 5), so counting back
    // from the end keeps paramTokens aligned with the last N tokens regardless of prefix form —
    // and any future source type stays correct automatically without touching this loop.
    const cols = tokenColumns(line);
    const nameTok = cols[1]; // cols[0] = "inst", cols[1] = NAME
    if (nameTok) spec.loc = { line: src.lineNo, startCol: nameTok.startCol, endCol: nameTok.endCol };

    // Source-expression span (wave | preset NAME | sample NAME), anchored from the END like the
    // params below, so it stays correct regardless of `=` spacing / prefix token count.
    const srcTokenCount = source === "preset" || source === "sample" ? 2 : 1;
    const firstSrcTok = cols[cols.length - paramTokens.length - srcTokenCount];
    const lastSrcTok = cols[cols.length - paramTokens.length - 1];
    if (firstSrcTok && lastSrcTok) {
      // A glued `=saw` arrives as one token; step past the `=` so the span covers only the source.
      const glue = line.slice(firstSrcTok.startCol, firstSrcTok.endCol).match(/^=+/)?.[0].length ?? 0;
      spec.sourceLoc = { line: src.lineNo, startCol: firstSrcTok.startCol + glue, endCol: lastSrcTok.endCol };
      spec.sourceText = line.slice(firstSrcTok.startCol + glue, lastSrcTok.endCol);
    }

    const paramLocs: Record<string, import("../ir/types").SourceSpan> = {};
    const paramStartCol = cols.length - paramTokens.length;
    for (let i = 0; i < paramTokens.length; i += 2) {
      const key = paramTokens[i].toLowerCase();
      const valTok = cols[paramStartCol + i + 1];
      if (PARAM_KEYS[key] && valTok) {
        paramLocs[key] = { line: src.lineNo, startCol: valTok.startCol, endCol: valTok.endCol };
      }
    }
    if (Object.keys(paramLocs).length > 0) spec.paramLocs = paramLocs;
  }

  return { name, spec };
}

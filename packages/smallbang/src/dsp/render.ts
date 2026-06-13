import type { SongIR, InstrumentSpec, SampledInstrument } from "../ir/types";
import { buildTimeline } from "../engine/timeline";
import { stepDuration, swingDelay } from "../engine/timing";
import { midiToFreq, freqToMidi } from "../engine/notes";
import { resolveInstrument } from "../sounds/defaults";
import { encodeWav } from "../engine/wav";
import { generateDrums } from "./drumSamples";
import { makeNoiseBuffer } from "./noise";
import { DelayLine } from "./delay";
import { makeVoice } from "./voices";
import { makeReleaseVoice } from "./sampledVoice";
import { Reverb } from "./reverb";
import { applyMaster } from "./limiter";
import { Compressor } from "./compressor";
import { DuckFollower, offlineDuckGain } from "./duck";
import { TempoMap } from "../engine/tempoMap";
import { buildTimelineTriggers } from "../engine/timelineTriggers";
import { ParamCurve } from "./param";

export interface RenderOptions {
  sampleRate?: number;                     // default 44100
  tailSeconds?: number;                    // default 1.5
  samples?: Record<string, Float32Array>;  // consumer-supplied samples (override built-ins)
  packs?: Record<string, SampledInstrument>; // host-decoded sampled-instrument packs, keyed by id
}

const DEFAULT_SR = 44100;
const DEFAULT_TAIL = 1.5;

// Built-in drums are deterministic constants; generate once per sample rate and reuse
// (read-only) so repeated renders — e.g. a server rendering many songs — don't re-synthesize.
const drumCache = new Map<number, Record<string, Float32Array>>();
function builtinDrums(sampleRate: number): Record<string, Float32Array> {
  let d = drumCache.get(sampleRate);
  if (!d) {
    d = generateDrums(sampleRate);
    drumCache.set(sampleRate, d);
  }
  return d;
}

// Render one pass of the arrangement to a stereo [L, R] pair (no looping).
export function renderSongToSamples(ir: SongIR, opts: RenderOptions = {}): [Float32Array, Float32Array] {
  const sampleRate = opts.sampleRate ?? DEFAULT_SR;
  const tailSeconds = opts.tailSeconds ?? DEFAULT_TAIL;

  const frames = buildTimeline(ir);
  const stepDur = stepDuration(ir.bpm, ir.steps, ir.beats);
  // Tempo map is consulted ONLY when a tempo lane exists; otherwise the constant-stepDur path
  // runs unchanged so existing songs render byte-identically.
  const beatsPerStep = ir.beats / ir.steps;
  const tempoMap = ir.lanes?.tempo ? new TempoMap(ir.bpm, ir.lanes.tempo.points) : null;
  // Timeline events resolve through a tempo map; build a constant fallback ONLY when a timeline
  // lane exists (no-timeline songs allocate nothing here and keep the byte-identical grid path).
  const timelineMap = ir.lanes?.timelines?.length ? (tempoMap ?? new TempoMap(ir.bpm, [])) : null;
  // Total length: combined max of the grid length and the last timeline event end, so timeline
  // events past the grid end aren't truncated. No-timeline songs take the grid-only path.
  const lastTimelineSec = timelineMap
    ? Math.max(0, ...buildTimelineTriggers(ir.lanes!.timelines!, timelineMap, sampleRate)
        .map((t) => (t.startSample / sampleRate) + t.gateSeconds))
    : 0;
  const gridSec = tempoMap ? tempoMap.beatToSeconds(frames.length * beatsPerStep) : frames.length * stepDur;
  const lengthSec = Math.max(gridSec, lastTimelineSec) + tailSeconds;
  const totalSamples = Math.max(1, Math.ceil(lengthSec * sampleRate));

  const masterL = new Float32Array(totalSamples);
  const masterR = new Float32Array(totalSamples);
  const delaySend = new Float32Array(totalSamples);
  const reverbSend = new Float32Array(totalSamples);

  // Mix buses from ir.fx (omitted keys keep today's defaults). delay.sync (steps) wins over time.
  const fx = ir.fx;
  const reverb = new Reverb(sampleRate, fx?.reverb ?? {});

  // Sample lookup: consumer samples first, then the built-in 808 drums.
  const drums = builtinDrums(sampleRate);
  const getSample = (name: string): Float32Array | undefined => opts.samples?.[name] ?? drums[name];
  // Pack resolver for sampled instruments (`inst x = sample "id"`). Undefined unless the host
  // supplied a decoded pack for this id, so non-pack songs never engage the sampled-voice path.
  const getPack = (id: string): SampledInstrument | undefined => opts.packs?.[id];
  // Per-instrument round-robin counter: each sampled trigger for an instrument advances its index
  // so repeated hits rotate through the zone's takes. Deterministic per render (starts at 0).
  const rrCounters = new Map<string, number>();
  // Per-instrument active articulation (keyswitch state). The grid loop walks frames in step order,
  // so a sampled row's triggers are seen in time order: a keyswitch note sets this row's active art
  // for SUBSEQUENT notes (and itself emits no audio). Absent ⇒ the pack's first articulation. Packs
  // aren't in the IR, so this resolves at render time where `opts.packs` is available.
  const activeArt = new Map<string, string>();
  const noise = makeNoiseBuffer(sampleRate, 1);
  const CHUNK = 128;

  // The absolute start sample of a trigger (includes swing + roll/arp sub-step offset). Shared by
  // the duck pre-pass (kick onsets) and the main render so both land on identical samples.
  const startOf = (i: number, trig: { sub?: { i: number; n: number }; timeOffset?: number }): number => {
    const baseSec = tempoMap ? tempoMap.beatToSeconds(i * beatsPerStep) : i * stepDur;
    const when = baseSec + swingDelay(i % ir.steps, stepDur, ir.swing);
    let startSample = Math.round(when * sampleRate);
    // Humanize lay-back: push the onset later by the seeded timeOffset (≥ 0). Absent ⇒ no shift.
    startSample += Math.round((trig.timeOffset ?? 0) * sampleRate);
    const subOffset = trig.sub ? Math.round((trig.sub.i / trig.sub.n) * stepDur * sampleRate) : 0;
    return startSample + subOffset;
  };

  // Sidechain duck pre-pass: register every onset of a row NAMED "kick" (any kind), then build the
  // shared g(t) envelope. Only needed when some instrument has duck > 0; otherwise stay on the
  // plain (no-callback) voice path so existing renders are byte-identical.
  const anyDuck = Object.values(ir.instruments).some((s) => (s.duck ?? 0) > 0);
  let duckEnv: Float32Array | null = null;
  if (anyDuck) {
    const follower = new DuckFollower(sampleRate);
    for (let i = 0; i < frames.length; i++) {
      for (const trig of frames[i].triggers) {
        if (trig.name === "kick") follower.addOnset(startOf(i, trig));
      }
    }
    duckEnv = follower.precompute(totalSamples);
  }

  // Bend lanes: build a per-target semitone ParamCurve in ABSOLUTE render seconds (beats → seconds
  // via the active tempo map, constant fallback when no tempo lane). Voices matching lane.target
  // multiply their frequency by 2^(value/12). Built only when bend lanes exist, so songs without
  // them allocate nothing and render byte-identically.
  const bendByTarget = new Map<string, ParamCurve>();
  if (ir.lanes?.bends?.length) {
    const bendMap = tempoMap ?? new TempoMap(ir.bpm, []);
    for (const lane of ir.lanes.bends) {
      const curve = new ParamCurve(0);
      // Bend and auto lanes build ParamCurves with the same beat->seconds + interp dispatch shape.
      for (const p of lane.points) {
        const t = bendMap.beatToSeconds(p.beat);
        if (p.interp === "step") curve.setValueAtTime(p.value, t);
        else curve.linearRampToValueAtTime(p.value, t);
      }
      bendByTarget.set(lane.target, curve);
    }
  }

  // Auto lanes: build a ParamCurve per (target, param) for lanes that carry a known param (cutoff/
  // pan/gain/pressure). Same beat→seconds + interp dispatch as the bend curves above (absolute
  // render seconds). Raw/param-less lanes (raw ccN, cc64 sustain) are left in ir.lanes.autos
  // untouched — stored losslessly but SILENT this pass. Built only when param-carrying auto lanes
  // exist, so songs without them allocate nothing and render byte-identically.
  const autoByTarget = new Map<string, { param: string; curve: ParamCurve }[]>();
  if (ir.lanes?.autos?.length) {
    const autoMap = tempoMap ?? new TempoMap(ir.bpm, []);
    for (const lane of ir.lanes.autos) {
      if (!lane.param) continue; // raw/unknown: stored, silent
      const curve = new ParamCurve(0);
      for (const p of lane.points) {
        const t = autoMap.beatToSeconds(p.beat);
        if (p.interp === "step") curve.setValueAtTime(p.value, t);
        else curve.linearRampToValueAtTime(p.value, t);
      }
      const list = autoByTarget.get(lane.target) ?? [];
      list.push({ param: lane.param, curve });
      autoByTarget.set(lane.target, list);
    }
  }

  const specCache = new Map<string, InstrumentSpec>();
  for (let i = 0; i < frames.length; i++) {
    for (const trig of frames[i].triggers) {
      const key = `${trig.kind}:${trig.name}`;
      let spec = specCache.get(key);
      if (!spec) {
        spec = resolveInstrument(trig.name, trig.kind, ir.instruments);
        specCache.set(key, spec);
      }
      const step = trig.step;
      const velocity = step.type === "note" || step.type === "hit" ? step.velocity : 1;
      // Per-note pitch jitter (humanize): scale the playback frequency. Absent ⇒ ×1.
      const freqScale = trig.freqScale ?? 1;
      const freqs = step.type === "note" ? step.pitches.map((p) => midiToFreq(p) * freqScale) : [undefined];
      const gateSeconds = trig.gateSteps * stepDur;
      // Pack for this sampled-instrument row (undefined unless it has a pack id and one was supplied).
      const pack = spec.voice === "sample" && spec.pack ? getPack(spec.pack) : undefined;
      // Keyswitch state: a sampled note whose MIDI matches one of this pack's articulation keyswitches
      // selects that articulation for SUBSEQUENT notes on this row and emits NO audio itself. The grid
      // loop is step-ordered, so a row's triggers arrive in time order and the switch precedes the
      // notes it affects. Detect on a single-pitch note step; skip its whole audio path.
      if (pack && step.type === "note" && step.pitches.length === 1) {
        const ksNote = step.pitches[0]; // already an integer MIDI note; keyswitch matches raw pitch (no humanize jitter)
        const ks = pack.articulations.find((art) => art.keyswitch === ksNote);
        if (ks) {
          activeArt.set(trig.name, ks.name);
          continue; // keyswitch is silent: no voice, no round-robin advance, no release
        }
      }
      const glideFromFreq = trig.glideFrom != null ? midiToFreq(trig.glideFrom) : undefined;
      // Inline `->` glide target: slide this note's frequency forward to glideTo across the gate.
      const glideToFreq = trig.glideTo != null ? midiToFreq(trig.glideTo) : undefined;
      // Bend curve for this row (absolute render seconds); voice converts local→absolute via startTimeSec.
      const bendCurve = bendByTarget.get(trig.name);
      // Auto curves for this row (param-carrying lanes only); absent ⇒ no auto applied.
      const autoCurves = autoByTarget.get(trig.name);
      // Per-voice duck gain closure (only when this voice ducks and a kick env exists).
      const duckGain = duckEnv ? offlineDuckGain(duckEnv, spec.duck ?? 0) : undefined;
      const off0 = startOf(i, trig);
      const startTimeSec = off0 / sampleRate;
      // Round-robin index for sampled-pack triggers: read this instrument's counter, then advance
      // it so the next hit rotates to the next take. Non-pack triggers leave it undefined.
      // A chord is one trigger → one rrIndex shared by all its pitches → one counter advance
      // (chord = one round-robin hit): the index is read/advanced here, once per trigger, then the
      // per-pitch voice loop below reuses the same rrIndex for every chord note.
      let rrIndex: number | undefined;
      if (spec.voice === "sample" && spec.pack) {
        rrIndex = rrCounters.get(trig.name) ?? 0;
        rrCounters.set(trig.name, rrIndex + 1);
      }
      // Sampled-pack release tail: if this instrument's pack carries a `release` buffer, play it as
      // a short one-shot at note-off (gate end), pitched by the same root→note ratio as the body
      // voice. Resolved once per trigger; non-pack instruments and packs without a release skip it.
      const releaseInst = pack;
      const release = releaseInst?.release;
      // Active articulation for this row (set by a prior keyswitch); absent ⇒ pack's first.
      // Only meaningful for sampled-pack rows, so only read it there.
      const art = pack ? activeArt.get(trig.name) : undefined;
      for (const freq of freqs) {
        const voice = makeVoice(spec, sampleRate, getSample, noise, freq, velocity, { gateSeconds, glideFromFreq, glideToFreq, bendCurve, autoCurves, startTimeSec, duckGain, cutoffScale: trig.cutoffScale, getPack, rrIndex, art });
        if (!voice) continue;
        let off = off0;
        while (voice.render(masterL, masterR, delaySend, reverbSend, off, CHUNK)) off += CHUNK;

        // Schedule the release tail at the gate-end sample, at the note's pitch (root from the zone
        // that the body voice selected). Uses the same midiToFreq root ratio so it tracks the body.
        if (release && freq !== undefined) {
          const note = Math.round(freqToMidi(freq));
          const vel127 = Math.round(velocity * 127);
          // Resolve the root note from the active articulation (keyswitch), else the first.
          const relArt = (art && releaseInst!.articulations.find((a) => a.name === art)) || releaseInst!.articulations[0];
          const zone = relArt?.zones.find((z) => note >= z.noteLow && note <= z.noteHigh && vel127 >= z.velLow && vel127 <= z.velHigh);
          if (zone) {
            const relVoice = makeReleaseVoice(release, sampleRate, freq, zone.rootNote, velocity, {
              pan: spec.pan, delaySend: spec.delaySend, reverbSend: spec.reverbSend,
            });
            if (relVoice) {
              let roff = off0 + Math.round(gateSeconds * sampleRate);
              while (relVoice.render(masterL, masterR, delaySend, reverbSend, roff, CHUNK)) roff += CHUNK;
            }
          }
        }
      }
    }
  }

  // Timeline pass: render free-time `timeline NAME` events as pitched voices. Resolved via the
  // tempo map (built even with no tempo lane so events always resolve). Only runs when a timeline
  // lane exists, so songs without one render byte-identically.
  if (timelineMap) {
    for (const tt of buildTimelineTriggers(ir.lanes!.timelines!, timelineMap, sampleRate)) {
      const spec = resolveInstrument(tt.name, "pitched", ir.instruments);
      const voice = makeVoice(spec, sampleRate, getSample, noise, tt.freq, tt.velocity, { gateSeconds: tt.gateSeconds });
      if (!voice) continue;
      let off = tt.startSample;
      while (voice.render(masterL, masterR, delaySend, reverbSend, off, CHUNK)) off += CHUNK;
    }
  }

  // Delay bus (mono → both channels): tempo-synced when fx.delay.sync is set, else time seconds.
  const delayTime = fx?.delay?.sync != null
    ? Math.max(1, fx.delay.sync) * stepDur
    : (fx?.delay?.time ?? 0.3);
  const delayOut = new Float32Array(totalSamples);
  new DelayLine(sampleRate, {
    time: delayTime,
    feedback: fx?.delay?.feedback ?? 0.3,
    wet: fx?.delay?.wet ?? 0.5,
  }).processBlock(delaySend, delayOut, 0, totalSamples);

  // Reverb bus (stereo) sums into the mix.
  reverb.processBlock(reverbSend, masterL, masterR, 0, totalSamples);

  // Sum delay into the mix, then master compress (before the soft-limit). compress 0 = bypass,
  // leaving the path byte-identical to the pre-Phase-6 render.
  for (let i = 0; i < totalSamples; i++) {
    masterL[i] += delayOut[i];
    masterR[i] += delayOut[i];
  }
  const comp = new Compressor(sampleRate, fx?.master?.compress ?? 0);
  comp.processBlock(masterL, masterR, 0, totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    masterL[i] = applyMaster(masterL[i], ir.master);
    masterR[i] = applyMaster(masterR[i], ir.master);
  }
  return [masterL, masterR];
}

// Render one pass to 16-bit stereo WAV bytes.
export function renderSongToWav(ir: SongIR, opts: RenderOptions = {}): Uint8Array {
  const [L, R] = renderSongToSamples(ir, opts);
  return new Uint8Array(encodeWav([L, R], opts.sampleRate ?? DEFAULT_SR));
}

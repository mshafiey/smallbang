// AudioWorklet processor: owns the transport on the audio thread, spawns stateful voices,
// mixes per 128-sample block, applies the master soft-limiter, and posts step events to the
// main thread. Bundled to public/track-synth.js (no ES imports survive into worklet scope).
import type { SongIR, InstrumentSpec } from "../ir/types";
import { Transport } from "../dsp/transport";
import { makeVoice, delayedVoice, type Voice } from "../dsp/voices";
import { stepDuration } from "../engine/timing";
import { DelayLine } from "../dsp/delay";
import { Reverb } from "../dsp/reverb";
import { applyMaster } from "../dsp/limiter";
import { Compressor } from "../dsp/compressor";
import { DuckFollower } from "../dsp/duck";
import { generateDrums } from "../dsp/drumSamples";
import { makeNoiseBuffer } from "../dsp/noise";
import { resolveInstrument } from "../sounds/defaults";
import { midiToFreq } from "../engine/notes";

// AudioWorkletGlobalScope ambient declarations.
declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

const BLOCK = 128;

class SynthProcessor extends AudioWorkletProcessor {
  private transport = new Transport(sampleRate);
  private delay = new DelayLine(sampleRate, { time: 0.3, feedback: 0.3, wet: 0.5 });
  private reverb = new Reverb(sampleRate);
  private compressor = new Compressor(sampleRate, 0);
  private active: Voice[] = [];
  private master = 1;
  private playing = false;
  private ir: SongIR | null = null;
  private drums = generateDrums(sampleRate);
  private samples: Record<string, Float32Array> = {};
  private noise = makeNoiseBuffer(sampleRate, 1);
  private specCache = new Map<string, InstrumentSpec>();
  private sendBlock = new Float32Array(BLOCK);
  private reverbBlock = new Float32Array(BLOCK);
  private delayWetBlock = new Float32Array(BLOCK);

  // Sidechain duck. The follower holds the running g across blocks; `duckState` is a STABLE object
  // that per-voice duck closures read each sample, so voices spawned in earlier blocks keep ducking
  // correctly as the song plays. Updated once per block (gStart + in-block kick offsets) before
  // voices render.
  private duck = new DuckFollower(sampleRate);
  private duckState = { gStart: 0, kicks: [] as number[], decay: this.duck.decayPerSample(), amtFor: 0 };

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent) => this.onMessage(e.data);
  }

  // Rebuild the mix buses from the current IR's fx config. Called on load/update. Re-creating the
  // delay line / reverb on a song swap is acceptable; note that a LIVE change of these params can
  // click (state reset) — accepted as a lean trade-off (no crossfade).
  private rebuildBuses(): void {
    const fx = this.ir?.fx;
    const stepDurSec = this.ir ? stepDuration(this.ir.bpm, this.ir.steps, this.ir.beats) : 0;
    const delayTime = fx?.delay?.sync != null
      ? Math.max(1, fx.delay.sync) * stepDurSec
      : (fx?.delay?.time ?? 0.3);
    this.delay = new DelayLine(sampleRate, {
      time: delayTime,
      feedback: fx?.delay?.feedback ?? 0.3,
      wet: fx?.delay?.wet ?? 0.5,
    });
    this.reverb = new Reverb(sampleRate, fx?.reverb ?? {});
    this.compressor = new Compressor(sampleRate, fx?.master?.compress ?? 0);
  }

  private onMessage(msg: { type: string; ir?: SongIR; value?: number; samples?: Record<string, Float32Array> }): void {
    switch (msg.type) {
      case "load":
        this.ir = msg.ir ?? null;
        this.specCache.clear();
        if (this.ir) this.transport.load(this.ir);
        this.rebuildBuses();
        break;
      case "update":
        if (!msg.ir) break;
        this.specCache.clear();
        if (this.playing) this.transport.updatePending(msg.ir);
        else this.transport.load(msg.ir);
        this.ir = msg.ir;
        this.rebuildBuses();
        break;
      case "play":
        this.transport.reset();
        this.delay.reset();
        this.reverb.reset();
        this.duck = new DuckFollower(sampleRate);
        this.duckState.gStart = 0;
        this.duckState.kicks = [];
        this.active = [];
        this.playing = true;
        break;
      case "stop":
        this.playing = false;
        this.active = [];
        break;
      case "setMaster":
        this.master = msg.value ?? 1;
        break;
      case "samples":
        // Consumer-supplied samples (decoded on the main thread); merged so later
        // batches add to earlier ones. They take priority over the built-in drums,
        // mirroring the offline renderer's lookup order.
        Object.assign(this.samples, msg.samples ?? {});
        break;
    }
  }

  // Build a per-voice duck gain closure (worklet). Returns undefined when amt <= 0 so the voice
  // keeps the plain (untouched) path. The closure reads `this.duckState` LIVE each sample, so a
  // voice that sustains across blocks always sees the current block's g-curve. `inBlockIdx` is the
  // voice's absolute write index within the current 128-sample block (offset + k).
  private duckGainFor(amt: number): ((inBlockIdx: number) => number) | undefined {
    const a = Math.min(1, Math.max(0, amt));
    if (a <= 0) return undefined;
    const st = this.duckState;
    return (inBlockIdx: number) => {
      let g = st.gStart * Math.pow(st.decay, inBlockIdx);
      const kicks = st.kicks;
      for (let j = 0; j < kicks.length; j++) {
        if (kicks[j] <= inBlockIdx) {
          const since = Math.pow(st.decay, inBlockIdx - kicks[j]);
          if (since > g) g = since;
        }
      }
      return 1 - a * g;
    };
  }

  private specFor(name: string, kind: "drum" | "pitched"): InstrumentSpec {
    const key = `${kind}:${name}`;
    let spec = this.specCache.get(key);
    if (!spec) {
      spec = resolveInstrument(name, kind, this.ir ? this.ir.instruments : {});
      this.specCache.set(key, spec);
    }
    return spec;
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    const ch0 = out[0];
    const ch1 = out[1];
    ch0.fill(0);
    ch1.fill(0);
    this.sendBlock.fill(0);
    this.reverbBlock.fill(0);

    if (this.playing && this.ir) {
      // Duck: seed this block's running g and clear last block's kick onsets. The transport
      // callback below registers any kick onsets that fire this block (at their in-block offset).
      this.duckState.gStart = this.duck.gStart();
      this.duckState.kicks = [];
      // 1. continue voices that started in earlier blocks (they read duckState live each sample).
      // Known lean limitation: these voices render before this block's kick onsets are registered,
      // so a mid-block kick ducks them starting next block (≤128 samples ≈ 3 ms late — inaudible).
      this.active = this.active.filter((v) => v.render(ch0, ch1, this.sendBlock, this.reverbBlock, 0, BLOCK));
      // 2. advance the transport; spawn voices at their in-block offset
      const stepDurSeconds = this.ir ? stepDuration(this.ir.bpm, this.ir.steps, this.ir.beats) : 0;
      const stepDurSamples = stepDurSeconds * sampleRate;
      this.transport.process(BLOCK, (frame, stepInBar, off) => {
        for (const trig of frame.triggers) {
          // Register kick onsets for the duck follower (any kind on a row named "kick"),
          // at the humanized time so the pump aligns with the audible kick like offline.
          if (trig.name === "kick") {
            const kickAt = off + Math.round((trig.timeOffset ?? 0) * sampleRate);
            if (kickAt < BLOCK) this.duckState.kicks.push(kickAt);
          }
          const spec = this.specFor(trig.name, trig.kind);
          const step = trig.step;
          const velocity = step.type === "note" || step.type === "hit" ? step.velocity : 1;
          // Per-note pitch jitter (humanize): scale the playback frequency. Absent ⇒ ×1.
          const freqScale = trig.freqScale ?? 1;
          const freqs = step.type === "note" ? step.pitches.map((p) => midiToFreq(p) * freqScale) : [undefined];
          // Sub-step hits (roll/arp) start a fraction i/n of a step later — possibly beyond this
          // block — so wrap them in a start-delay decorator and render from the step's own offset.
          // Humanize lay-back adds round(timeOffset·sr) to that same extra start delay (≥ 0).
          let extra = trig.sub ? Math.round((trig.sub.i / trig.sub.n) * stepDurSamples) : 0;
          extra += Math.round((trig.timeOffset ?? 0) * sampleRate);
          const gateSeconds = trig.gateSteps * stepDurSeconds;
          const glideFromFreq = trig.glideFrom != null ? midiToFreq(trig.glideFrom) : undefined;
          const duckGain = this.duckGainFor(spec.duck ?? 0);
          for (const freq of freqs) {
            let voice = makeVoice(spec, sampleRate, (n) => this.samples[n] ?? this.drums[n], this.noise, freq, velocity, { gateSeconds, glideFromFreq, duckGain, cutoffScale: trig.cutoffScale });
            if (!voice) continue;
            if (extra > 0) voice = delayedVoice(voice, extra);
            if (voice.render(ch0, ch1, this.sendBlock, this.reverbBlock, off, BLOCK - off)) this.active.push(voice);
          }
        }
        this.port.postMessage({
          type: "step",
          step: stepInBar,
          posInSection: frame.pos,
          section: frame.section,
          when: currentTime + off / sampleRate,
        });
      });

      // Roll the duck follower forward across this block (applies the in-block kick onsets).
      for (const k of this.duckState.kicks) this.duck.bumpAt(k);
      this.duck.advanceBlock(BLOCK);
    }

    // 3. delay wet (mono → both channels) + reverb (stereo), sum, master compress, gain, soft-limit
    const delayWet = this.delayWetBlock;
    delayWet.fill(0);
    this.delay.processBlock(this.sendBlock, delayWet, 0, BLOCK);
    this.reverb.processBlock(this.reverbBlock, ch0, ch1, 0, BLOCK);
    for (let i = 0; i < BLOCK; i++) {
      ch0[i] += delayWet[i];
      ch1[i] += delayWet[i];
    }
    this.compressor.processBlock(ch0, ch1, 0, BLOCK);
    for (let i = 0; i < BLOCK; i++) {
      ch0[i] = applyMaster(ch0[i], this.master);
      ch1[i] = applyMaster(ch1[i], this.master);
    }
    return true;
  }
}

registerProcessor("track-synth", SynthProcessor);

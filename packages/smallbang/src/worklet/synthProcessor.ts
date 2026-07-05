// AudioWorklet processor: owns an array of independent Track slots on the audio thread, mixes them
// per 128-sample block with per-track stereo placement gain, applies one project-master stage at the
// end, and posts step events (tagged with the layer index) to the main thread. Bundled to
// public/track-synth.js (no ES imports survive into worklet scope).
import type { SongIR, InstrumentSpec } from "../ir/types";
import { activeWindow, seekSeat, type ScheduleWindow } from "./schedule";
import { Transport } from "../dsp/transport";
import { makeVoice, delayedVoice, type Voice } from "../dsp/voices";
import { stepDuration } from "../engine/timing";
import { DelayLine } from "../dsp/delay";
import { Reverb } from "../dsp/reverb";
import { applyMaster, projectMasterSample } from "../dsp/limiter";
import { Compressor } from "../dsp/compressor";
import { DuckFollower } from "../dsp/duck";
import { generateDrums } from "../dsp/drumSamples";
import { makeNoiseBuffer } from "../dsp/noise";
import { resolveInstrument } from "../sounds/defaults";
import { midiToFreq } from "../engine/notes";
import { nextGuard } from "./guard";

// AudioWorkletGlobalScope ambient declarations.
declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

const BLOCK = 128;

// One mixed layer: its own transport, voices, fx buses, duck follower, and stereo placement gain.
// `master` is the per-song master (defaults 1, exactly as the single-song processor used `this.master`).
class Track {
  transport = new Transport(sampleRate);
  delay = new DelayLine(sampleRate, { time: 0.3, feedback: 0.3, wet: 0.5 });
  reverb = new Reverb(sampleRate);
  compressor = new Compressor(sampleRate, 0);
  active: Voice[] = [];
  ir: SongIR | null = null;
  samples: Record<string, Float32Array> = {}; // empty in v1 (built-in drums); kept for parity + future packs
  specCache = new Map<string, InstrumentSpec>();
  duck = new DuckFollower(sampleRate);
  duckState = { gStart: 0, kicks: [] as number[], decay: this.duck.decayPerSample(), amtFor: 0 };
  master = 1;
  gainL = 1;
  gainR = 1;
  windows: ScheduleWindow[] | null = null;
  winIdx = -1;

  load(ir: SongIR): void { this.ir = ir; this.specCache.clear(); this.transport.load(ir); this.rebuildBuses(); }

  update(ir: SongIR, playing: boolean): void {
    this.specCache.clear();
    if (playing) this.transport.updatePending(ir); else this.transport.load(ir);
    this.ir = ir; this.rebuildBuses();
  }

  resetForPlay(): void {
    this.transport.reset(); this.delay.reset(); this.reverb.reset();
    this.duck = new DuckFollower(sampleRate);
    this.duckState.gStart = 0; this.duckState.kicks = [];
    this.active = [];
  }

  // Body MOVED verbatim from the single-song SynthProcessor.rebuildBuses(), with `this.ir` unchanged.
  // Rebuild the mix buses from the current IR's fx config. Called on load/update. Re-creating the
  // delay line / reverb on a song swap is acceptable; note that a LIVE change of these params can
  // click (state reset) — accepted as a lean trade-off (no crossfade).
  rebuildBuses(): void {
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

  // MOVED verbatim from SynthProcessor.specFor (replace `this.ir` lookups unchanged).
  specFor(name: string, kind: "drum" | "pitched"): InstrumentSpec {
    const key = `${kind}:${name}`;
    let spec = this.specCache.get(key);
    if (!spec) {
      spec = resolveInstrument(name, kind, this.ir ? this.ir.instruments : {});
      this.specCache.set(key, spec);
    }
    return spec;
  }

  // MOVED verbatim from SynthProcessor.duckGainFor.
  // Build a per-voice duck gain closure (worklet). Returns undefined when amt <= 0 so the voice
  // keeps the plain (untouched) path. The closure reads `this.duckState` LIVE each sample, so a
  // voice that sustains across blocks always sees the current block's g-curve. `inBlockIdx` is the
  // voice's absolute write index within the current 128-sample block (offset + k).
  duckGainFor(amt: number): ((inBlockIdx: number) => number) | undefined {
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

  // Synthesis body MOVED verbatim from the single-song SynthProcessor.process(): the
  // `if (this.playing && this.ir)` block plus the per-block fx tail. The caller has already
  // checked playing/ir. Writes into the passed-in temp buffers (the track's render targets);
  // drums/noise are shared (passed in); scratch buffers are reused across tracks by the caller.
  render(
    outL: Float32Array, outR: Float32Array,
    sendBlock: Float32Array, reverbBlock: Float32Array, delayWet: Float32Array,
    drums: Record<string, Float32Array>, noise: Float32Array,
    onStep: (stepInBar: number, posInSection: number, section: string, offInBlock: number) => void,
  ): void {
    outL.fill(0);
    outR.fill(0);
    sendBlock.fill(0);
    reverbBlock.fill(0);

    // Duck: seed this block's running g and clear last block's kick onsets. The transport
    // callback below registers any kick onsets that fire this block (at their in-block offset).
    this.duckState.gStart = this.duck.gStart();
    this.duckState.kicks = [];
    // 1. continue voices that started in earlier blocks (they read duckState live each sample).
    // Known lean limitation: these voices render before this block's kick onsets are registered,
    // so a mid-block kick ducks them starting next block (≤128 samples ≈ 3 ms late — inaudible).
    this.active = this.active.filter((v) => v.render(outL, outR, sendBlock, reverbBlock, 0, BLOCK));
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
          let voice = makeVoice(spec, sampleRate, (n) => this.samples[n] ?? drums[n], noise, freq, velocity, { gateSeconds, glideFromFreq, duckGain, cutoffScale: trig.cutoffScale });
          if (!voice) continue;
          if (extra > 0) voice = delayedVoice(voice, extra);
          if (voice.render(outL, outR, sendBlock, reverbBlock, off, BLOCK - off)) this.active.push(voice);
        }
      }
      onStep(stepInBar, frame.pos, frame.section, off);
    });

    // Roll the duck follower forward across this block (applies the in-block kick onsets).
    for (const k of this.duckState.kicks) this.duck.bumpAt(k);
    this.duck.advanceBlock(BLOCK);

    // 3. delay wet (mono → both channels) + reverb (stereo), sum, master compress, gain, soft-limit
    delayWet.fill(0);
    this.delay.processBlock(sendBlock, delayWet, 0, BLOCK);
    this.reverb.processBlock(reverbBlock, outL, outR, 0, BLOCK);
    for (let i = 0; i < BLOCK; i++) {
      outL[i] += delayWet[i];
      outR[i] += delayWet[i];
    }
    this.compressor.processBlock(outL, outR, 0, BLOCK);
    for (let i = 0; i < BLOCK; i++) {
      outL[i] = applyMaster(outL[i], this.master);
      outR[i] = applyMaster(outR[i], this.master);
    }
  }
}

// A baked clip layer streamed on the audio thread: a placed mono buffer with stereo gains.
// One-shot: reads against the global processor `pos`; `offset` is the lead-in (the clip's `at` time).
interface ClipSlot { samples: Float32Array; offset: number; gainL: number; gainR: number }

class SynthProcessor extends AudioWorkletProcessor {
  private tracks: Track[] = [];
  private clips: ClipSlot[] = [];
  private playing = false;
  private ceiling: number | null = null; // null = no project master stage (song mode, M=1)
  private pos = 0;
  private projectLen: number | null = null;
  private drums = generateDrums(sampleRate);
  private noise = makeNoiseBuffer(sampleRate, 1);
  // shared scratch reused per track each block
  private trackL = new Float32Array(BLOCK);
  private trackR = new Float32Array(BLOCK);
  private sendBlock = new Float32Array(BLOCK);
  private reverbBlock = new Float32Array(BLOCK);
  private delayWetBlock = new Float32Array(BLOCK);
  // swap state
  private pendingSwap: any = null;
  private justSwapped = false;
  private blockCount = 0;
  private pendingSeek: number | null = null;

  constructor() { super(); this.port.onmessage = (e: MessageEvent) => this.onMessage(e.data); }

  // Rebuild tracks/clips/ceiling/projectLen from a loadProject or swapProject message payload.
  // Does NOT touch this.pos.
  private buildFromMsg(msg: any): void {
    this.tracks = (msg.layers ?? []).map((L: any) => {
      const t = new Track();
      t.gainL = L.gainL ?? 1; t.gainR = L.gainR ?? 1;
      t.windows = L.windows ?? null;
      if (L.ir) t.load(L.ir);
      return t;
    });
    this.ceiling = msg.master ?? null;
    this.projectLen = msg.projectLen ?? null;
    this.clips = (msg.clips ?? []).map((c: any) => ({ samples: c.samples, offset: c.offset ?? 0, gainL: c.gainL ?? 1, gainR: c.gainR ?? 1 }));
  }

  // Keep a target position inside the project: negative clamps to 0, past-the-end wraps (live
  // playback loops the whole project, so a seek past the end means "that far into the next pass").
  private clampPos(p: number): number {
    if (!Number.isFinite(p) || p < 0) return 0;
    if (this.projectLen != null && this.projectLen > 0 && p >= this.projectLen) return p % this.projectLen;
    return p;
  }

  // Re-seat every windowed track's transport against the current global pos (after a swap or a
  // seek): a track inside a window restarts its body and fast-forwards to the right musical spot;
  // a track outside every window is cut (winIdx -1 → renderPlayingBlock keeps it silent). Tracks
  // with null windows (song mode) are untouched — seek/swap are project-mode features.
  private reseat(): void {
    for (const t of this.tracks) {
      if (!t.windows) continue;
      const seat = seekSeat(t.windows, this.pos);
      t.winIdx = seat ? seat.win : -1;
      if (seat) { t.resetForPlay(); t.transport.fastForward(seat.ff); }
    }
  }

  // Apply a swap while playing: rebuild state, then re-seat against the kept global pos.
  private applySwap(msg: any): void {
    this.buildFromMsg(msg);
    this.reseat();
  }

  private onMessage(msg: any): void {
    switch (msg.type) {
      case "loadProject": {
        this.buildFromMsg(msg);
        break;
      }
      case "swapProject": {
        // While playing: queue for the click-guard protocol in process().
        // While stopped: apply immediately, exactly like loadProject.
        if (this.playing) {
          this.pendingSwap = msg;
        } else {
          this.buildFromMsg(msg);
        }
        break;
      }
      case "updateLayer": {
        const t = this.tracks[msg.index];
        if (t && msg.ir) t.update(msg.ir, this.playing);
        break;
      }
      case "setLayerMix": {
        const t = this.tracks[msg.index];
        if (t) { t.gainL = msg.gainL ?? t.gainL; t.gainR = msg.gainR ?? t.gainR; }
        break;
      }
      case "setMaster": this.ceiling = msg.value ?? null; break;
      case "setClipMix": { const c = this.clips[msg.index]; if (c) { c.gainL = msg.gainL ?? c.gainL; c.gainR = msg.gainR ?? c.gainR; } break; }
      case "play":
        for (const t of this.tracks) { t.resetForPlay(); t.winIdx = -1; }
        this.pos = this.clampPos(msg.from ?? 0);
        this.pendingSeek = null;      // a queued live seek must not fire into a fresh transport
        this.blockCount = 0;
        this.playing = true;
        if (this.pos > 0) this.reseat();
        break;
      case "seek": {
        const p = this.clampPos(msg.pos ?? 0);
        // While playing: queue for the click-guard in process(). While stopped the webview owns the
        // start point (play carries `from`), so just mirror it — harmless either way.
        if (this.playing) this.pendingSeek = p; else this.pos = p;
        break;
      }
      case "stop": this.playing = false; this.pendingSeek = null; for (const t of this.tracks) t.active = []; break;
    }
  }

  // Render one 128-sample block into ch0/ch1, advancing this.pos.
  // Called from process() — must only be called while this.playing.
  private renderPlayingBlock(ch0: Float32Array, ch1: Float32Array): void {
    // Throttled playhead feed: ~every 23 ms at 44.1 kHz. Tiny message; the UI interpolates nothing —
    // it just moves a line, so block-start granularity is plenty.
    if (this.blockCount++ % 8 === 0) {
      this.port.postMessage({ type: "pos", pos: this.pos, when: currentTime });
    }
    for (let li = 0; li < this.tracks.length; li++) {
      const t = this.tracks[li];
      if (!t.ir) continue;
      const w = t.windows ? activeWindow(t.windows, this.pos) : 0;   // null windows = always active (idx 0 semantics)
      if (t.windows) {
        if (w === -1) { if (t.winIdx !== -1) { t.active = []; t.winIdx = -1; } continue; }  // outside: cut + silent
        if (w !== t.winIdx) { t.resetForPlay(); t.winIdx = w; }                              // entering: restart body
      }
      t.render(this.trackL, this.trackR, this.sendBlock, this.reverbBlock, this.delayWetBlock, this.drums, this.noise,
        (stepInBar, posInSection, section, off) => {
          this.port.postMessage({ type: "step", layer: li, step: stepInBar, posInSection, section, when: currentTime + off / sampleRate });
        });
      const gl = t.gainL, gr = t.gainR;
      for (let i = 0; i < BLOCK; i++) { ch0[i] += this.trackL[i] * gl; ch1[i] += this.trackR[i] * gr; }
    }
    for (const c of this.clips) {
      const n = c.samples.length;
      if (n === 0) continue;
      for (let i = 0; i < BLOCK; i++) {
        const t = this.pos + i - c.offset;
        if (t < 0 || t >= n) continue;
        ch0[i] += c.samples[t] * c.gainL;
        ch1[i] += c.samples[t] * c.gainR;
      }
    }
    this.pos += BLOCK;
    if (this.projectLen != null && this.pos >= this.projectLen) {
      for (const t of this.tracks) t.resetForPlay();
      this.pos = 0;
    }
    if (this.ceiling != null) {
      const c = this.ceiling;
      for (let i = 0; i < BLOCK; i++) { ch0[i] = projectMasterSample(ch0[i], c); ch1[i] = projectMasterSample(ch1[i], c); }
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    const ch0 = out[0];
    const ch1 = out[1];
    ch0.fill(0);
    ch1.fill(0);

    // Click-guard: decide whether this block owes a fade-in (from the previous swap/seek), and if
    // so, whether new work (swap/seek) is already queued. A fade-in owed AND new work queued must
    // pay the fade-in first and defer the new work one block, or the owed fade-in is lost (click).
    const action = nextGuard({
      owesFadeIn: this.justSwapped && this.playing,
      pendingSwap: !!this.pendingSwap && this.playing,
      pendingSeek: this.pendingSeek != null && this.playing,
    });
    if (action === "fadein") {
      // A swap/seek is queued but the previous block still owes a fade-in: pay the fade-in now and
      // defer the queued work by one block, or that first transition's fade-in is lost (click).
      this.renderPlayingBlock(ch0, ch1);
      for (let i = 0; i < BLOCK; i++) { const g = i / BLOCK; ch0[i] *= g; ch1[i] *= g; }
      this.justSwapped = false;
      return true;
    }
    if (action === "swap") {
      // Click-guard swap: render the OLD state for this block with a 1→0 fade-out,
      // then atomically swap to the new project state and arm the fade-in.
      this.renderPlayingBlock(ch0, ch1);
      for (let i = 0; i < BLOCK; i++) { const g = 1 - i / BLOCK; ch0[i] *= g; ch1[i] *= g; }
      this.applySwap(this.pendingSwap);
      this.pendingSwap = null;
      this.justSwapped = true;
      return true;
    }
    if (action === "seek") {
      // Click-guard seek: render the OLD position for this block with a 1→0 fade-out, jump, re-seat
      // the transports, and arm the fade-in — same shape as the swap guard above.
      this.renderPlayingBlock(ch0, ch1);
      for (let i = 0; i < BLOCK; i++) { const g = 1 - i / BLOCK; ch0[i] *= g; ch1[i] *= g; }
      this.pos = this.pendingSeek!;
      this.pendingSeek = null;
      for (const t of this.tracks) t.active = [];   // kill voices ringing from the old position
      this.reseat();
      this.justSwapped = true;
      return true;
    }

    if (this.playing) {
      this.renderPlayingBlock(ch0, ch1);
      // First block after a swap: apply 0→1 fade-in to suppress the click on the new state.
      if (this.justSwapped) {
        for (let i = 0; i < BLOCK; i++) { const g = i / BLOCK; ch0[i] *= g; ch1[i] *= g; }
        this.justSwapped = false;
      }
    }
    return true;
  }
}

registerProcessor("track-synth", SynthProcessor);

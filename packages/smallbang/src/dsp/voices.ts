import type { InstrumentSpec, SampledInstrument } from "../ir/types";
import { DEFAULT_SYNTH } from "../ir/defaults";
import { ParamCurve } from "./param";
import { makeOscillator, waveValue } from "./oscillator";
import { makeBiquad } from "./biquad";
import { makeSampledVoice } from "./sampledVoice";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export interface Voice {
  render(outL: Float32Array, outR: Float32Array, delaySend: Float32Array, reverbSend: Float32Array, offset: number, count: number): boolean;
}

// Wrap a voice so it stays silent for the first `delaySamples` (counted across render calls),
// then delegates to `inner` for the rest. Used by the worklet to place a sub-step hit that may
// fall beyond the current 128-sample block. Preserves Voice.render semantics: returns true while
// still delaying (nothing finished yet), and once delegating, returns whatever `inner` returns.
export function delayedVoice(inner: Voice, delaySamples: number): Voice {
  let remaining = Math.max(0, delaySamples);
  return {
    render(outL, outR, delaySend, reverbSend, offset, count) {
      if (remaining >= count) {
        // Whole range still inside the delay: render silence (write nothing), keep waiting.
        remaining -= count;
        return true;
      }
      if (remaining > 0) {
        // Delay ends mid-range: skip the leading `remaining` samples, delegate the tail.
        const skip = remaining;
        remaining = 0;
        return inner.render(outL, outR, delaySend, reverbSend, offset + skip, count - skip);
      }
      return inner.render(outL, outR, delaySend, reverbSend, offset, count);
    },
  };
}

function add(buf: Float32Array, at: number, value: number): void {
  if (at >= 0 && at < buf.length) buf[at] += value;
}

// Equal-power pan: pan in [-1, +1]; returns [gainL, gainR].
function panGains(pan: number): [number, number] {
  const angle = ((pan + 1) / 2) * (Math.PI / 2);
  return [Math.cos(angle), Math.sin(angle)];
}

// Build a stateful voice for one trigger. `velocity` (0..1) scales the voice's output.
// Returns null when there is nothing to play (missing sample, or a synth with no frequency).
export function makeVoice(
  spec: InstrumentSpec,
  sampleRate: number,
  getSample: (name: string) => Float32Array | undefined,
  noise: Float32Array,
  freq?: number,
  velocity = 1,
  opts?: {
    gateSeconds?: number;
    glideFromFreq?: number;
    glideToFreq?: number;
    bendCurve?: ParamCurve;
    autoCurves?: { param: string; curve: ParamCurve }[];
    startTimeSec?: number;
    duckGain?: (absSampleIndex: number) => number;
    cutoffScale?: number;
    getPack?: (id: string) => SampledInstrument | undefined;
    rrIndex?: number;
    art?: string;
  },
): Voice | null {
  const sr = sampleRate;
  const vel = velocity;
  const [panL, panR] = panGains(spec.pan ?? 0);
  // Sidechain duck: a per-sample multiplier (1 − amt·g(abs)) applied to every written sample of
  // this voice. Present only when the voice's `duck` amount > 0, so the plain path is untouched
  // otherwise. `duck(abs)` returns 1 (neutral) when no kick is ducking at that sample.
  const duck = opts?.duckGain;

  if (spec.voice === "sample") {
    // Sampled-instrument pack path: engages ONLY when this instrument has a pack id AND a decoded
    // pack is supplied AND the trigger is pitched. Registry `sample NAME` songs and all synth/drum
    // songs never enter here, so they render byte-identically.
    if (spec.pack && freq != null) {
      const inst = opts?.getPack?.(spec.pack);
      if (inst) {
        return makeSampledVoice(inst, sampleRate, freq, velocity, {
          gateSeconds: opts?.gateSeconds,
          pan: spec.pan,
          delaySend: spec.delaySend,
          reverbSend: spec.reverbSend,
          rrIndex: opts?.rrIndex,
          art: opts?.art,
        });
      }
    }

    const buf = spec.sample ? getSample(spec.sample) : undefined;
    if (!buf) return null;
    const send = spec.delaySend ?? 0;
    const rvb = spec.reverbSend ?? 0;
    const len = buf.length;

    // Fast path: when none of the new sample params are set the playback is plain integer
    // advance (identical to the pre-phase-5 path), so existing sample tests stay byte-exact.
    const plain = (spec.speed == null) && (spec.start == null) && ((spec.reverse ?? 0) < 0.5);
    if (plain) {
      let i = 0;
      return {
        render(outL, outR, delaySend, reverbSend, offset, count) {
          const n = Math.max(0, Math.min(count, len - i));
          for (let k = 0; k < n; k++) {
            const v = buf[i + k] * vel * (duck ? duck(offset + k) : 1);
            add(outL, offset + k, v * panL);
            add(outR, offset + k, v * panR);
            if (send) add(delaySend, offset + k, v * send);
            if (rvb) add(reverbSend, offset + k, v * rvb);
          }
          i += count;
          return i < len;
        },
      };
    }

    // Extended path: fractional read position with linear interpolation, advancing by `speed`.
    // `start` picks the initial fraction; with `reverse` playback begins at (1−start)·(len−1)
    // and walks DOWN toward 0 (so start still offsets in from the played-from end).
    const speed = clamp(spec.speed ?? 1, 0.25, 4);
    const start = clamp(spec.start ?? 0, 0, 1);
    const reverse = (spec.reverse ?? 0) >= 0.5;
    const dir = reverse ? -1 : 1;
    let pos = reverse ? (1 - start) * (len - 1) : start * (len - 1);
    // Linear interpolation of buf at fractional position p (clamped to valid range).
    const sampleAt = (p: number): number => {
      if (p <= 0) return buf[0];
      if (p >= len - 1) return buf[len - 1];
      const i0 = Math.floor(p);
      const frac = p - i0;
      return buf[i0] + (buf[i0 + 1] - buf[i0]) * frac;
    };
    return {
      render(outL, outR, delaySend, reverbSend, offset, count) {
        for (let k = 0; k < count; k++) {
          if (pos < 0 || pos > len - 1) return false; // walked past an end → done
          const v = sampleAt(pos) * vel * (duck ? duck(offset + k) : 1);
          add(outL, offset + k, v * panL);
          add(outR, offset + k, v * panR);
          if (send) add(delaySend, offset + k, v * send);
          if (rvb) add(reverbSend, offset + k, v * rvb);
          pos += dir * speed;
        }
        return pos >= 0 && pos <= len - 1;
      },
    };
  }

  if (spec.voice === "kick") {
    const fcurve = new ParamCurve().setValueAtTime(150, 0).exponentialRampToValueAtTime(50, 0.1);
    const gcurve = new ParamCurve().setValueAtTime(1, 0).exponentialRampToValueAtTime(0.001, 0.3);
    const total = Math.ceil(0.32 * sr);
    let i = 0, phase = 0;
    return {
      render(outL, outR, _delaySend, _reverbSend, offset, count) {
        const n = Math.max(0, Math.min(count, total - i));
        for (let k = 0; k < n; k++) {
          const t = (i + k) / sr;
          phase += fcurve.valueAt(t) / sr;
          if (phase >= 1) phase -= 1;
          const v = Math.sin(2 * Math.PI * phase) * gcurve.valueAt(t) * vel;
          add(outL, offset + k, v * panL);
          add(outR, offset + k, v * panR);
        }
        i += count;
        return i < total;
      },
    };
  }

  if (spec.voice === "hat" || spec.voice === "clap") {
    const isHat = spec.voice === "hat";
    const filter = isHat ? makeBiquad("highpass", 7000, 1, sr) : makeBiquad("bandpass", 1500, 1.2, sr);
    const peakGain = isHat ? 0.4 : 0.7;
    const decayTo = isHat ? 0.05 : 0.12;
    const total = Math.ceil((isHat ? 0.06 : 0.14) * sr);
    const gcurve = new ParamCurve().setValueAtTime(peakGain, 0).exponentialRampToValueAtTime(0.001, decayTo);
    let i = 0;
    return {
      render(outL, outR, _delaySend, _reverbSend, offset, count) {
        const n = Math.max(0, Math.min(count, total - i));
        for (let k = 0; k < n; k++) {
          const v = filter.process(noise[(i + k) % noise.length]) * gcurve.valueAt((i + k) / sr) * vel;
          add(outL, offset + k, v * panL);
          add(outR, offset + k, v * panR);
        }
        i += count;
        return i < total;
      },
    };
  }

  // synth
  if (freq == null) return null;
  const wave = spec.wave ?? DEFAULT_SYNTH.wave;
  const octaveMul = Math.pow(2, spec.octaveShift ?? 0);
  const oscFreq = freq * octaveMul;
  const reso = spec.resonance ?? DEFAULT_SYNTH.resonance;
  const cutoff = spec.cutoff ?? DEFAULT_SYNTH.cutoff;

  // --- Phase 5 osc-stack / effect params (all clamped; absent ⇒ neutral) ---
  const nUnison = clamp(Math.round(spec.unison ?? 1), 1, 7);
  const spreadCents = Math.max(0, spec.detune ?? 12);
  const subLevel = clamp(spec.sub ?? 0, 0, 1);
  const fmAmt = clamp(spec.fm ?? 0, 0, 1);
  const fmIndex = fmAmt * 4;
  const driveAmt = clamp(spec.drive ?? 0, 0, 1);
  const driveK = 1 + driveAmt * 8;
  const driveNorm = Math.tanh(driveK);
  const wobbleHz = Math.max(0, spec.wobble ?? 0);
  // Vibrato: pitch LFO (sine, 5.5 Hz, depth ±40·v cents) with a 0.3 s fade-in. Forces the extended
  // path; applied per-sample after glide. 0/undefined keeps the plain path byte-identical.
  const vibAmt = clamp(spec.vibrato ?? 0, 0, 1);
  const hpfHz = spec.hpf ?? 0;
  const crushBits = spec.crush ?? 0;
  const crushLevels = crushBits >= 1 && crushBits <= 16 ? Math.pow(2, crushBits) : 0;
  const chorusAmt = clamp(spec.chorus ?? 0, 0, 1);

  // Main filter type precedence: bp > hp > lowpass. Resonance applies to whichever.
  // Per-note brightness jitter (humanize): cutoffScale multiplies the MAIN filter cutoff only
  // (lp/hp/bp + the wobble base) — NOT the series hpf. undefined/1 keeps the plain path byte-exact.
  const cutoffScale = opts?.cutoffScale ?? 1;
  const mainType = spec.bp != null ? "bandpass" : spec.hp != null ? "highpass" : "lowpass";
  const mainCutoff = (spec.bp != null ? spec.bp : spec.hp != null ? spec.hp : cutoff) * cutoffScale;
  const mainFilter = makeBiquad(mainType, mainCutoff, reso, sr);
  const hpfFilter = hpfHz > 0 ? makeBiquad("highpass", hpfHz, 0.7, sr) : null;

  // Detect whether ANY new synth param is engaged. `plainSynth` ONLY gates the Phase-5
  // oscillator-stack / effects expansion (unison, sub, FM, drive, wobble, hpf, crush, chorus,
  // vibrato, non-lowpass main filter). It does NOT gate glide or bend: those are handled in
  // baseFreqAt() and apply on BOTH the plain and extended paths. So when a glide/bend is active the
  // plain path is intentionally NOT byte-identical to the pre-feature output (the pitch moves) —
  // that's correct. Byte-identity only holds when no glide/bend is supplied either.
  const plainSynth =
    nUnison === 1 && subLevel === 0 && fmAmt === 0 && driveAmt === 0 &&
    wobbleHz === 0 && hpfFilter === null && crushLevels === 0 && chorusAmt === 0 &&
    vibAmt === 0 && mainType === "lowpass";

  // Unison detune ratios (freq multipliers) for each stack member. n=1 ⇒ [1].
  const unisonRatios: number[] = [];
  for (let k = 0; k < nUnison; k++) {
    const cents = nUnison === 1 ? 0 : spreadCents * (k / (nUnison - 1) - 0.5) * 2;
    unisonRatios.push(Math.pow(2, cents / 1200));
  }
  const unisonNorm = 1 / Math.sqrt(nUnison);
  // Per-partial phase accumulators (manual, so we can inject FM phase / per-sample base freq).
  const carrierPhases = new Float32Array(nUnison);
  let subPhase = 0;
  let modPhase = 0; // FM modulator phase (ratio 1:1 with the carrier base freq)

  // Chorus: a short modulated delay tap (~20 ms buffer), 0.8 Hz LFO, ±4 ms around 12 ms.
  const chorusBufLen = chorusAmt > 0 ? Math.ceil(0.02 * sr) + 2 : 0;
  const chorusBuf = chorusAmt > 0 ? new Float32Array(chorusBufLen) : null;
  let chorusWrite = 0;
  const chorusWet = chorusAmt * 0.5;

  const a = spec.attack ?? DEFAULT_SYNTH.attack;
  const d = spec.decay ?? DEFAULT_SYNTH.decay;
  const s = spec.sustain ?? DEFAULT_SYNTH.sustain;
  const r = spec.release ?? DEFAULT_SYNTH.release;
  const peak = 0.5;
  const send = spec.delaySend ?? 0;
  const rvb = spec.reverbSend ?? 0;

  // Gate length: when the note's key lifts. render/worklet always pass an explicit gateSeconds;
  // the fallback keeps direct callers/tests roughly at the old feel. Clamp to a tiny floor so the
  // envelope always has a positive-width attack region.
  const gate = Math.max(opts?.gateSeconds ?? a + d + 0.2, 0.005);

  // Gate-driven ADSR (peak 0.5). The envelope follows attack → decay → sustain hold until the gate,
  // then releases to ~0 over r. If the gate falls during attack or decay, the value is clamped to
  // wherever the envelope is at the gate and released from there (piecewise). Linear ramps with a
  // 0.0001 floor mirror the previous shape (avoids true-zero endpoints).
  const FLOOR = 0.0001;
  const susLevel = Math.max(peak * s, FLOOR);
  const g = new ParamCurve().setValueAtTime(FLOOR, 0);
  if (gate <= a) {
    const gateLevel = Math.max(peak * (gate / a), FLOOR);
    g.linearRampToValueAtTime(gateLevel, gate).linearRampToValueAtTime(FLOOR, gate + r);
  } else if (gate <= a + d) {
    g.linearRampToValueAtTime(peak, a);
    const gateLevel = Math.max(peak + (susLevel - peak) * ((gate - a) / d), FLOOR);
    g.linearRampToValueAtTime(gateLevel, gate).linearRampToValueAtTime(FLOOR, gate + r);
  } else {
    g.linearRampToValueAtTime(peak, a)
      .linearRampToValueAtTime(susLevel, a + d)
      .linearRampToValueAtTime(susLevel, gate)
      .linearRampToValueAtTime(FLOOR, gate + r);
  }
  const total = Math.ceil((gate + r + 0.05) * sr);

  // Glide (portamento): per-sample frequency ramps linearly in Hz from the previous note's
  // frequency to this note's target over min(glide, gate) seconds, then holds. octaveShift applies
  // to both endpoints. No glide when glide <= 0 or no glideFromFreq.
  const glideTime = Math.max(0, spec.glide ?? 0);
  const fromFreq = opts?.glideFromFreq != null ? opts.glideFromFreq * octaveMul : undefined;
  const gliding = glideTime > 0 && fromFreq != null;
  const glideSpan = gliding ? Math.min(glideTime, gate) : 0;

  // Inline glide target (`A->B` token): ramp the playback frequency FORWARD from this note's base
  // (oscFreq) to glideToFreq, mirroring the glideFrom ramp above. octaveShift applies to the target
  // endpoint too. When spec.glide is set, honor it (min with gate); otherwise slide across the whole
  // gate so the inline `->` is audible by default. Absent glideToFreq leaves the path unchanged.
  const toFreq = opts?.glideToFreq != null ? opts.glideToFreq * octaveMul : undefined;
  const glidingTo = toFreq != null;
  const glideToSpan = glidingTo ? (glideTime > 0 ? Math.min(glideTime, gate) : gate) : 0;

  // Bend lane: a per-target semitone curve (built in ABSOLUTE render seconds). The voice converts
  // its local time `t` to absolute time via startTimeSec, evaluates the curve, and multiplies the
  // frequency by 2^(semitones/12). Absent curve leaves the path byte-identical.
  const bendCurve = opts?.bendCurve;
  const startTimeSec = opts?.startTimeSec ?? 0;

  // Auto lanes: known-param ParamCurves (built in ABSOLUTE render seconds, same shape as bend).
  //  - cutoff: a per-sample MAIN filter cutoff in Hz, the SAME units as static spec.cutoff
  //            (the value replaces mainCutoff; the filter is retuned each sample, like wobble).
  //  - pan:    a per-sample equal-power pan in [-1, 1] (replaces the static spec.pan gains).
  //  - gain:   a per-sample output amplitude in [0, 1] (multiplies every written sample).
  //  - pressure: channel aftertouch driven onto amplitude in [0, 1] (multiplies, like gain).
  // Each is evaluated at this voice's absolute render time (startTimeSec + t). Absent ⇒ neutral,
  // so the no-auto path is byte-identical. Per-sample retune/pan/gain need the extended loop, so
  // any present auto curve forces plainSynth = false below.
  const autoCutoff = opts?.autoCurves?.find((ac) => ac.param === "cutoff")?.curve;
  const autoPan = opts?.autoCurves?.find((ac) => ac.param === "pan")?.curve;
  const autoGain = opts?.autoCurves?.find((ac) => ac.param === "gain")?.curve;
  const autoPressure = opts?.autoCurves?.find((ac) => ac.param === "pressure")?.curve;
  const hasAuto = !!(autoCutoff || autoPan || autoGain || autoPressure);

  // Per-sample base frequency (handles glide, then vibrato). Shared by the plain and extended
  // paths; vibrato only ever runs on the extended path (vibAmt > 0 forces plainSynth = false), so
  // the plain path stays byte-identical.
  const baseFreqAt = (t: number): number => {
    let f: number;
    if (!gliding) f = oscFreq;
    else f = glideSpan <= 0 || t >= glideSpan
      ? oscFreq
      : fromFreq! + (oscFreq - fromFreq!) * (t / glideSpan);
    // Inline forward glide: oscFreq -> toFreq across glideToSpan, then hold at toFreq.
    // Precedence: glideTo (inline `->`) takes FULL precedence over glideFrom portamento when both
    // are present — it overwrites `f` here. The two describe opposite directions on the same voice
    // (sliding away from this note vs. sliding into it), so composing them is undefined; we pick one.
    if (glidingTo) {
      f = glideToSpan <= 0 || t >= glideToSpan
        ? toFreq!
        : oscFreq + (toFreq! - oscFreq) * (t / glideToSpan);
    }
    if (vibAmt > 0) {
      const fade = Math.min(1, t / 0.3);
      const cents = 40 * vibAmt * Math.sin(2 * Math.PI * 5.5 * t) * fade;
      f *= Math.pow(2, cents / 1200);
    }
    // Bend: multiply by 2^(semitones/12) at this voice's absolute render time.
    if (bendCurve) {
      f *= Math.pow(2, bendCurve.valueAt(startTimeSec + t) / 12);
    }
    return f;
  };

  // Plain path: byte-identical to the pre-phase-5 single-osc + static-lowpass chain. Any active
  // auto curve (per-sample cutoff/pan/gain/pressure) forces the extended path so the per-sample
  // retune / pan / gain hooks below can run.
  if (plainSynth && !hasAuto) {
    const osc = makeOscillator(wave, sr);
    let i = 0;
    return {
      render(outL, outR, delaySend, reverbSend, offset, count) {
        const n = Math.max(0, Math.min(count, total - i));
        for (let k = 0; k < n; k++) {
          const t = (i + k) / sr;
          const curFreq = baseFreqAt(t);
          const sample = mainFilter.process(osc.next(curFreq)) * g.valueAt(t) * vel * (duck ? duck(offset + k) : 1);
          add(outL, offset + k, sample * panL);
          add(outR, offset + k, sample * panR);
          if (send) add(delaySend, offset + k, sample * send);
          if (rvb) add(reverbSend, offset + k, sample * rvb);
        }
        i += count;
        return i < total;
      },
    };
  }

  // Extended path: osc stack (unison + sub + FM) → drive → main filter (+wobble LFO) → series
  // hpf → crush → envelope·velocity → chorus tap → pan/sends.
  // Notes on approximations:
  //  - FM: implemented as frequency modulation of each carrier (PM≈FM for our purposes):
  //    carrierFreq_t = base · (1 + fmIndex · sin(2π·modPhase) · 0.5), modulator ratio 1:1.
  //  - Wobble: the cutoff LFO recomputes the biquad coefficients every WOBBLE_BLOCK samples
  //    (block-quantized) rather than per-sample, since coeff recompute is comparatively costly.
  const WOBBLE_BLOCK = 32;
  let i = 0;
  return {
    render(outL, outR, delaySend, reverbSend, offset, count) {
      const n = Math.max(0, Math.min(count, total - i));
      for (let k = 0; k < n; k++) {
        const idx = i + k;
        const t = idx / sr;
        const base = baseFreqAt(t);

        // FM modulator: sine at the carrier base freq (ratio 1:1).
        let fmOffset = 0;
        if (fmAmt > 0) {
          fmOffset = fmIndex * Math.sin(2 * Math.PI * modPhase) * 0.5;
          modPhase += base / sr;
          if (modPhase >= 1) modPhase -= 1;
        }

        // Osc stack: sum the unison partials (each detuned, FM-modulated), normalize by 1/√n.
        let stack = 0;
        for (let u = 0; u < nUnison; u++) {
          const pf = base * unisonRatios[u] * (1 + fmOffset);
          const dt = pf / sr;
          stack += waveValue(wave, carrierPhases[u], dt);
          let ph = carrierPhases[u] + dt;
          if (ph >= 1) ph -= 1;
          else if (ph < 0) ph += 1;
          carrierPhases[u] = ph;
        }
        stack *= unisonNorm;

        // Sub oscillator: sine one octave below, added after the 1/√n normalization.
        if (subLevel > 0) {
          stack += Math.sin(2 * Math.PI * subPhase) * subLevel;
          subPhase += (base / 2) / sr;
          if (subPhase >= 1) subPhase -= 1;
        }

        // Drive (tanh saturation), post-osc / pre-filter.
        if (driveAmt > 0) {
          stack = Math.tanh(stack * driveK) / driveNorm;
        }

        // Wobble: retune the main filter cutoff (block-quantized).
        if (wobbleHz > 0 && idx % WOBBLE_BLOCK === 0) {
          const fc = Math.max(80, mainCutoff * (1 + 0.5 * Math.sin(2 * Math.PI * wobbleHz * t)));
          mainFilter.setFrequency(fc);
        }
        // Auto cutoff: drive the MAIN filter cutoff in Hz (same units as static spec.cutoff).
        // Block-quantized like wobble (coeff recompute is costly); takes precedence over wobble
        // for the shared filter. Floor at 80 Hz to stay in the biquad's stable range.
        if (autoCutoff && idx % WOBBLE_BLOCK === 0) {
          mainFilter.setFrequency(Math.max(80, autoCutoff.valueAt(startTimeSec + t)));
        }

        // Main filter, then series hpf.
        let x = mainFilter.process(stack);
        if (hpfFilter) x = hpfFilter.process(x);

        // Crush (post-filter bit reduction).
        if (crushLevels > 0) {
          x = Math.round(x * crushLevels) / crushLevels;
        }

        // Envelope · velocity.
        let sample = x * g.valueAt(t) * vel;

        // Chorus: one modulated delay tap (per-voice). delay_t = 12ms + 4ms·sin(2π·0.8·t).
        if (chorusBuf) {
          const delaySec = 0.012 + 0.004 * Math.sin(2 * Math.PI * 0.8 * t);
          const delaySamples = delaySec * sr;
          let readPos = chorusWrite - delaySamples;
          while (readPos < 0) readPos += chorusBufLen;
          const r0 = Math.floor(readPos);
          const frac = readPos - r0;
          const s0 = chorusBuf[r0 % chorusBufLen];
          const s1 = chorusBuf[(r0 + 1) % chorusBufLen];
          const tap = s0 + (s1 - s0) * frac;
          chorusBuf[chorusWrite] = sample;
          chorusWrite = (chorusWrite + 1) % chorusBufLen;
          sample = sample + chorusWet * tap;
        }

        if (duck) sample *= duck(offset + k);

        // Auto gain / pressure: scale amplitude by the curve value in [0, 1] (clamped). gain and
        // pressure both fold onto output amplitude; when both are present they multiply.
        if (autoGain) sample *= clamp(autoGain.valueAt(startTimeSec + t), 0, 1);
        if (autoPressure) sample *= clamp(autoPressure.valueAt(startTimeSec + t), 0, 1);

        // Auto pan: equal-power pan in [-1, 1], recomputed per sample (overrides the static gains).
        let pl = panL, pr = panR;
        if (autoPan) {
          [pl, pr] = panGains(clamp(autoPan.valueAt(startTimeSec + t), -1, 1));
        }

        add(outL, offset + k, sample * pl);
        add(outR, offset + k, sample * pr);
        if (send) add(delaySend, offset + k, sample * send);
        if (rvb) add(reverbSend, offset + k, sample * rvb);
      }
      i += count;
      return i < total;
    },
  };
}

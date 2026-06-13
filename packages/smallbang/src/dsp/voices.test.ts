import { describe, it, expect } from "vitest";
import { makeVoice, delayedVoice, type Voice } from "./voices";
import { makeNoiseBuffer } from "./noise";
import type { InstrumentSpec } from "../ir/types";
import { parseTrack } from "../parser/parser";
import { renderSongToSamples } from "./render";
import { ParamCurve } from "./param";

const SR = 44100;
const noise = makeNoiseBuffer(SR, 1);
const getSample = (samples: Record<string, Float32Array>) => (n: string) => samples[n];

function renderWhole(spec: InstrumentSpec, freq?: number, samples: Record<string, Float32Array> = {}) {
  const L = Math.ceil(2 * SR);
  const outL = new Float32Array(L), outR = new Float32Array(L);
  const send = new Float32Array(L), rvb = new Float32Array(L);
  const v = makeVoice(spec, SR, getSample(samples), noise, freq);
  if (v) v.render(outL, outR, send, rvb, 0, L);
  return { master: outL, outR, send };
}
function renderChunked(spec: InstrumentSpec, freq?: number, samples: Record<string, Float32Array> = {}) {
  const L = Math.ceil(2 * SR);
  const outL = new Float32Array(L), outR = new Float32Array(L);
  const send = new Float32Array(L), rvb = new Float32Array(L);
  const v = makeVoice(spec, SR, getSample(samples), noise, freq);
  if (v) { let off = 0; while (off < L && v.render(outL, outR, send, rvb, off, Math.min(128, L - off))) off += 128; }
  return { master: outL, outR, send };
}
const peak = (b: Float32Array) => b.reduce((p, s) => Math.max(p, Math.abs(s)), 0);

// Render a synth voice (with opts) into a 2 s buffer.
function renderSynth(spec: InstrumentSpec, freq: number, velocity: number, opts?: { gateSeconds?: number; glideFromFreq?: number; glideToFreq?: number; bendCurve?: ParamCurve; cutoffScale?: number; autoCurves?: { param: string; curve: ParamCurve }[] }) {
  const L = Math.ceil(2 * SR);
  const outL = new Float32Array(L), outR = new Float32Array(L);
  const send = new Float32Array(L), rvb = new Float32Array(L);
  const v = makeVoice(spec, SR, getSample({}), noise, freq, velocity, opts);
  if (v) v.render(outL, outR, send, rvb, 0, L);
  return outL;
}
// Peak |sample| over the window [t0, t1] seconds.
function windowPeak(buf: Float32Array, t0: number, t1: number): number {
  let m = 0;
  for (let i = Math.floor(t0 * SR); i < Math.ceil(t1 * SR) && i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
  return m;
}
// Estimate frequency over [t0, t1] via zero-crossings (positive-going) of the raw signal.
function estimateFreq(buf: Float32Array, t0: number, t1: number): number {
  const i0 = Math.floor(t0 * SR), i1 = Math.min(Math.ceil(t1 * SR), buf.length);
  let firstCross = -1, lastCross = -1, crossings = 0;
  for (let i = i0 + 1; i < i1; i++) {
    if (buf[i - 1] <= 0 && buf[i] > 0) {
      if (firstCross < 0) firstCross = i;
      lastCross = i;
      crossings++;
    }
  }
  if (crossings < 2) return 0;
  const periods = crossings - 1;
  return periods / ((lastCross - firstCross) / SR);
}

describe("makeVoice — gate envelope & glide", () => {
  it("(a) holds at sustain level through the gate, then silences after release", () => {
    // pan -1 (full left) so panL = 1 and the L channel carries the un-attenuated envelope level.
    const spec: InstrumentSpec = { voice: "synth", wave: "sine", attack: 0.01, decay: 0.05, sustain: 0.6, release: 0.05, cutoff: 8000, pan: -1 };
    const buf = renderSynth(spec, 440, 1, { gateSeconds: 0.5 });
    // mid-gate (t=0.3): sine window peak ≈ envelope level ≈ peak(0.5)·s(0.6) = 0.3
    const mid = windowPeak(buf, 0.29, 0.31);
    expect(mid).toBeGreaterThan(0.3 * 0.9);
    expect(mid).toBeLessThan(0.3 * 1.1);
    // after gate + release (t>0.57): silent
    expect(windowPeak(buf, 0.58, 0.7)).toBeLessThan(0.01);
  });

  it("(b) a gate falling mid-attack never reaches full peak", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sine", attack: 0.1, decay: 0.05, sustain: 0.6, release: 0.05 };
    const buf = renderSynth(spec, 440, 1, { gateSeconds: 0.05 });
    // gate (0.05) < attack (0.1): envelope only climbs to ~0.5·(0.05/0.1)=0.25 before releasing.
    expect(peak(buf)).toBeLessThan(0.5 * 1 * 0.9);
    // voice ends by ~gate + release = 0.1 s.
    expect(windowPeak(buf, 0.15, 0.3)).toBeLessThan(0.01);
  });

  it("(c) voice total length tracks the gate", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sine", attack: 0.01, decay: 0.05, sustain: 0.6, release: 0.05 };
    const v = makeVoice(spec, SR, getSample({}), noise, 440, 1, { gateSeconds: 1.0 })!;
    const L = Math.ceil(2 * SR);
    const outL = new Float32Array(L), outR = new Float32Array(L), s = new Float32Array(L), r = new Float32Array(L);
    // render in chunks, find the last block that returns true
    let off = 0, lastAlive = 0;
    while (off < L) {
      const alive = v.render(outL, outR, s, r, off, Math.min(128, L - off));
      if (alive) lastAlive = off;
      off += 128;
    }
    // gate 1.0 + release 0.05 + 0.05 tail ≈ 1.1 s: still alive past 0.9 s, done before ~1.06 s past it.
    expect(lastAlive / SR).toBeGreaterThan(0.9);
    expect(lastAlive / SR).toBeLessThan(1.2);
    // non-silent across the gate, silent well after.
    expect(windowPeak(outL, 0.5, 0.6)).toBeGreaterThan(0.05);
    expect(windowPeak(outL, 1.3, 1.5)).toBeLessThan(0.01);
  });

  it("(d) glide ramps the frequency from glideFromFreq up to the target", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sine", attack: 0.005, decay: 0.05, sustain: 0.8, release: 0.05, glide: 0.2, cutoff: 8000 };
    const buf = renderSynth(spec, 440, 1, { gateSeconds: 0.5, glideFromFreq: 220 });
    const early = estimateFreq(buf, 0.0, 0.05); // ramps from 220 upward
    const late = estimateFreq(buf, 0.3, 0.4);   // settled at 440
    expect(early).toBeGreaterThan(200);
    expect(early).toBeLessThan(400); // strictly below target — slide in progress
    expect(late).toBeGreaterThan(440 * 0.95);
    expect(late).toBeLessThan(440 * 1.05);
  });

  it("(f) glideToFreq slides the frequency forward from base to the target", () => {
    // Inline `->` glide: with spec.glide set the slide spans min(glide, gate)=0.2 s then holds at
    // the target, so the early window sits near base (440) and the late window settles at the
    // target (880 = 2× base). Mirrors the (d) glideFrom test's structure/tolerances.
    const spec: InstrumentSpec = { voice: "synth", wave: "sine", attack: 0.005, decay: 0.05, sustain: 0.8, release: 0.05, glide: 0.2, cutoff: 8000 };
    const buf = renderSynth(spec, 440, 1, { gateSeconds: 0.5, glideToFreq: 880 });
    const early = estimateFreq(buf, 0.0, 0.05); // still near base — slide just starting
    const late = estimateFreq(buf, 0.3, 0.4);   // settled at target
    expect(early).toBeGreaterThan(440 * 0.95);
    expect(early).toBeLessThan(560); // strictly below target — slide in progress
    expect(late).toBeGreaterThan(880 * 0.95);
    expect(late).toBeLessThan(880 * 1.05);
  });

  it("(g) bendCurve ramping 0 → +12 semitones raises a late window an octave (≈ 2× base)", () => {
    // Bend lane in ABSOLUTE render seconds: ramp from 0 st (at t=0) to +12 st (at t=1) over the
    // gate. The voice multiplies its base freq by 2^(semitones/12), so a late window (near +12 st)
    // should read ≈ one octave above base. startTimeSec defaults to 0, so local time = absolute.
    const bendCurve = new ParamCurve(0).setValueAtTime(0, 0).linearRampToValueAtTime(12, 1.0);
    const spec: InstrumentSpec = { voice: "synth", wave: "sine", attack: 0.005, decay: 0.05, sustain: 0.8, release: 0.05, cutoff: 8000 };
    const buf = renderSynth(spec, 440, 1, { gateSeconds: 1.0, bendCurve });
    const early = estimateFreq(buf, 0.0, 0.05); // bend ≈ 0 st → near base
    const late = estimateFreq(buf, 0.9, 0.98);  // bend ≈ +12 st → ≈ 2× base (one octave up)
    expect(early).toBeGreaterThan(440 * 0.95);
    expect(early).toBeLessThan(440 * 1.10);
    expect(late).toBeGreaterThan(880 * 0.95);
    expect(late).toBeLessThan(880 * 1.05);
  });

  it("(e) drums ignore opts (kick output identical with and without gateSeconds)", () => {
    const base = renderWhole({ voice: "kick" }).master;
    const L = Math.ceil(2 * SR);
    const outL = new Float32Array(L), outR = new Float32Array(L), s = new Float32Array(L), r = new Float32Array(L);
    const v = makeVoice({ voice: "kick" }, SR, getSample({}), noise, undefined, 1, { gateSeconds: 0.123, glideFromFreq: 100 })!;
    v.render(outL, outR, s, r, 0, L);
    expect(Array.from(outL)).toEqual(Array.from(base));
  });
});

describe("makeVoice — vibrato & cutoffScale", () => {
  it("vibrato leaves the early window near the target then oscillates after the fade-in", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sine", attack: 0.005, decay: 0.05, sustain: 0.9, release: 0.05, cutoff: 8000, vibrato: 0.5 };
    const buf = renderSynth(spec, 440, 1, { gateSeconds: 1.2 });
    // Early (fade-in barely started): frequency ≈ 440 within 1%.
    const early = estimateFreq(buf, 0.0, 0.1);
    expect(early).toBeGreaterThan(440 * 0.99);
    expect(early).toBeLessThan(440 * 1.01);
    // Across short windows in the steady region the estimate swings as the LFO sweeps pitch.
    const ests: number[] = [];
    for (let t = 0.5; t < 1.0; t += 0.02) ests.push(estimateFreq(buf, t, t + 0.02));
    const valid = ests.filter((e) => e > 0);
    const max = Math.max(...valid), min = Math.min(...valid);
    // Depth is ±40·0.5 = ±20 cents → ~40 cents peak-to-peak. Require ≥ 15 cents of spread.
    const spreadCents = 1200 * Math.log2(max / min);
    expect(spreadCents).toBeGreaterThanOrEqual(15);
  });

  it("vibrato 0 is byte-identical to no vibrato opt", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sawtooth", cutoff: 4000, vibrato: 0 };
    const plain: InstrumentSpec = { voice: "synth", wave: "sawtooth", cutoff: 4000 };
    expect(Array.from(renderSynth(spec, 330, 1, { gateSeconds: 0.5 })))
      .toEqual(Array.from(renderSynth(plain, 330, 1, { gateSeconds: 0.5 })));
  });

  it("cutoffScale undefined/1 keeps the plain path byte-identical", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sawtooth", cutoff: 2000 };
    const a = renderSynth(spec, 220, 1, { gateSeconds: 0.5 });
    const b = renderSynth(spec, 220, 1, { gateSeconds: 0.5, cutoffScale: 1 });
    expect(Array.from(b)).toEqual(Array.from(a));
  });

  it("cutoffScale opens the lowpass and brightens the tone", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sawtooth", cutoff: 800, resonance: 1 };
    const dark = renderSynth(spec, 220, 1, { gateSeconds: 0.5 });
    const bright = renderSynth(spec, 220, 1, { gateSeconds: 0.5, cutoffScale: 1.06 });
    // Raising the cutoff lets more harmonic energy through → higher peak (and it changes the audio).
    expect(Array.from(bright)).not.toEqual(Array.from(dark));
    expect(peak(bright)).toBeGreaterThanOrEqual(peak(dark) * 0.999);
  });

  it("autoCurves cutoff ramp closes the filter (late HF energy < early)", () => {
    // A cutoff auto that starts bright (6000 Hz) then ramps low (300 Hz) over the note. The
    // per-sample filter retune should darken the tone, so the diff-RMS HF proxy in a late window
    // falls well below an early window.
    const spec: InstrumentSpec = { voice: "synth", wave: "sawtooth", resonance: 1 };
    const curve = new ParamCurve(6000).setValueAtTime(6000, 0).linearRampToValueAtTime(300, 1.0);
    const buf = renderSynth(spec, 110, 1, { gateSeconds: 1.0, autoCurves: [{ param: "cutoff", curve }] });
    const early = diffRms(buf, 0.0, 0.1);  // cutoff ≈ 6000 Hz → bright
    const late = diffRms(buf, 0.85, 0.95); // cutoff ≈ 300 Hz → dark
    expect(late).toBeLessThan(early);
  });
});

describe("makeVoice", () => {
  it("renders a kick that is non-silent", () => {
    expect(peak(renderWhole({ voice: "kick" }).master)).toBeGreaterThan(0.1);
  });

  it("renders a synth note with a delay send and returns null without a freq", () => {
    const spec: InstrumentSpec = { voice: "synth", wave: "sawtooth", delaySend: 0.5 };
    const { master, send } = renderWhole(spec, 220);
    expect(peak(master)).toBeGreaterThan(0.01);
    expect(peak(send)).toBeGreaterThan(0.01);
    expect(makeVoice(spec, SR, getSample({}), noise)).toBeNull(); // synth, no freq
  });

  it("plays a named sample and is null for a missing one", () => {
    const sample = new Float32Array(100).fill(0.5);
    const { master } = renderWhole({ voice: "sample", sample: "snare" }, undefined, { snare: sample });
    // center pan: panL = cos(π/4) = √2/2
    expect(master[0]).toBeCloseTo(0.5 * Math.cos(Math.PI / 4), 6);
    expect(makeVoice({ voice: "sample", sample: "nope" }, SR, getSample({}), noise)).toBeNull();
  });

  it("renders identically whole vs in 128-sample chunks (kick, synth, hat, clap, sample)", () => {
    const sample = new Float32Array(5000).map((_, i) => Math.sin(i * 0.1));
    const cases: [InstrumentSpec, number | undefined, Record<string, Float32Array>][] = [
      [{ voice: "kick" }, undefined, {}],
      [{ voice: "synth", wave: "square", cutoff: 1200, resonance: 4, delaySend: 0.3 }, 330, {}],
      [{ voice: "hat" }, undefined, {}],
      [{ voice: "clap" }, undefined, {}],
      [{ voice: "sample", sample: "s" }, undefined, { s: sample }],
    ];
    for (const [spec, freq, samples] of cases) {
      const w = renderWhole(spec, freq, samples);
      const c = renderChunked(spec, freq, samples);
      expect(Array.from(c.master)).toEqual(Array.from(w.master));
      expect(Array.from(c.send)).toEqual(Array.from(w.send));
    }
  });

  it("renders identically whole vs chunked when started at a non-zero offset", () => {
    const L = Math.ceil(2 * SR);
    const START = 777;
    const spec: InstrumentSpec = { voice: "synth", wave: "sawtooth", cutoff: 1500, delaySend: 0.4 };
    const whole = { master: new Float32Array(L), outR: new Float32Array(L), send: new Float32Array(L) };
    const vw = makeVoice(spec, SR, getSample({}), noise, 196);
    if (vw) vw.render(whole.master, whole.outR, whole.send, new Float32Array(L), START, L - START);
    const chunked = { master: new Float32Array(L), outR: new Float32Array(L), send: new Float32Array(L) };
    const vc = makeVoice(spec, SR, getSample({}), noise, 196);
    if (vc) { let off = START; while (off < L && vc.render(chunked.master, chunked.outR, chunked.send, new Float32Array(L), off, Math.min(128, L - off))) off += 128; }
    expect(Array.from(chunked.master)).toEqual(Array.from(whole.master));
    expect(Array.from(chunked.send)).toEqual(Array.from(whole.send));
  });
});

describe("delayedVoice", () => {
  // A fake inner voice that records each (offset, count) it is delegated, and "finishes" after
  // a fixed number of samples have been delegated to it.
  function fakeVoice(lifeSamples: number) {
    const calls: [number, number][] = [];
    let consumed = 0;
    const voice: Voice = {
      render(_L, _R, _s, _r, offset, count) {
        calls.push([offset, count]);
        consumed += count;
        return consumed < lifeSamples;
      },
    };
    return { voice, calls };
  }
  const L = new Float32Array(1), R = new Float32Array(1), S = new Float32Array(1), V = new Float32Array(1);

  it("renders silence (no delegation) while delaying, returning true", () => {
    const { voice, calls } = fakeVoice(1000);
    const d = delayedVoice(voice, 300);
    expect(d.render(L, R, S, V, 0, 128)).toBe(true); // 128 < 300
    expect(d.render(L, R, S, V, 128, 128)).toBe(true); // 256 < 300
    expect(calls).toEqual([]); // inner never touched yet
  });

  it("delegates the tail with adjusted offset/count when the delay ends mid-range", () => {
    const { voice, calls } = fakeVoice(10_000);
    const d = delayedVoice(voice, 300);
    d.render(L, R, S, V, 0, 128);   // 0..128 silent
    d.render(L, R, S, V, 128, 128); // 128..256 silent
    d.render(L, R, S, V, 256, 128); // 256..384: delay (300) ends at 44 into this range
    // remaining was 300 - 256 = 44, so it skips 44 and delegates offset 256+44=300, count 128-44=84
    expect(calls).toEqual([[300, 84]]);
  });

  it("delegates the whole range once the delay has fully elapsed", () => {
    const { voice, calls } = fakeVoice(10_000);
    const d = delayedVoice(voice, 256); // exactly two blocks
    d.render(L, R, S, V, 0, 128);
    d.render(L, R, S, V, 128, 128);
    d.render(L, R, S, V, 256, 128); // remaining 0 → full delegation
    expect(calls).toEqual([[256, 128]]);
  });

  it("returns inner's finished signal once inner is done", () => {
    const { voice, calls } = fakeVoice(70); // finishes after 70 delegated samples
    const d = delayedVoice(voice, 50);
    // skip 50, delegate [50,78]; inner consumes 78 >= 70 → finished, returns false.
    expect(d.render(L, R, S, V, 0, 128)).toBe(false);
    expect(calls).toEqual([[50, 78]]);
  });

  it("delays exactly delaySamples across uneven block sizes", () => {
    const { voice, calls } = fakeVoice(10_000);
    const d = delayedVoice(voice, 100);
    d.render(L, R, S, V, 0, 40); // remaining 60
    d.render(L, R, S, V, 40, 40); // remaining 20
    d.render(L, R, S, V, 80, 40); // ends 20 in → delegate [100, 20]
    expect(calls).toEqual([[100, 20]]);
  });

  it("a zero delay delegates immediately", () => {
    const { voice, calls } = fakeVoice(10_000);
    const d = delayedVoice(voice, 0);
    d.render(L, R, S, V, 5, 128);
    expect(calls).toEqual([[5, 128]]);
  });
});

// ---- Phase 5 synthesis expansion --------------------------------------------------------------

// RMS over a [t0,t1] window (defaults to whole buffer).
function rms(buf: Float32Array, t0 = 0, t1 = buf.length / SR): number {
  const i0 = Math.floor(t0 * SR), i1 = Math.min(Math.ceil(t1 * SR), buf.length);
  let acc = 0;
  for (let i = i0; i < i1; i++) acc += buf[i] * buf[i];
  return Math.sqrt(acc / Math.max(1, i1 - i0));
}
// Normalized cross-correlation of two equal-length signals over [t0,t1].
function correlation(a: Float32Array, b: Float32Array, t0 = 0, t1 = 1): number {
  const i0 = Math.floor(t0 * SR), i1 = Math.ceil(t1 * SR);
  let dot = 0, na = 0, nb = 0;
  for (let i = i0; i < i1; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}
// High-band proxy: RMS of consecutive-sample differences over [t0,t1].
function diffRms(buf: Float32Array, t0: number, t1: number): number {
  const i0 = Math.floor(t0 * SR), i1 = Math.min(Math.ceil(t1 * SR), buf.length);
  let acc = 0;
  for (let i = i0 + 1; i < i1; i++) { const d = buf[i] - buf[i - 1]; acc += d * d; }
  return Math.sqrt(acc / Math.max(1, i1 - i0 - 1));
}
const peakAbs = (b: Float32Array, t0 = 0, t1 = b.length / SR) => {
  const i0 = Math.floor(t0 * SR), i1 = Math.min(Math.ceil(t1 * SR), b.length);
  let m = 0; for (let i = i0; i < i1; i++) m = Math.max(m, Math.abs(b[i])); return m;
};

describe("makeVoice — Phase 5 synth params", () => {
  const baseGate = { gateSeconds: 1.0 };

  it("unison widens the sound (decorrelated from single osc, RMS within 2×)", () => {
    const single = renderSynth({ voice: "synth", wave: "sawtooth", cutoff: 4000, sustain: 1 }, 220, 1, baseGate);
    const uni = renderSynth({ voice: "synth", wave: "sawtooth", cutoff: 4000, sustain: 1, unison: 5, detune: 18 }, 220, 1, baseGate);
    expect(correlation(single, uni, 0.1, 0.9)).toBeLessThan(0.99);
    const rSingle = rms(single, 0.1, 0.9), rUni = rms(uni, 0.1, 0.9);
    expect(rUni).toBeGreaterThan(rSingle / 2);
    expect(rUni).toBeLessThan(rSingle * 2);
  });

  it("sub adds low-band energy (one-pole LP of with-sub ≫ no-sub)", () => {
    // A one-pole LP (cutoff ~ fundamental/2) keeps the sub octave and rejects the fundamental,
    // so sub:1 leaves far more low-band energy than sub:0.
    const lowBand = (buf: Float32Array): number => {
      // one-pole at ~150 Hz: alpha = dt/(rc+dt), rc = 1/(2π·150).
      const rc = 1 / (2 * Math.PI * 150), dt = 1 / SR, alpha = dt / (rc + dt);
      let y = 0; const out = new Float32Array(buf.length);
      for (let i = 0; i < buf.length; i++) { y += alpha * (buf[i] - y); out[i] = y; }
      return rms(out, 0.1, 0.9);
    };
    const noSub = renderSynth({ voice: "synth", wave: "sine", cutoff: 8000, sustain: 1, sub: 0 }, 440, 1, baseGate);
    const withSub = renderSynth({ voice: "synth", wave: "sine", cutoff: 8000, sustain: 1, sub: 1 }, 440, 1, baseGate);
    expect(lowBand(withSub)).toBeGreaterThan(lowBand(noSub) * 2);
  });

  it("fm changes the spectrum (decorrelated from no-fm)", () => {
    const clean = renderSynth({ voice: "synth", wave: "sine", cutoff: 8000, sustain: 1, fm: 0 }, 330, 1, baseGate);
    const fm = renderSynth({ voice: "synth", wave: "sine", cutoff: 8000, sustain: 1, fm: 0.5 }, 330, 1, baseGate);
    expect(correlation(clean, fm, 0.1, 0.9)).toBeLessThan(0.99);
  });

  it("hp removes low-frequency energy (RMS far below lowpass)", () => {
    const lp = renderSynth({ voice: "synth", wave: "sawtooth", cutoff: 8000, sustain: 1 }, 110, 1, baseGate);
    const hp = renderSynth({ voice: "synth", wave: "sawtooth", sustain: 1, hp: 2000 }, 110, 1, baseGate);
    expect(rms(lp, 0.1, 0.9)).toBeGreaterThan(rms(hp, 0.1, 0.9) * 4);
  });

  it("bp selects the band (110 Hz passes bp 110 ≫ bp 4000)", () => {
    const near = renderSynth({ voice: "synth", wave: "sawtooth", sustain: 1, bp: 110, resonance: 4 }, 110, 1, baseGate);
    const far = renderSynth({ voice: "synth", wave: "sawtooth", sustain: 1, bp: 4000, resonance: 4 }, 110, 1, baseGate);
    expect(rms(near, 0.1, 0.9)).toBeGreaterThan(rms(far, 0.1, 0.9) * 2);
  });

  it("wobble modulates brightness over time (windowed HF energy varies ≥1.5×)", () => {
    // Low cutoff + high resonance makes the LFO sweep a wide brightness range. The diff-RMS
    // proxy (a crude HF-energy estimate) then swings strongly across the 1 s of playback.
    const buf = renderSynth({ voice: "synth", wave: "sawtooth", cutoff: 500, resonance: 10, sustain: 1, wobble: 4 }, 110, 1, baseGate);
    const windows: number[] = [];
    for (let w = 0; w < 8; w++) windows.push(diffRms(buf, w * 0.125, (w + 1) * 0.125));
    const max = Math.max(...windows), min = Math.min(...windows);
    expect(max).toBeGreaterThan(min * 1.5);
  });

  it("drive flattens peaks (crest factor decreases)", () => {
    const clean = renderSynth({ voice: "synth", wave: "sine", cutoff: 8000, sustain: 1, drive: 0 }, 220, 1, baseGate);
    const driven = renderSynth({ voice: "synth", wave: "sine", cutoff: 8000, sustain: 1, drive: 1 }, 220, 1, baseGate);
    const crestClean = peakAbs(clean, 0.1, 0.9) / rms(clean, 0.1, 0.9);
    const crestDriven = peakAbs(driven, 0.1, 0.9) / rms(driven, 0.1, 0.9);
    expect(crestDriven).toBeLessThan(crestClean);
  });

  it("crush quantizes (distinct mid-sustain values ≤ 2^bits·3)", () => {
    // attack 0, sustain 1: a steady envelope plateau, so values = quant·const → few distinct.
    const buf = renderSynth(
      { voice: "synth", wave: "sawtooth", cutoff: 8000, attack: 0, decay: 0, sustain: 1, crush: 4 },
      110, 1, baseGate,
    );
    const seen = new Set<number>();
    const i0 = Math.floor(0.4 * SR), i1 = Math.floor(0.45 * SR);
    for (let i = i0; i < i1; i++) seen.add(Math.round(buf[i] * 1e6));
    expect(seen.size).toBeLessThanOrEqual(Math.pow(2, 4) * 3);
  });

  it("chorus changes the signal (decorrelated, RMS sane)", () => {
    const dry = renderSynth({ voice: "synth", wave: "triangle", cutoff: 4000, sustain: 1, chorus: 0 }, 330, 1, baseGate);
    const wet = renderSynth({ voice: "synth", wave: "triangle", cutoff: 4000, sustain: 1, chorus: 1 }, 330, 1, baseGate);
    expect(correlation(dry, wet, 0.1, 0.9)).toBeLessThan(0.995);
    expect(rms(wet, 0.1, 0.9)).toBeGreaterThan(rms(dry, 0.1, 0.9) * 0.5);
    expect(rms(wet, 0.1, 0.9)).toBeLessThan(rms(dry, 0.1, 0.9) * 2);
  });

  it("hpf series high-pass thins the output (RMS drops vs none)", () => {
    const full = renderSynth({ voice: "synth", wave: "sawtooth", cutoff: 8000, sustain: 1 }, 110, 1, baseGate);
    const thin = renderSynth({ voice: "synth", wave: "sawtooth", cutoff: 8000, sustain: 1, hpf: 3000 }, 110, 1, baseGate);
    expect(rms(thin, 0.1, 0.9)).toBeLessThan(rms(full, 0.1, 0.9));
  });
});

describe("makeVoice — Phase 5 sample params", () => {
  // A known ascending ramp [0, 1) of length N.
  function ramp(N: number): Float32Array {
    const b = new Float32Array(N);
    for (let i = 0; i < N; i++) b[i] = i / N;
    return b;
  }
  function renderSample(spec: InstrumentSpec, buf: Float32Array, frames = 64): Float32Array {
    const L = 4096;
    const outL = new Float32Array(L), outR = new Float32Array(L), s = new Float32Array(L), r = new Float32Array(L);
    const v = makeVoice(spec, SR, (n) => (n === "ramp" ? buf : undefined), noise, undefined)!;
    v.render(outL, outR, s, r, 0, frames);
    return outL;
  }
  // center pan halves each channel by cos(π/4).
  const PAN = Math.cos(Math.PI / 4);

  it("speed 2 reads every other sample", () => {
    const buf = ramp(1000);
    const out = renderSample({ voice: "sample", sample: "ramp", speed: 2 }, buf, 10);
    // out[k] ≈ buf[2k]·panL.
    for (let k = 0; k < 5; k++) {
      expect(out[k] / PAN).toBeCloseTo(buf[2 * k], 5);
    }
  });

  it("start 0.5 begins midway", () => {
    const buf = ramp(1000);
    const out = renderSample({ voice: "sample", sample: "ramp", start: 0.5 }, buf, 4);
    const mid = 0.5 * (buf.length - 1);
    expect(out[0] / PAN).toBeCloseTo(buf[Math.round(mid)], 3);
  });

  it("reverse plays the descending ramp (starts near the end, decreasing)", () => {
    const buf = ramp(1000);
    const out = renderSample({ voice: "sample", sample: "ramp", reverse: 1 }, buf, 10);
    // reverse + start 0 ⇒ begins at (1-0)·(len-1) = len-1 (the max value), walks down.
    expect(out[0] / PAN).toBeCloseTo(buf[buf.length - 1], 5);
    expect(out[1] / PAN).toBeCloseTo(buf[buf.length - 2], 5);
    expect(out[0]).toBeGreaterThan(out[1]);
    expect(out[1]).toBeGreaterThan(out[2]);
  });

  it("reverse + speed walks down by speed steps", () => {
    const buf = ramp(1000);
    const out = renderSample({ voice: "sample", sample: "ramp", reverse: 1, speed: 2 }, buf, 5);
    expect(out[0] / PAN).toBeCloseTo(buf[buf.length - 1], 5);
    expect(out[1] / PAN).toBeCloseTo(buf[buf.length - 3], 5);
  });

  it("forward playback ends when position walks past the end", () => {
    const buf = ramp(20);
    const L = 4096;
    const outL = new Float32Array(L), outR = new Float32Array(L), s = new Float32Array(L), r = new Float32Array(L);
    const v = makeVoice({ voice: "sample", sample: "ramp", speed: 4 }, SR, (n) => (n === "ramp" ? buf : undefined), noise, undefined)!;
    // 20 samples at speed 4 ⇒ ~5 output samples before the position passes len-1.
    let alive = true, calls = 0;
    while (alive && calls < 100) { alive = v.render(outL, outR, s, r, calls * 8, 8); calls++; }
    expect(alive).toBe(false);
  });
});

describe("renderSongToSamples — Phase 5 preset smoke", () => {
  for (const preset of ["supersaw", "wobblebass", "epiano", "choir"]) {
    it(`renders ${preset} non-silent with no NaN`, () => {
      const src = `bpm 120\nsteps 4\nscale C major\ninst lead = preset ${preset}\nlead 1 . . .\n`;
      const { ir, errors } = parseTrack(src);
      expect(errors).toEqual([]);
      const [L, R] = renderSongToSamples(ir!, { sampleRate: SR, tailSeconds: 0.5 });
      let peak = 0, nan = false;
      for (let i = 0; i < L.length; i++) {
        if (Number.isNaN(L[i]) || Number.isNaN(R[i])) nan = true;
        peak = Math.max(peak, Math.abs(L[i]));
      }
      expect(nan).toBe(false);
      expect(peak).toBeGreaterThan(0.001);
    });
  }
});

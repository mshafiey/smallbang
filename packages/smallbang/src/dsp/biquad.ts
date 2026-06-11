// RBJ-cookbook biquad (the same formulas the Web Audio BiquadFilter spec defines),
// transposed direct form II. Coefficients are normally static (our filters use fixed
// cutoff/Q); `setFrequency` lets a wobble LFO retune the cutoff in place, keeping the
// filter state (z1/z2) so the stream stays continuous.
export type BiquadType = "lowpass" | "highpass" | "bandpass";

export interface Biquad {
  process(x: number): number;
  // Recompute coefficients for a new cutoff (same type/Q/sampleRate). Cheap-ish (a few
  // trig calls); callers that drive this per-sample should block-quantize the updates.
  setFrequency(freq: number): void;
}

export function makeBiquad(type: BiquadType, freq: number, q: number, sampleRate: number): Biquad {
  // Normalized coefficients, recomputed whenever the cutoff changes.
  let nb0 = 0, nb1 = 0, nb2 = 0, na1 = 0, na2 = 0;

  function recompute(f: number): void {
    const w0 = (2 * Math.PI * f) / sampleRate;
    const cos = Math.cos(w0);
    const sin = Math.sin(w0);
    const alpha = sin / (2 * Math.max(q, 1e-4));

    let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
    if (type === "lowpass") {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
    } else if (type === "highpass") {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
    } else {
      // bandpass (constant 0 dB peak gain) — matches Web Audio's "bandpass"
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
    }
    nb0 = b0 / a0; nb1 = b1 / a0; nb2 = b2 / a0; na1 = a1 / a0; na2 = a2 / a0;
  }
  recompute(freq);

  let z1 = 0, z2 = 0; // transposed direct form II state
  return {
    process(x: number): number {
      const y = nb0 * x + z1;
      z1 = nb1 * x - na1 * y + z2;
      z2 = nb2 * x - na2 * y;
      return y;
    },
    setFrequency(f: number): void {
      recompute(f);
    },
  };
}

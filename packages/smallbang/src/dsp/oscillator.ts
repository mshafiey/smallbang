import type { Wave } from "../ir/types";

// PolyBLEP residual removes the aliasing at a waveform's discontinuities.
function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

export interface Oscillator {
  next(freq: number): number;
}

// One waveform sample for a given phase in [0,1). `dt` (phase increment per sample) feeds
// the PolyBLEP residual. Shared by makeOscillator and the unison/FM stack in voices.ts so the
// per-partial waveform math stays identical to the single-osc path.
export function waveValue(wave: Wave, phase: number, dt: number): number {
  if (wave === "sine") {
    return Math.sin(2 * Math.PI * phase);
  } else if (wave === "sawtooth") {
    return 2 * phase - 1 - polyBlep(phase, dt);
  } else if (wave === "square") {
    const naive = phase < 0.5 ? 1 : -1;
    return naive + polyBlep(phase, dt) - polyBlep((phase + 0.5) % 1, dt);
  }
  // triangle
  return 2 * Math.abs(2 * phase - 1) - 1;
}

// Phase-accumulating oscillator. Sine is exact; sawtooth/square are PolyBLEP
// band-limited; triangle is a bounded naive form (negligible aliasing).
export function makeOscillator(wave: Wave, sampleRate: number): Oscillator {
  let phase = 0; // [0, 1)
  return {
    next(freq: number): number {
      const dt = freq / sampleRate;
      const out = waveValue(wave, phase, dt);
      phase += dt;
      if (phase >= 1) phase -= 1;
      return out;
    },
  };
}

// Gentle master soft-limiter. Identity below THRESHOLD; above it a tanh knee that is
// continuous at the threshold and asymptotes to +/-1, so loud sums round off instead of
// hard-clipping. Shared by the offline renderer and the live worklet.
const THRESHOLD = 0.8;
// tanh(x) rounds to exactly 1.0 in float64 around x >= ~20, which would let very loud sums
// reach the ceiling. Cap the knee argument so the output stays strictly inside (-1, 1).
const MAX_OVER = 5;

export function softLimit(x: number): number {
  const a = Math.abs(x);
  if (a <= THRESHOLD) return x;
  const over = Math.min((a - THRESHOLD) / (1 - THRESHOLD), MAX_OVER);
  const shaped = THRESHOLD + (1 - THRESHOLD) * Math.tanh(over);
  return x < 0 ? -shaped : shaped;
}

// Calibrated so a full mix renders at the same RMS as the original Web Audio engine
// (~-1.7 dB). Brightness already matched; this only trims level. Applied before the limiter,
// so the mix also hits the limiter slightly less hard. Calibrated in 2026-06-10-loudness-trim
// against examples/demo-web.wav (lands the demo render within ~0.5% RMS of the reference).
export const OUTPUT_TRIM = 0.824;

// Master output stage shared by the offline renderer and the live worklet: trim, then limit.
export function applyMaster(x: number, master: number): number {
  return softLimit(x * master * OUTPUT_TRIM);
}

// Project master stage shared by the offline project renderer and the live multi-track worklet:
// soft-limit the summed mix, scale to the dB ceiling, and hard-clamp as a backstop. NOTE: unlike
// applyMaster this does NOT re-apply OUTPUT_TRIM — each layer already had applyMaster inside its
// own render, so trimming again would double-attenuate note layers.
export function projectMasterSample(x: number, ceiling: number): number {
  return Math.max(-ceiling, Math.min(ceiling, softLimit(x) * ceiling));
}

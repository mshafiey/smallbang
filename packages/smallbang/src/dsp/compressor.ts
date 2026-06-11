// Lean feed-forward master compressor, shared by the offline renderer and the live worklet.
// Stateful (envelope follower persists across blocks); one instance per render/song.
//
// Topology: an envelope follower tracks max(|L|,|R|) with separate attack/release one-pole
// smoothing. When the envelope rises above the threshold, a 4:1 static curve computes the
// target output level for that level and the resulting gain is applied to BOTH channels (so the
// stereo image is preserved). Placed AFTER the delay/reverb are summed into the mix and BEFORE
// the master soft-limit.
//
// `compress` (c, 0..1) sets the threshold = 1 − 0.6·c. c = 0 → bypass: process() must be a no-op
// that leaves the mix byte-identical to the pre-Phase-6 path (the caller skips it entirely).
const RATIO = 4;            // 4:1 above threshold
const ATTACK_SEC = 0.005;   // 5 ms
const RELEASE_SEC = 0.120;  // 120 ms

export class Compressor {
  private env = 0;
  private readonly threshold: number;
  private readonly attackCoef: number;
  private readonly releaseCoef: number;
  readonly bypass: boolean;

  constructor(sampleRate: number, compress: number) {
    const c = Math.min(1, Math.max(0, compress));
    this.bypass = c <= 0;
    this.threshold = 1 - 0.6 * c;
    // One-pole smoothing coefficients: env += (target − env) · coef.
    this.attackCoef = 1 - Math.exp(-1 / (ATTACK_SEC * sampleRate));
    this.releaseCoef = 1 - Math.exp(-1 / (RELEASE_SEC * sampleRate));
  }

  // Per-sample gain for an input peak level (envelope value). 1.0 below threshold; above it the
  // output is compressed 4:1, so gain = targetOut / level.
  private gainFor(level: number): number {
    if (level <= this.threshold || level <= 0) return 1;
    const over = level - this.threshold;
    const targetOut = this.threshold + over / RATIO;
    return targetOut / level;
  }

  // Compress one block in place over [offset, offset+count). No-op when bypassed.
  processBlock(L: Float32Array, R: Float32Array, offset: number, count: number): void {
    if (this.bypass) return;
    for (let i = 0; i < count; i++) {
      const idx = offset + i;
      const l = L[idx], r = R[idx];
      const peak = Math.max(Math.abs(l), Math.abs(r));
      // Envelope follower: fast attack when the peak rises, slow release when it falls.
      const coef = peak > this.env ? this.attackCoef : this.releaseCoef;
      this.env += (peak - this.env) * coef;
      const g = this.gainFor(this.env);
      L[idx] = l * g;
      R[idx] = r * g;
    }
  }
}

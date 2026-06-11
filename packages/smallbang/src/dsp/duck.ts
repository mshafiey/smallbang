// Shared sidechain duck follower g(t): jumps to 1 at each kick onset, decays exponentially with
// τ = 120 ms (g *= exp(-1/(τ·sr)) per sample). A voice with `duck` amount d scales its output by
// (1 − d·g(t)) per sample. Deterministic; identical math in both render paths.
//
// Two usages:
//  - OFFLINE: register every kick onset sample, then `precompute(total)` builds a Float32Array of
//    g for the whole render. Voices receive a `duckGain(absSampleIndex)` closure that reads it.
//  - WORKLET: keep a running scalar g, advanced per block (`advanceBlock`) and bumped to 1 at any
//    kick onset within the block (`bumpAt`). The block closure computes g at an absolute sample
//    from the block-start value, so voices rendering mid-block see the correct decay.
const TAU_SEC = 0.12;

export class DuckFollower {
  private readonly decay: number; // per-sample multiplier exp(-1/(τ·sr))
  private onsets: number[] = [];  // absolute kick onset samples (offline precompute)

  constructor(sampleRate: number) {
    this.decay = Math.exp(-1 / (TAU_SEC * sampleRate));
  }

  // --- Offline ---

  // Register a kick onset at absolute sample `s`.
  addOnset(s: number): void {
    this.onsets.push(s);
  }

  // Build g(t) for samples [0, total). g jumps to 1 at each registered onset and decays by
  // `decay` every sample. Overlapping kicks re-trigger to 1 (max with the decaying tail).
  precompute(total: number): Float32Array {
    const env = new Float32Array(total);
    if (this.onsets.length === 0) return env;
    const onsets = [...this.onsets].sort((a, b) => a - b);
    let oi = 0;
    let g = 0;
    for (let i = 0; i < total; i++) {
      while (oi < onsets.length && onsets[oi] === i) { g = 1; oi++; }
      env[i] = g;
      g *= this.decay;
    }
    return env;
  }

  // --- Worklet (running scalar) ---
  // The worklet renders block by block; g must persist across blocks. The per-block flow is:
  //   1. Read g at block start (gStart()).
  //   2. As voices render at in-block sample k (0-based), the processor's duck closure computes
  //      g(k) = max(gStart·decay^k, decay^(k−onsetK)) over each in-block kick onset ≤ k.
  //   3. After the block, register in-block kicks via bumpAt() then advanceBlock(count) to roll g
  //      forward so the next block starts from the correct value.
  private g = 0;
  private blockKicks: number[] = []; // in-block kick onset offsets (0-based) for the current block

  // Register a kick onset at in-block offset `k` for the current block (worklet).
  bumpAt(k: number): void {
    this.blockKicks.push(k);
  }

  gStart(): number {
    return this.g;
  }

  decayPerSample(): number {
    return this.decay;
  }

  // Roll g forward `count` samples, applying any registered in-block kicks, then clear them.
  advanceBlock(count: number): void {
    const kicks = this.blockKicks;
    let g = this.g;
    for (let k = 0; k < count; k++) {
      // A kick at offset k sets g to 1 at that sample.
      for (let j = 0; j < kicks.length; j++) if (kicks[j] === k) g = 1;
      g *= this.decay;
    }
    this.g = g;
    this.blockKicks = [];
  }
}

// Build a per-voice duck gain closure for the OFFLINE path from a precomputed env. Returns
// undefined when amt <= 0 (so voices keep the untouched plain path).
export function offlineDuckGain(env: Float32Array, amt: number): ((abs: number) => number) | undefined {
  const a = Math.min(1, Math.max(0, amt));
  if (a <= 0) return undefined;
  return (abs: number) => {
    const g = abs >= 0 && abs < env.length ? env[abs] : 0;
    return 1 - a * g;
  };
}

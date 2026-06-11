// Feedback delay matching the live graph's "delay -> feedback -> delay, delay -> wet" topology.
// Stateful: one instance is driven block-by-block (worklet) or over a whole buffer (offline).
// processBlock ADDS the wet (delayed) signal into out[offset..]; callers pre-fill out with dry.
export interface DelayOptions {
  time?: number;     // seconds (default 0.3)
  feedback?: number; // 0..1   (default 0.3)
  wet?: number;      // wet gain (default 0.5)
}

export class DelayLine {
  private line: Float32Array;
  private pos = 0;
  private feedback: number;
  private wet: number;

  constructor(sampleRate: number, opts: DelayOptions = {}) {
    this.feedback = opts.feedback ?? 0.3;
    this.wet = opts.wet ?? 0.5;
    this.line = new Float32Array(Math.max(1, Math.round((opts.time ?? 0.3) * sampleRate)));
  }

  processBlock(send: Float32Array, out: Float32Array, offset: number, count: number): void {
    const line = this.line;
    const len = line.length;
    for (let i = 0; i < count; i++) {
      const idx = offset + i;
      const delayed = line[this.pos];
      out[idx] += this.wet * delayed;
      line[this.pos] = send[idx] + this.feedback * delayed;
      this.pos = (this.pos + 1) % len;
    }
  }

  reset(): void {
    this.line.fill(0);
    this.pos = 0;
  }
}

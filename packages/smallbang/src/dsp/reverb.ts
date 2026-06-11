// Schroeder-style stereo reverb: 4 parallel feedback comb filters (per channel) + 2 series
// all-pass filters. Mono send in, stereo (L/R) out. Pure Float32Array — no browser deps.
// L/R use slightly different comb lengths for natural stereo spread.

const STEREO_SPREAD = 23; // extra samples on R combs

// Comb delay lengths at 44.1 kHz (Freeverb defaults). Scaled proportionally for other rates.
const BASE_COMBS_L = [1116, 1188, 1277, 1356];
const BASE_ALLPASS = [556, 441];

// Defaults (used when an FX config omits the matching key). Exported so both render paths and
// tests can reference the canonical values.
export const ROOM = 0.84;     // comb feedback (larger = longer reverb)
export const DAMPING = 0.2;   // high-frequency roll-off in comb feedback loop
export const WET = 0.35;      // wet output gain

class CombFilter {
  private buf: Float32Array;
  private pos = 0;
  private store = 0;

  constructor(size: number, private feedback: number, private damping: number) {
    this.buf = new Float32Array(size);
  }

  process(input: number): number {
    const out = this.buf[this.pos];
    this.store = out * (1 - this.damping) + this.store * this.damping;
    this.buf[this.pos] = input + this.store * this.feedback;
    if (++this.pos >= this.buf.length) this.pos = 0;
    return out;
  }

  clear(): void { this.buf.fill(0); this.store = 0; this.pos = 0; }
}

class AllPassFilter {
  private buf: Float32Array;
  private pos = 0;

  constructor(size: number, private feedback = 0.5) {
    this.buf = new Float32Array(size);
  }

  process(input: number): number {
    const bufOut = this.buf[this.pos];
    const out = -input + bufOut;
    this.buf[this.pos] = input + bufOut * this.feedback;
    if (++this.pos >= this.buf.length) this.pos = 0;
    return out;
  }

  clear(): void { this.buf.fill(0); this.pos = 0; }
}

export interface ReverbOptions {
  room?: number; // comb feedback 0..1 (default ROOM)
  damp?: number; // damping     0..1 (default DAMPING)
  wet?: number;  // wet gain    0..1 (default WET)
}

export class Reverb {
  private combsL: CombFilter[];
  private combsR: CombFilter[];
  private ap: AllPassFilter[];
  private wet: number;

  constructor(sampleRate: number, opts: ReverbOptions = {}) {
    const room = opts.room ?? ROOM;
    const damp = opts.damp ?? DAMPING;
    this.wet = opts.wet ?? WET;
    const scale = sampleRate / 44100;
    this.combsL = BASE_COMBS_L.map((d) => new CombFilter(Math.round(d * scale), room, damp));
    this.combsR = BASE_COMBS_L.map((d) => new CombFilter(Math.round((d + STEREO_SPREAD) * scale), room, damp));
    this.ap = BASE_ALLPASS.map((d) => new AllPassFilter(Math.round(d * scale)));
  }

  // Adds wet reverb signal into outL and outR (does not zero them first).
  processBlock(send: Float32Array, outL: Float32Array, outR: Float32Array, offset: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const inp = send[offset + i];
      let sumL = 0, sumR = 0;
      for (const c of this.combsL) sumL += c.process(inp);
      for (const c of this.combsR) sumR += c.process(inp);
      let l = sumL, r = sumR;
      for (const ap of this.ap) { l = ap.process(l); r = ap.process(r); }
      outL[offset + i] += l * this.wet;
      outR[offset + i] += r * this.wet;
    }
  }

  reset(): void {
    for (const c of [...this.combsL, ...this.combsR]) c.clear();
    for (const ap of this.ap) ap.clear();
  }
}

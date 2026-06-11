// Pure-TS port of scripts/gen-samples.mjs. Generates the four built-in 808 one-shots
// in memory (no files), deterministically (seeded noise). Names match src/sounds/samples.ts.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function render(sampleRate: number, dur: number, fn: (t: number, noise: number) => number, seed: number): Float32Array {
  const n = Math.floor(sampleRate * dur);
  const rng = mulberry32(seed);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = fn(i / sampleRate, rng() * 2 - 1);
  return a;
}

export function generateDrums(sampleRate: number): Record<string, Float32Array> {
  const kick = render(sampleRate, 0.35, (t) => {
    const f = 120 * Math.pow(50 / 120, t / 0.1);
    return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 18);
  }, 1);

  const snare = render(sampleRate, 0.2, (t, noise) => {
    const env = Math.exp(-t * 22);
    const tone = Math.sin(2 * Math.PI * 180 * t);
    return (noise * 0.7 + tone * 0.3) * env;
  }, 2);

  const hat = render(sampleRate, 0.05, (t, noise) => noise * Math.exp(-t * 120) * 0.6, 3);

  const clap = render(sampleRate, 0.18, (t, noise) => {
    const reps = [0, 0.015, 0.03];
    let amp = 0;
    for (const r of reps) if (t >= r) amp = Math.exp(-(t - r) * 40);
    return noise * amp * 0.7;
  }, 4);

  return { "808kick": kick, "808snare": snare, "808hat": hat, "808clap": clap };
}

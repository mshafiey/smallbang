// Deterministic white noise. A seeded PRNG (mulberry32) replaces Math.random so renders
// are byte-reproducible — the one intentional divergence from the live engine.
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

export function makeNoiseBuffer(length: number, seed = 1): Float32Array {
  const rng = mulberry32(seed);
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) buf[i] = rng() * 2 - 1;
  return buf;
}

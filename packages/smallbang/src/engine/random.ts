// Deterministic per-event randomness. Hash the seed + event coordinates into a 32-bit state,
// then take one mulberry32 draw -> a value in [0, 1). Same inputs always give the same number.
export function eventRng(seed: number, ...coords: number[]): number {
  let h = (seed | 0) >>> 0;
  for (const c of coords) {
    h = (h ^ ((c | 0) >>> 0)) >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h = (h + 0x6d2b79f5) | 0;
  let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

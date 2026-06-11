// Euclidean rhythm generator (Bjorklund's algorithm). Distributes `k` hits as evenly as
// possible across `n` slots. Returns a boolean[] of length n (true = hit).
//
// Convention: the result starts with a hit on slot 0 (the canonical Bjorklund output as used
// by Toussaint's "The Euclidean Algorithm Generates Traditional Musical Rhythms"). For example
// (3,8) -> x..x..x. and (5,8) -> x.xx.xx. .
export function bjorklund(k: number, n: number): boolean[] {
  if (k <= 0) return Array.from({ length: n }, () => false);
  if (k >= n) return Array.from({ length: n }, () => true);

  // Each "bucket" is a sequence of booleans. We start with `k` buckets of [true] (the hits)
  // and `n-k` buckets of [false] (the rests), then repeatedly fold the remainder into the
  // front buckets until at most one remainder bucket is left.
  let a: boolean[][] = Array.from({ length: k }, () => [true]);
  let b: boolean[][] = Array.from({ length: n - k }, () => [false]);

  while (b.length > 1) {
    const count = Math.min(a.length, b.length);
    const merged: boolean[][] = [];
    for (let i = 0; i < count; i++) merged.push([...a[i], ...b[i]]);
    const remainder = a.length > b.length ? a.slice(count) : b.slice(count);
    a = merged;
    b = remainder;
  }

  const out: boolean[] = [];
  for (const bucket of a) out.push(...bucket);
  for (const bucket of b) out.push(...bucket);
  return out;
}

// Rotate a pattern right by `r` slots (r may be negative or exceed length; taken mod length).
export function rotateRight<T>(arr: T[], r: number): T[] {
  const n = arr.length;
  if (n === 0) return arr.slice();
  const shift = ((r % n) + n) % n;
  if (shift === 0) return arr.slice();
  return [...arr.slice(n - shift), ...arr.slice(0, n - shift)];
}

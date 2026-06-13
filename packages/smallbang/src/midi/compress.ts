// Lossless bar-repeat compression (Task 6).
//
// Grid rows in a .track file are sequences of `steps` cells per bar. When the SAME bar repeats on
// every row, repeating the cells wastes space. Instead we collapse a run of K exactly-identical
// adjacent bars into a `[name xK]` section holding ONE bar of each row, and emit an `arrange` line
// listing the sections in order. The engine's `buildTimeline` expands a section of repeat=K by
// indexing each row's bar (`p % steps`) across `K × steps` frames, reproducing the K bars exactly —
// so this is LOSSLESS in the event set (count, position, pitch, velocity).
//
// SCOPE / BOUNDS (deliberately conservative — never lossy):
//   - We collapse ONLY runs of bars that are byte-for-byte identical across EVERY grid row.
//   - A bar that does not repeat (run length 1) still becomes its own one-bar section, so the output
//     is always a clean sequence of single-bar sections + an arrange. Adjacent runs are never merged
//     unless their bars are exactly equal.
//   - Compression is applied only when there is more than one bar AND at least one run repeats
//     (length ≥ 2); otherwise the caller emits the rows as-is (no sections), keeping single-bar /
//     all-distinct songs unchanged.
//   - Ties (`_`) that cross a bar boundary are preserved verbatim inside the bar slice; because we
//     only collapse exactly-equal bars, a crossing tie appears identically in each collapsed copy,
//     and `gateLength` is bounded to the section instance, so expansion stays faithful.

/** A grid row to compress: a parseable `name` and `cells` whose length is a multiple of `steps`. */
export interface GridRow {
  name: string;
  cells: string[];
}

/** Result of compression: section blocks (as text lines) plus the arrange section order. */
export interface CompressResult {
  /** Section blocks, each `[name xN]` followed by its indented-free single-bar rows. */
  sectionLines: string[];
  /** Ordered section names for the `arrange` line. */
  arrange: string[];
}

/** Slice row `cells` into bars of `steps` cells each (assumes length is a multiple of `steps`). */
function bars(cells: string[], steps: number): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < cells.length; i += steps) out.push(cells.slice(i, i + steps));
  return out;
}

/** A stable key for the b-th bar across all rows (the tuple of every row's bar cells). */
function barKey(rows: GridRow[], steps: number, barIndex: number): string {
  return rows
    .map((r) => r.cells.slice(barIndex * steps, barIndex * steps + steps).join(" "))
    .join("");
}

/**
 * Compress grid rows into `[name xN]` sections + an arrange order. Returns `null` when compression
 * does not apply (zero/one bar, or no run repeats) — the caller should then emit rows uncompressed.
 *
 * All rows MUST share the same total length (a whole number of `steps`-length bars); the caller pads
 * them before calling. Section names are `secN`, guaranteed `\w+` and unique.
 */
export function compressBars(rows: GridRow[], steps: number): CompressResult | null {
  if (rows.length === 0) return null;
  const totalSteps = rows[0].cells.length;
  const barCount = Math.floor(totalSteps / steps);
  if (barCount < 2) return null;

  // Build the run-length encoding of adjacent identical bars (by their cross-row key).
  const runs: { start: number; length: number }[] = [];
  let runStart = 0;
  for (let b = 1; b <= barCount; b++) {
    if (b === barCount || barKey(rows, steps, b) !== barKey(rows, steps, runStart)) {
      runs.push({ start: runStart, length: b - runStart });
      runStart = b;
    }
  }

  // Only worth compressing if at least one run actually repeats.
  if (!runs.some((r) => r.length >= 2)) return null;

  const sectionLines: string[] = [];
  const arrange: string[] = [];
  runs.forEach((run, idx) => {
    const name = `sec${idx}`;
    arrange.push(name);
    sectionLines.push(run.length > 1 ? `[${name} x${run.length}]` : `[${name}]`);
    // One bar (the run's first bar) of each row that is non-empty in this bar.
    for (const r of rows) {
      const cells = r.cells.slice(run.start * steps, run.start * steps + steps);
      // Skip rows that are entirely rests in this bar (keeps sections tight, harmless to expansion).
      if (cells.every((c) => c === ".")) continue;
      sectionLines.push(`${r.name} ${cells.join(" ")}`);
    }
    sectionLines.push("");
  });

  return { sectionLines, arrange };
}

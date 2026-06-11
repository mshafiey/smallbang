import type { SongIR } from "../ir/types";

// The de-duplicated set of sample names referenced by an IR's instruments.
export function collectSampleNames(ir: SongIR): string[] {
  const names = new Set<string>();
  for (const spec of Object.values(ir.instruments)) {
    if (spec.voice === "sample" && spec.sample) names.add(spec.sample);
  }
  return [...names];
}

import type { SongIR } from "./types";

// The unique sample-pack ids a parsed song references (quoted `inst x = sample "pack"`).
// Single-clip samples (`sample 808kick`) and synth/preset instruments are not packs.
export function referencedSamplePacks(ir: SongIR): string[] {
  const packs = new Set<string>();
  for (const spec of Object.values(ir.instruments)) {
    if (spec.voice === "sample" && spec.pack) packs.add(spec.pack);
  }
  return [...packs];
}

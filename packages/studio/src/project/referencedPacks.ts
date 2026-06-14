import { parseTrack } from "smallbang";

// The sample-pack ids a .track references (quoted `inst x = sample "pack"`). Single-clip samples
// (e.g. `sample 808kick`) and synth/preset instruments are not packs. Returns unique names.
export function referencedPacks(trackText: string): string[] {
  const { ir } = parseTrack(trackText);
  if (!ir) return [];
  const packs = new Set<string>();
  for (const spec of Object.values(ir.instruments)) {
    if (spec.voice === "sample" && spec.pack) packs.add(spec.pack);
  }
  return [...packs];
}

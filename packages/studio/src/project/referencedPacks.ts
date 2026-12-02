import { parseTrack, referencedSamplePacks } from "smallbang-sound-engine";

// The sample-pack ids a .track references (quoted `inst x = sample "pack"`). Single-clip samples
// (e.g. `sample 808kick`) and synth/preset instruments are not packs. Returns unique names.
export function referencedPacks(trackText: string): string[] {
  const { ir } = parseTrack(trackText);
  return ir ? referencedSamplePacks(ir) : [];
}

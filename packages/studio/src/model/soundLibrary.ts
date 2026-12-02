import { LANGUAGE_CATALOG } from "smallbang-sound-engine";

// UI metadata for the Sound tab's browser. CATEGORIES must cover LANGUAGE_CATALOG.presets exactly
// (soundLibrary.test.ts drift-guards it), so adding an engine preset without categorizing it here
// fails the build.
export const WAVE_CARDS = ["sine", "square", "sawtooth", "triangle"] as const;

export const CATEGORIES: { name: string; presets: string[] }[] = [
  { name: "Bass", presets: ["sub", "reese", "wobblebass"] },
  { name: "Lead", presets: ["pluck", "stab", "brightlead", "supersaw"] },
  { name: "Pad", presets: ["softpad", "choir"] },
  { name: "Keys", presets: ["bell", "organ", "epiano"] },
  { name: "Drums", presets: ["kick808", "snare808", "hat808", "clap808"] },
];

// Which voice a source expression auditions with (drum presets get a hit, not a note).
export function voiceOf(sourceText: string): "synth" | "sample" {
  const t = sourceText.trim().split(/\s+/);
  const head = t[0]?.toLowerCase();
  if (head === "preset") return LANGUAGE_CATALOG.presetVoices[t[1]?.toLowerCase() ?? ""] ?? "synth";
  if (head === "sample") return "sample";
  return "synth";
}

// Wave aliases the .track language accepts; used to canonicalize a source expression for
// display comparisons (the parser's WAVES table is not exported from the package root).
const WAVE_ALIASES: Record<string, string> = { saw: "sawtooth", tri: "triangle" };
export function canonicalSource(sourceText: string): string {
  const t = sourceText.trim().toLowerCase().split(/\s+/);
  if (t.length === 1) return WAVE_ALIASES[t[0]] ?? t[0];
  return t.join(" ");
}

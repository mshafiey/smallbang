// General MIDI mapping tables for the MIDI → .track emitter.
//
// `programToPreset` maps a GM program number (0..127) to a REAL preset key from
// `src/sounds/presets.ts`. The map is coarse by design (GM has 128 patches; the engine has a
// handful of presets), so it buckets the GM families onto the closest-sounding preset and falls
// back to `DEFAULT_PRESET` for anything unmapped — every value here is a key that exists in PRESETS,
// so `inst NAME = preset X` always parses.
//
// `percussionToVoice` maps a GM channel-10 percussion note (35..81) to a drum row name. The names
// returned (`kick`/`snare`/`hat`/`clap`) are exactly the track names of the built-in `808` kit
// (KITS["808"]), so `use kit 808` declares instruments for them and the row names resolve.

import type { MidiProgram } from "./types";

// Fallback preset — a plain, always-present key in PRESETS.
export const DEFAULT_PRESET = "pluck";

// Drum kit emitted for the percussion channel (channel index 9 / MIDI channel 10). Real key in KITS.
export const DRUM_KIT = "808";

// GM program (0-based) → preset key (all keys exist in PRESETS).
const PROGRAM_TO_PRESET: Record<number, string> = {
  // Pianos / chromatic / organ (0..23)
  0: "epiano", 1: "epiano", 2: "epiano", 3: "epiano", 4: "epiano", 5: "epiano", 6: "epiano", 7: "epiano",
  8: "bell", 9: "bell", 10: "bell", 11: "bell", 12: "bell", 13: "bell", 14: "bell", 15: "bell",
  16: "organ", 17: "organ", 18: "organ", 19: "organ", 20: "organ", 21: "organ", 22: "organ", 23: "organ",
  // Guitar / bass (24..39)
  24: "pluck", 25: "pluck", 26: "pluck", 27: "pluck", 28: "pluck", 29: "stab", 30: "stab", 31: "pluck",
  32: "sub", 33: "sub", 34: "sub", 35: "sub", 36: "reese", 37: "reese", 38: "wobblebass", 39: "wobblebass",
  // Strings / ensemble (40..55)
  40: "softpad", 41: "softpad", 42: "softpad", 43: "softpad", 44: "softpad", 45: "pluck", 46: "bell", 47: "stab",
  48: "softpad", 49: "softpad", 50: "softpad", 51: "softpad", 52: "choir", 53: "choir", 54: "choir", 55: "stab",
  // Brass / reed / pipe (56..79)
  56: "brightlead", 57: "brightlead", 58: "brightlead", 59: "brightlead", 60: "brightlead", 61: "brightlead", 62: "stab", 63: "stab",
  64: "brightlead", 65: "brightlead", 66: "brightlead", 67: "brightlead", 68: "softpad", 69: "softpad", 70: "softpad", 71: "softpad",
  72: "softpad", 73: "softpad", 74: "softpad", 75: "softpad", 76: "softpad", 77: "softpad", 78: "softpad", 79: "bell",
  // Synth lead / pad (80..95)
  80: "brightlead", 81: "supersaw", 82: "brightlead", 83: "brightlead", 84: "brightlead", 85: "choir", 86: "supersaw", 87: "brightlead",
  88: "softpad", 89: "softpad", 90: "softpad", 91: "choir", 92: "softpad", 93: "softpad", 94: "softpad", 95: "softpad",
  // FX / ethnic / percussive (96..119) → leads/bells/plucks
  96: "softpad", 97: "softpad", 98: "bell", 99: "softpad", 100: "softpad", 101: "softpad", 102: "softpad", 103: "supersaw",
  104: "pluck", 105: "pluck", 106: "pluck", 107: "pluck", 108: "bell", 109: "brightlead", 110: "pluck", 111: "brightlead",
  112: "bell", 113: "bell", 114: "bell", 115: "stab", 116: "stab", 117: "stab", 118: "stab", 119: "stab",
  // Sound effects (120..127)
  120: "pluck", 121: "softpad", 122: "softpad", 123: "bell", 124: "stab", 125: "stab", 126: "stab", 127: "stab",
};

/** Map a GM program number to a real preset key (falls back to DEFAULT_PRESET). */
export function programToPreset(program: number): string {
  return PROGRAM_TO_PRESET[program] ?? DEFAULT_PRESET;
}

/**
 * Pick the GM program for a channel from a MidiSong's program-change list. Returns the earliest
 * (lowest-beat) program on the channel, or 0 (Acoustic Grand) when the channel has none.
 */
export function channelProgram(programs: MidiProgram[], channel: number): number {
  let best: MidiProgram | undefined;
  for (const p of programs) {
    if (p.channel !== channel) continue;
    if (!best || p.beat < best.beat) best = p;
  }
  return best ? best.program : 0;
}

// GM channel-10 percussion note → drum row name (a track name of KITS["808"]).
const PERCUSSION_TO_VOICE: Record<number, string> = {
  35: "kick", // Acoustic Bass Drum
  36: "kick", // Bass Drum 1
  38: "snare", // Acoustic Snare
  40: "snare", // Electric Snare
  39: "clap", // Hand Clap
  42: "hat", // Closed Hi-Hat
  46: "hat", // Open Hi-Hat
};

/** Map a GM percussion note to a drum row/voice name, or undefined if unmapped. */
export function percussionToVoice(note: number): string | undefined {
  return PERCUSSION_TO_VOICE[note];
}

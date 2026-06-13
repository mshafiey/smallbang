// MidiSong → .track source text emitter.
//
// Task 3 scope: HEADERS + INSTRUMENTS only. We emit `bpm`, `beats` (from the first time signature),
// one `inst <name> = preset <X>` per non-drum channel (GM program → real preset key), and a
// `use kit 808` declaration when channel 10 (index 9) carries notes. Notes/bends/CCs are STUBBED
// (not emitted) until later tasks — the contract for now is purely that the emitted text parses via
// parseTrack with zero errors.

import type { MidiSong } from "./types";
import { DRUM_KIT, channelProgram, programToPreset } from "./gm";

// MIDI channel index 9 == channel 10 (the GM percussion channel).
const DRUM_CHANNEL = 9;

/** Slugify a track name into a valid row/instrument identifier (`\w+`), or "" if nothing usable. */
function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** The instrument/row name for a (non-drum) channel: slugified track name when present, else `chN`. */
export function channelName(song: MidiSong, channel: number): string {
  const named = song.trackNames.find((t) => t.channel === channel);
  if (named) {
    const s = slug(named.name);
    if (s) return s;
  }
  return `ch${channel}`;
}

/** Channels (sorted) that have at least one note, split into non-drum vs drum (channel 10). */
function activeChannels(song: MidiSong): { melodic: number[]; hasDrums: boolean } {
  const present = new Set<number>();
  for (const n of song.notes) present.add(n.channel);
  for (const p of song.programs) present.add(p.channel);
  const hasDrums = present.has(DRUM_CHANNEL);
  const melodic = [...present].filter((c) => c !== DRUM_CHANNEL).sort((a, b) => a - b);
  return { melodic, hasDrums };
}

export function emitTrack(song: MidiSong): string {
  const lines: string[] = [];

  // --- Headers ---
  const bpm = song.tempo.length > 0 ? song.tempo[0].bpm : 120;
  lines.push(`bpm ${Math.round(bpm)}`);
  const beats = song.timeSigs.length > 0 ? song.timeSigs[0].numerator : 4;
  lines.push(`beats ${beats}`);

  lines.push("");

  // --- Instruments ---
  const { melodic, hasDrums } = activeChannels(song);

  if (hasDrums) {
    // The percussion channel maps to the built-in 808 kit (declares kick/snare/hat/clap rows).
    lines.push(`use kit ${DRUM_KIT}`);
  }

  for (const channel of melodic) {
    const name = channelName(song, channel);
    const preset = programToPreset(channelProgram(song.programs, channel));
    lines.push(`inst ${name} = preset ${preset}`);
  }

  return lines.join("\n") + "\n";
}

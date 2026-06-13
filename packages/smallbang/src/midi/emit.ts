// MidiSong → .track source text emitter.
//
// Task 3 scope: HEADERS + INSTRUMENTS. Task 4 scope: NOTES.
//
// Headers: `bpm`, `beats` (from the first time signature), `steps` (the grid resolution), one
// `inst <name> = preset <X>` per non-drum channel (GM program → real preset key), and a
// `use kit 808` declaration when channel 10 (index 9) carries notes.
//
// Notes (Task 4): per melodic channel, if its notes are monophonic AND every note start/end fits
// the `steps`-per-bar grid (±10%), emit a GRID ROW — note names, `_` ties for held duration, `.`
// rests, and `@N` velocity from the MIDI velocity. Otherwise (chords, overlaps, or off-grid times)
// route the channel to a `timeline NAME` block (`TIME NOTE@VEL DURATION` in beats) which is lossless
// for arbitrary times/overlaps. The drum channel emits grid hits on the kit rows.

import type { MidiSong, MidiNote, MidiBend, MidiCC, MidiPressure } from "./types";
import { DRUM_KIT, channelProgram, programToPreset, percussionToVoice } from "./gm";
import { fitsGrid, beatToStep } from "./quantize";
import { compressBars, type GridRow } from "./compress";

// MIDI channel index 9 == channel 10 (the GM percussion channel).
const DRUM_CHANNEL = 9;

// Grid resolution: 16 steps per bar (1/16 notes), matching the engine's default `steps`.
const STEPS_PER_BAR = 16;

// Note names with `#` accidentals (the engine accepts `#`/`b`; we emit `#`).
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * MIDI number → engine-parseable note name (e.g. 60 → "C4", 66 → "F#4"). Octave convention matches
 * `noteToMidi`: A4 = 69, MIDI 60 = C4, i.e. octave = floor(midi/12) - 1.
 */
export function midiToName(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[pc]}${octave}`;
}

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

/** Notes on a channel, sorted by start beat then pitch. */
function channelNotes(song: MidiSong, channel: number): MidiNote[] {
  return song.notes.filter((n) => n.channel === channel).sort((a, b) => a.startBeat - b.startBeat || a.note - b.note);
}

/** True when no two notes overlap in time (i.e. a single monophonic line). */
function isMonophonic(notes: MidiNote[]): boolean {
  const sorted = [...notes].sort((a, b) => a.startBeat - b.startBeat);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startBeat < sorted[i - 1].startBeat + sorted[i - 1].durBeat - 1e-6) return false;
  }
  return true;
}

/**
 * A monophonic note line is grid-emittable when every note start AND end lands on the grid (±10%).
 * Ends matter because durations become `_` ties of whole-step length.
 */
function fitsGridLine(notes: MidiNote[], steps: number, beatsPerBar: number): boolean {
  const beats: number[] = [];
  for (const n of notes) {
    beats.push(n.startBeat);
    beats.push(n.startBeat + n.durBeat);
  }
  return fitsGrid(beats, steps, beatsPerBar);
}

/**
 * Render a monophonic on-grid note line to row tokens. Each note occupies its start step (note name
 * + `@N` velocity), held for (durationSteps - 1) `_` ties; gaps are `.` rests. The row is padded to a
 * whole number of bars (length is a multiple of `steps`).
 */
function gridRowTokens(notes: MidiNote[], steps: number, beatsPerBar: number): string[] {
  // Total step span = last note end, rounded up to a whole bar.
  let lastStep = 0;
  for (const n of notes) lastStep = Math.max(lastStep, beatToStep(n.startBeat + n.durBeat, steps, beatsPerBar));
  const totalSteps = Math.max(steps, Math.ceil(lastStep / steps) * steps);

  const cells: string[] = Array.from({ length: totalSteps }, () => ".");
  for (const n of notes) {
    const start = beatToStep(n.startBeat, steps, beatsPerBar);
    const end = beatToStep(n.startBeat + n.durBeat, steps, beatsPerBar);
    const dur = Math.max(1, end - start);
    if (start < 0 || start >= totalSteps) continue;
    cells[start] = `${midiToName(n.note)}@${n.velocity}`;
    for (let s = start + 1; s < start + dur && s < totalSteps; s++) cells[s] = "_";
  }
  return cells;
}

/** Emit a `timeline NAME` block (lossless: arbitrary times/overlaps). Body: `TIME NOTE@VEL DURATION`. */
function timelineBlock(name: string, notes: MidiNote[]): string[] {
  const out: string[] = [`timeline ${name}`];
  for (const n of notes) {
    out.push(`  ${round(n.startBeat)} ${midiToName(n.note)}@${n.velocity} ${round(n.durBeat)}`);
  }
  return out;
}

/** Trim a beat value to a short, parseable decimal (no trailing zero noise). */
function round(x: number): string {
  return String(Math.round(x * 1000) / 1000);
}

/** Signed semitones for a bend point (e.g. `+2`, `-1.5`, `0`). The parser accepts a leading sign. */
function signedSemitones(x: number): string {
  const r = Math.round(x * 1000) / 1000;
  return r >= 0 ? `+${r}` : String(r);
}

/**
 * Per-channel controller lanes (Task 5), all targeting `name` (the channel's inst/row name):
 *   - one `bend NAME` block from the channel's pitch bends (`BEAT SEMITONES`),
 *   - one `auto NAME ccN` block per distinct raw CC number (`BEAT VALUE`, 0-127, incl. cc64),
 *   - one `auto NAME pressure` block from channel pressures.
 * Body lines are INDENTED two spaces; the opener sits at column 0 (block-reader contract).
 */
function laneBlocks(
  name: string, bends: MidiBend[], ccs: MidiCC[], pressures: MidiPressure[],
): string[] {
  const out: string[] = [];

  if (bends.length > 0) {
    out.push(`bend ${name}`);
    for (const b of [...bends].sort((x, y) => x.beat - y.beat)) {
      out.push(`  ${round(b.beat)} ${signedSemitones(b.semitones)}`);
    }
    out.push("");
  }

  // One `auto NAME ccN` block per distinct CC number, in ascending CC order.
  const ccNumbers = [...new Set(ccs.map((c) => c.cc))].sort((a, b) => a - b);
  for (const cc of ccNumbers) {
    out.push(`auto ${name} cc${cc}`);
    for (const c of ccs.filter((x) => x.cc === cc).sort((x, y) => x.beat - y.beat)) {
      out.push(`  ${round(c.beat)} ${Math.round(c.value)}`);
    }
    out.push("");
  }

  // Channel pressure (aftertouch) → `auto NAME pressure`.
  if (pressures.length > 0) {
    out.push(`auto ${name} pressure`);
    for (const p of [...pressures].sort((x, y) => x.beat - y.beat)) {
      out.push(`  ${round(p.beat)} ${Math.round(p.value)}`);
    }
    out.push("");
  }

  return out;
}

/** Drum grid rows: one row per kit voice (kick/snare/hat/clap) carrying `x@N` hits on the grid. */
function drumRows(song: MidiSong, steps: number, beatsPerBar: number): GridRow[] {
  const drumNotes = song.notes.filter((n) => n.channel === DRUM_CHANNEL);
  // Group hits by voice name.
  const byVoice = new Map<string, MidiNote[]>();
  for (const n of drumNotes) {
    const voice = percussionToVoice(n.note);
    if (!voice) continue; // unmapped percussion → dropped
    if (!byVoice.has(voice)) byVoice.set(voice, []);
    byVoice.get(voice)!.push(n);
  }
  if (byVoice.size === 0) return [];

  // Whole-bar span across all voices.
  let lastStep = 0;
  for (const n of drumNotes) lastStep = Math.max(lastStep, beatToStep(n.startBeat, steps, beatsPerBar) + 1);
  const totalSteps = Math.max(steps, Math.ceil(lastStep / steps) * steps);

  const rows: GridRow[] = [];
  // Stable voice order.
  for (const voice of ["kick", "snare", "hat", "clap"]) {
    const hits = byVoice.get(voice);
    if (!hits) continue;
    const cells: string[] = Array.from({ length: totalSteps }, () => ".");
    for (const n of hits) {
      const s = beatToStep(n.startBeat, steps, beatsPerBar);
      if (s >= 0 && s < totalSteps) cells[s] = `x@${n.velocity}`;
    }
    rows.push({ name: voice, cells });
  }
  return rows;
}

/** Pad every grid row's cells (with rest `.`) to a common whole-bar length so bars align. */
function padRows(rows: GridRow[], steps: number): void {
  let maxLen = 0;
  for (const r of rows) maxLen = Math.max(maxLen, r.cells.length);
  const total = Math.max(steps, Math.ceil(maxLen / steps) * steps);
  for (const r of rows) {
    while (r.cells.length < total) r.cells.push(".");
  }
}

export function emitTrack(song: MidiSong): string {
  const lines: string[] = [];

  // --- Headers ---
  const bpm = song.tempo.length > 0 ? song.tempo[0].bpm : 120;
  lines.push(`bpm ${Math.round(bpm)}`);
  const beats = song.timeSigs.length > 0 ? song.timeSigs[0].numerator : 4;
  lines.push(`beats ${beats}`);
  lines.push(`steps ${STEPS_PER_BAR}`);

  lines.push("");

  // --- Tempo lane (preserve tempo CHANGES losslessly) ---
  // The `bpm` header only carries the starting tempo. When the MIDI has more than one tempo point
  // (a tempo change), emit a `tempo` block (`BEAT BPM` per point) so `trackToMidi` reproduces every
  // tempo event. The block's first point repeats beat-0 bpm so the lane is self-contained.
  if (song.tempo.length > 1) {
    lines.push("tempo");
    for (const t of [...song.tempo].sort((a, b) => a.beat - b.beat)) {
      lines.push(`  ${round(t.beat)} ${Math.round(t.bpm)}`);
    }
    lines.push("");
  }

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

  lines.push("");

  // --- Notes ---
  // Gather all grid rows (drum + melodic) so adjacent-identical-bar compression can see them
  // together; off-grid/polyphonic channels still route to lossless timeline blocks.
  const gridRows: GridRow[] = [];

  // Drum hits first (grid rows on kit voices).
  if (hasDrums) {
    gridRows.push(...drumRows(song, STEPS_PER_BAR, beats));
  }

  // Melodic channels: grid row when monophonic + on-grid, else a timeline block.
  const timelineBlocks: string[] = [];
  for (const channel of melodic) {
    const name = channelName(song, channel);
    const notes = channelNotes(song, channel);
    if (notes.length === 0) continue;

    if (isMonophonic(notes) && fitsGridLine(notes, STEPS_PER_BAR, beats)) {
      const cells = gridRowTokens(notes, STEPS_PER_BAR, beats);
      gridRows.push({ name, cells });
    } else {
      // Off-grid or polyphonic → lossless timeline block (emitted after the grid section).
      timelineBlocks.push(...timelineBlock(name, notes), "");
    }
  }

  // Lossless bar-repeat compression: when adjacent bars are EXACTLY identical across every grid
  // row, collapse each run into a `[secN xK]` section + an `arrange` line instead of repeating the
  // cells. `buildTimeline` re-expands repeat=K, reproducing the same events. Falls back to plain
  // rows (no sections) when nothing repeats.
  if (gridRows.length > 0) {
    padRows(gridRows, STEPS_PER_BAR);
    const compressed = compressBars(gridRows, STEPS_PER_BAR);
    if (compressed) {
      lines.push(...compressed.sectionLines);
      lines.push(`arrange ${compressed.arrange.join(" ")}`);
    } else {
      for (const r of gridRows) lines.push(`${r.name} ${r.cells.join(" ")}`);
    }
  }

  if (timelineBlocks.length > 0) {
    lines.push("");
    lines.push(...timelineBlocks);
  }

  // --- Controller lanes (Task 5): bend + auto(ccN) + auto(pressure) per channel ---
  // Each lane targets the channel's instrument/row name so it binds to the row emitted above.
  const laneChannels = new Set<number>();
  for (const b of song.bends) laneChannels.add(b.channel);
  for (const c of song.ccs) laneChannels.add(c.channel);
  for (const p of song.pressures) laneChannels.add(p.channel);

  for (const channel of [...laneChannels].sort((a, b) => a - b)) {
    const name = channelName(song, channel);
    const bends = song.bends.filter((b) => b.channel === channel);
    const ccs = song.ccs.filter((c) => c.channel === channel);
    const pressures = song.pressures.filter((p) => p.channel === channel);
    const blocks = laneBlocks(name, bends, ccs, pressures);
    if (blocks.length > 0) {
      lines.push("");
      lines.push(...blocks);
    }
  }

  return lines.join("\n") + "\n";
}

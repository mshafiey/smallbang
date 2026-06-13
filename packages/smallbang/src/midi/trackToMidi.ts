// trackToMidi: .track source text → Standard MIDI File bytes (the REVERSE of midiToTrack).
//
// Pipeline: parseTrack(text) → SongIR; buildTimeline(ir) → frames; walk frames turning each
// note/hit trigger into a MidiNote (abs beat = globalStep × beatsPerStep, duration = gateSteps ×
// beatsPerStep, velocity = round(step.velocity × 127)); drum hits → channel-9 GM percussion notes;
// each row → a distinct MIDI channel + a Program Change. Tempo (ir.bpm + ir.lanes.tempo) → tempo
// events; time signature from ir.beats; ir.lanes.bends → pitchBend events; ir.lanes.autos (raw cc)
// → CC events. The MidiSong is then converted to an Smf (format 1: a meta track + one track per
// channel; ticks = round(beat × ppqn)) and `writeSmf` produces the bytes.
//
// "Correct over complete": melodic notes + velocity + tempo round-trip exactly (the Task-7 test);
// drums/bend/cc/tempo-lane/timesig are wired so the fuller round-trip (Task 8) can pass too.

import { parseTrack } from "../parser/parser";
import { buildTimeline } from "../engine/timeline";
import { TempoMap } from "../engine/tempoMap";
import type { SongIR } from "../ir/types";
import type { Smf, RawEvent, MidiSong, MidiNote, MidiCC, MidiBend, TempoPoint, TimeSig } from "./types";
import { writeSmf } from "./writeSmf";

const PPQN = 480;
const DRUM_CHANNEL = 9; // MIDI channel 10 (0-based 9) — GM percussion.

// Reverse of percussionToVoice: drum row name → GM channel-10 note number.
const VOICE_TO_PERCUSSION: Record<string, number> = {
  kick: 36, // Bass Drum 1
  snare: 38, // Acoustic Snare
  hat: 42, // Closed Hi-Hat
  clap: 39, // Hand Clap
};

/** Clamp a value into [lo, hi]. */
function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Semitones → 14-bit pitch-bend value (center 8192), assuming a ±2-semitone bend range. */
function semitonesToBend14(semis: number): number {
  return clamp(Math.round(8192 + (semis / 2) * 8192), 0, 16383);
}

/**
 * Build a MidiSong from a parsed SongIR by expanding its timeline. Each row name is assigned a MIDI
 * channel: the drum kit rows all share channel 9; every distinct melodic row gets the next free
 * channel (skipping 9). Returns the song plus the channel map (for program changes).
 */
function songFromIr(ir: SongIR): MidiSong {
  const beatsPerStep = ir.beats / ir.steps;
  const frames = buildTimeline(ir);

  // Assign a channel per melodic row name (drum rows → channel 9).
  const channelOf = new Map<string, number>();
  let nextChannel = 0;
  const allocChannel = (): number => {
    if (nextChannel === DRUM_CHANNEL) nextChannel++;
    if (nextChannel > 15) {
      throw new Error("trackToMidi: too many instrument rows for 16 MIDI channels");
    }
    return nextChannel++;
  };
  const channelFor = (name: string): number => {
    let channel = channelOf.get(name);
    if (channel === undefined) {
      channel = allocChannel();
      channelOf.set(name, channel);
    }
    return channel;
  };

  const notes: MidiNote[] = [];

  frames.forEach((frame, step) => {
    for (const trig of frame.triggers) {
      const startBeat = step * beatsPerStep;
      const durBeat = trig.gateSteps * beatsPerStep;

      if (trig.kind === "drum" || trig.step.type === "hit") {
        // Drum hit → channel-9 GM note (mapped from the row name; unmapped rows default to kick).
        const note = VOICE_TO_PERCUSSION[trig.name] ?? 36;
        const vel = "velocity" in trig.step ? trig.step.velocity : 1;
        notes.push({
          channel: DRUM_CHANNEL,
          note,
          startBeat,
          durBeat: Math.max(durBeat, beatsPerStep),
          velocity: clamp(Math.round(vel * 127), 1, 127),
        });
        continue;
      }

      if (trig.step.type !== "note") continue;
      const channel = channelFor(trig.name);
      const velocity = clamp(Math.round(trig.step.velocity * 127), 1, 127);
      // A chord trigger carries multiple pitches → one MIDI note per pitch.
      for (const pitch of trig.step.pitches) {
        notes.push({ channel, note: Math.round(pitch), startBeat, durBeat, velocity });
      }
    }
  });

  // Timeline lanes hold off-grid / polyphonic events that buildTimeline does NOT place on the step
  // grid (emitTrack routes such MIDI imports to `timeline` blocks). Walk them here too so they
  // round-trip instead of being silently dropped. Each timeline's target name gets its own channel
  // (+ program), sharing the same allocator as grid rows. Times are beats unless the source used
  // seconds (event.timeSeconds / durSeconds), in which case we convert via the tempo map.
  const tempoMap = new TempoMap(ir.bpm, ir.lanes?.tempo?.points ?? []);
  for (const tl of ir.lanes?.timelines ?? []) {
    const channel = channelFor(tl.name);
    for (const ev of tl.events) {
      const startBeat = ev.timeSeconds != null ? tempoMap.secondsToBeat(ev.timeSeconds) : ev.beat;
      const endBeat = ev.durSeconds != null
        ? tempoMap.secondsToBeat((ev.timeSeconds ?? tempoMap.beatToSeconds(startBeat)) + ev.durSeconds)
        : startBeat + ev.durBeats;
      notes.push({
        channel,
        note: Math.round(ev.pitch),
        startBeat,
        durBeat: endBeat - startBeat,
        velocity: clamp(Math.round(ev.velocity * 127), 1, 127),
      });
    }
  }

  // One Program Change per melodic channel at beat 0 (program 0 / Acoustic Grand — the engine has
  // no GM program info, so we emit a neutral default; round-trip preserves notes, not patch).
  const programs = [...channelOf.values()]
    .filter((c) => c !== DRUM_CHANNEL)
    .sort((a, b) => a - b)
    .map((channel) => ({ channel, beat: 0, program: 0 }));

  // Tempo: base bpm at beat 0, plus any tempo-lane points (later points override). Dedup beat 0.
  const tempo: TempoPoint[] = [];
  const tempoLane = ir.lanes?.tempo;
  if (tempoLane && tempoLane.points.length > 0) {
    for (const p of tempoLane.points) tempo.push({ beat: p.beat, bpm: p.bpm });
    if (!tempo.some((t) => Math.abs(t.beat) < 1e-9)) tempo.unshift({ beat: 0, bpm: ir.bpm });
  } else {
    tempo.push({ beat: 0, bpm: ir.bpm });
  }

  const timeSigs: TimeSig[] = [{ beat: 0, numerator: ir.beats, denominator: 4 }];

  // Bends: target row name → its channel (melodic only; drums don't bend).
  const bends: MidiBend[] = [];
  for (const lane of ir.lanes?.bends ?? []) {
    const channel = channelOf.get(lane.target);
    if (channel === undefined) continue;
    for (const pt of lane.points) bends.push({ channel, beat: pt.beat, semitones: pt.value });
  }

  // CC autos with a raw cc number → CC events on the target's channel.
  const ccs: MidiCC[] = [];
  for (const lane of ir.lanes?.autos ?? []) {
    if (lane.cc === undefined || lane.cc < 0) continue; // param-only autos (no raw cc) are skipped
    const channel = channelOf.get(lane.target);
    if (channel === undefined) continue;
    for (const pt of lane.points) {
      ccs.push({ channel, cc: lane.cc, beat: pt.beat, value: clamp(Math.round(pt.value), 0, 127) });
    }
  }

  return {
    ppqn: PPQN,
    notes,
    ccs,
    bends,
    pressures: [],
    programs,
    tempo,
    timeSigs,
    trackNames: [],
  };
}

/** Convert a MidiSong into an Smf (format 1): a meta track + one track per used channel. */
function songToSmf(song: MidiSong): Smf {
  const tick = (beat: number): number => Math.round(beat * song.ppqn);

  // Track 0: meta (tempo + time signature).
  const meta: RawEvent[] = [];
  for (const t of [...song.tempo].sort((a, b) => a.beat - b.beat)) {
    meta.push({ tick: tick(t.beat), type: "tempo", usPerQuarter: Math.round(60000000 / t.bpm) });
  }
  for (const ts of song.timeSigs) {
    meta.push({ tick: tick(ts.beat), type: "timeSig", numerator: ts.numerator, denominator: ts.denominator });
  }

  // Per-channel tracks: program change, note on/off pairs, bends, ccs.
  const channels = new Set<number>();
  for (const n of song.notes) channels.add(n.channel);
  for (const p of song.programs) channels.add(p.channel);
  for (const b of song.bends) channels.add(b.channel);
  for (const c of song.ccs) channels.add(c.channel);

  const channelTracks: RawEvent[][] = [];
  for (const ch of [...channels].sort((a, b) => a - b)) {
    const evs: RawEvent[] = [];
    for (const p of song.programs.filter((x) => x.channel === ch)) {
      evs.push({ tick: tick(p.beat), type: "program", channel: ch, program: p.program });
    }
    for (const n of song.notes.filter((x) => x.channel === ch)) {
      evs.push({ tick: tick(n.startBeat), type: "noteOn", channel: ch, note: n.note, velocity: n.velocity });
      evs.push({ tick: tick(n.startBeat + n.durBeat), type: "noteOff", channel: ch, note: n.note, velocity: 0 });
    }
    for (const b of song.bends.filter((x) => x.channel === ch)) {
      evs.push({ tick: tick(b.beat), type: "pitchBend", channel: ch, value14: semitonesToBend14(b.semitones) });
    }
    for (const c of song.ccs.filter((x) => x.channel === ch)) {
      evs.push({ tick: tick(c.beat), type: "cc", channel: ch, controller: c.cc, value: c.value });
    }
    if (evs.length > 0) channelTracks.push(evs);
  }

  return { format: 1, ppqn: song.ppqn, tracks: [meta, ...channelTracks] };
}

/**
 * Parse `.track` source text and emit Standard MIDI File bytes.
 *
 * NOTE: limited to 16 MIDI channels — at most 15 distinct melodic rows/timelines (channel 9 is
 * reserved for GM percussion). More than that throws rather than colliding instruments.
 */
export function trackToMidi(text: string): Uint8Array {
  const { ir, errors } = parseTrack(text);
  if (!ir) {
    throw new Error(`trackToMidi: parse failed: ${errors.map((e) => e.message).join("; ")}`);
  }
  const song = songFromIr(ir);
  return writeSmf(songToSmf(song));
}

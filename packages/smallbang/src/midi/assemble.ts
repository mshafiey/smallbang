import type { Smf, RawEvent, MidiSong, MidiNote } from "./types";
export function assembleSong(smf: Smf, bendRangeSemitones = 2): MidiSong {
  const all: RawEvent[] = smf.tracks.flat().sort((a, b) => a.tick - b.tick);
  const ppqn = smf.ppqn;
  const beat = (tick: number): number => tick / ppqn;
  const notes: MidiNote[] = [];
  const open = new Map<string, { tick: number; vel: number }>(); // channel:note -> on
  const song: MidiSong = { ppqn, notes, ccs: [], bends: [], pressures: [], programs: [], tempo: [], timeSigs: [], trackNames: [] };
  for (const e of all) {
    if (e.type === "noteOn") open.set(`${e.channel}:${e.note}`, { tick: e.tick, vel: e.velocity });
    else if (e.type === "noteOff") {
      const k = `${e.channel}:${e.note}`; const on = open.get(k);
      if (on) { notes.push({ channel: e.channel, note: e.note, startBeat: beat(on.tick), durBeat: beat(e.tick - on.tick), velocity: on.vel }); open.delete(k); }
    }
    else if (e.type === "cc") song.ccs.push({ channel: e.channel, cc: e.controller, beat: beat(e.tick), value: e.value });
    else if (e.type === "pitchBend") song.bends.push({ channel: e.channel, beat: beat(e.tick), semitones: ((e.value14 - 8192) / 8192) * bendRangeSemitones });
    else if (e.type === "channelPressure") song.pressures.push({ channel: e.channel, beat: beat(e.tick), value: e.value });
    else if (e.type === "polyPressure") song.pressures.push({ channel: e.channel, beat: beat(e.tick), value: e.value, note: e.note });
    else if (e.type === "program") song.programs.push({ channel: e.channel, beat: beat(e.tick), program: e.program });
    else if (e.type === "tempo") song.tempo.push({ beat: beat(e.tick), bpm: 60000000 / e.usPerQuarter });
    else if (e.type === "timeSig") song.timeSigs.push({ beat: beat(e.tick), numerator: e.numerator, denominator: e.denominator });
    else if (e.type === "trackName") song.trackNames.push({ channel: -1, name: e.text });
  }
  if (song.tempo.length === 0) song.tempo.push({ beat: 0, bpm: 120 });
  return song;
}

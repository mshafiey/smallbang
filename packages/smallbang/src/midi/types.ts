export type RawEvent =
  | { tick: number; type: "noteOn"; channel: number; note: number; velocity: number }
  | { tick: number; type: "noteOff"; channel: number; note: number; velocity: number }
  | { tick: number; type: "cc"; channel: number; controller: number; value: number }
  | { tick: number; type: "pitchBend"; channel: number; value14: number } // 0..16383, center 8192
  | { tick: number; type: "program"; channel: number; program: number }
  | { tick: number; type: "channelPressure"; channel: number; value: number }
  | { tick: number; type: "polyPressure"; channel: number; note: number; value: number }
  | { tick: number; type: "tempo"; usPerQuarter: number }
  | { tick: number; type: "timeSig"; numerator: number; denominator: number }
  | { tick: number; type: "keySig"; sf: number; mi: number }
  | { tick: number; type: "trackName"; text: string }
  | { tick: number; type: "marker"; text: string }
  | { tick: number; type: "lyric"; text: string }
  | { tick: number; type: "sysex"; data: number[] }
  | { tick: number; type: "endOfTrack" };
export interface Smf { format: 0 | 1 | 2; ppqn: number; tracks: RawEvent[][] }

// --- Resolved song model (beats via PPQN) ---
export interface MidiNote { channel: number; note: number; startBeat: number; durBeat: number; velocity: number }
export interface MidiCC { channel: number; cc: number; beat: number; value: number }
export interface MidiBend { channel: number; beat: number; semitones: number }
export interface MidiPressure { channel: number; beat: number; value: number; note?: number }
export interface MidiProgram { channel: number; beat: number; program: number }
export interface TempoPoint { beat: number; bpm: number }
export interface TimeSig { beat: number; numerator: number; denominator: number }
export interface TrackName { channel: number; name: string }
export interface MidiSong {
  ppqn: number;
  notes: MidiNote[];
  ccs: MidiCC[];
  bends: MidiBend[];
  pressures: MidiPressure[];
  programs: MidiProgram[];
  tempo: TempoPoint[];
  timeSigs: TimeSig[];
  trackNames: TrackName[];
}

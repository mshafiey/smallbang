const SEMITONES: Record<string, number> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

const NOTE_RE = /^([A-Ga-g])(#|b)?(-?\d)$/;

export function noteToMidi(note: string): number {
  const m = NOTE_RE.exec(note);
  if (!m) throw new Error(`Invalid note: ${note}`);
  let semitone = SEMITONES[m[1].toUpperCase()];
  if (m[2] === "#") semitone += 1;
  if (m[2] === "b") semitone -= 1;
  const octave = parseInt(m[3], 10);
  return (octave + 1) * 12 + semitone; // A4 -> 69
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function noteToFreq(note: string): number {
  return midiToFreq(noteToMidi(note));
}

export interface Scale {
  rootMidi: number;
  intervals: number[];
}

export const SCALE_FLAVOURS: Record<string, number[]> = {
  major:  [0, 2, 4, 5, 7, 9, 11],
  minor:  [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  penta:  [0, 3, 5, 7, 10],
};

const ROOT_RE = /^([A-Ga-g])(#|b)?$/;

// Build a Scale from a root note name (no octave), a flavour, and a base octave.
// Assumes `root` and `flavour` are already validated by the caller (parser).
export function makeScale(root: string, flavour: string, baseOctave: number): Scale {
  const m = ROOT_RE.exec(root);
  if (!m) throw new Error(`Invalid scale root: ${root}`);
  let pc = SEMITONES[m[1].toUpperCase()];
  if (m[2] === "#") pc += 1;
  if (m[2] === "b") pc -= 1;
  const intervals = SCALE_FLAVOURS[flavour];
  if (!intervals) throw new Error(`Unknown scale flavour: ${flavour}`);
  return { rootMidi: (baseOctave + 1) * 12 + pc, intervals };
}

export const DEFAULT_SCALE: Scale = makeScale("C", "major", 3);

// Degree d (>=1) -> MIDI, per spec §7.2.
export function degreeToMidi(d: number, scale: Scale): number {
  const L = scale.intervals.length;
  const idx = (d - 1) % L;
  const octaveJump = Math.floor((d - 1) / L);
  return scale.rootMidi + scale.intervals[idx] + 12 * octaveJump;
}

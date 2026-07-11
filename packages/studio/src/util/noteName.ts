const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
// MIDI -> name, octave convention A4=69 -> C4=60 (matches the engine's noteToMidi).
export function midiToName(midi: number): string {
  const n = Math.round(midi);
  return NAMES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
}

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// name = letter A–G + optional #/b (no octave digit); octave uses A4=69 (C4=60).
export function noteNameToMidi(name: string, octave: number): number {
  const letter = name[0].toUpperCase();
  let semis = LETTER[letter] ?? 0;
  if (name[1] === "#") semis += 1;
  else if (name[1] === "b") semis -= 1;
  return (octave + 1) * 12 + semis;
}

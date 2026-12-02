import { SCALE_FLAVOURS } from "smallbang-sound-engine";
import { noteNameToMidi } from "./noteName";

// Matches StepGridModel.scale — the panel passes studio.grid().scale straight in.
export interface ScaleInfo { root: string; flavour: string }

const mod12 = (n: number): number => ((n % 12) + 12) % 12;

// Pitch classes of the scale, or null when there is no scale / the flavour is unknown.
export function scalePcs(scale?: ScaleInfo): Set<number> | null {
  if (!scale) return null;
  const intervals = SCALE_FLAVOURS[scale.flavour];
  if (!intervals) return null;
  const root = mod12(noteNameToMidi(scale.root, -1)); // octave -1 → the bare pitch class
  return new Set(intervals.map((i) => mod12(root + i)));
}

export function rootPc(scale?: ScaleInfo): number | null {
  return scalePcs(scale) ? mod12(noteNameToMidi(scale!.root, -1)) : null;
}

export function inScale(midi: number, scale?: ScaleInfo): boolean {
  const pcs = scalePcs(scale);
  return pcs ? pcs.has(mod12(midi)) : true; // no usable scale → nothing is "wrong"
}

// Nearest in-key pitch; exact ties break DOWNWARD; in-key (or no scale) passes through.
export function snapToScale(midi: number, scale?: ScaleInfo): number {
  const pcs = scalePcs(scale);
  if (!pcs || pcs.has(mod12(midi))) return midi;
  for (let d = 1; d <= 6; d++) {
    if (pcs.has(mod12(midi - d))) return midi - d; // down checked first → ties break downward
    if (pcs.has(mod12(midi + d))) return midi + d;
  }
  return midi; // unreachable: any non-empty pc set is within 6 semitones of every pitch
}

// Triad rooted at `midi`: root, +2 and +4 scale steps upward when the root is in key;
// otherwise (no usable scale, or out-of-key root with snap off) a plain major triad.
export function triadFrom(midi: number, scale?: ScaleInfo): [number, number, number] {
  const pcs = scalePcs(scale);
  if (!pcs || !pcs.has(mod12(midi))) return [midi, midi + 4, midi + 7];
  const up = (from: number, steps: number): number => {
    let cur = from;
    for (let k = 0; k < steps; k++) {
      for (let d = 1; d <= 12; d++) {
        if (pcs.has(mod12(cur + d))) { cur += d; break; }
      }
    }
    return cur;
  };
  return [midi, up(midi, 2), up(midi, 4)];
}

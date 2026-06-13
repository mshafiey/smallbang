// Grid-fit detection for the MIDI → .track emitter.
//
// A set of beat positions "fits the grid" of `steps` slots per bar (each bar = `beatsPerBar` beats)
// when every beat, expressed in grid-step units, lands within ±10% of an integer step. That is the
// quantize tolerance the converter uses to decide between emitting a grid row (on-grid, lossy-but-
// musical) versus a `timeline` block (off-grid, lossless arbitrary times).

const TOLERANCE = 0.1; // ±10% of a step

/** A single beat's step position (beat × steps / beatsPerBar) is within ±10% of an integer step. */
function beatOnGrid(beat: number, steps: number, beatsPerBar: number): boolean {
  const pos = (beat * steps) / beatsPerBar;
  return Math.abs(pos - Math.round(pos)) <= TOLERANCE;
}

/** Every beat fits the `steps`-per-bar grid within ±10% of a step. */
export function fitsGrid(beats: number[], steps: number, beatsPerBar: number): boolean {
  return beats.every((b) => beatOnGrid(b, steps, beatsPerBar));
}

/** Round a beat to its nearest integer grid-step index (steps per bar / beatsPerBar). */
export function beatToStep(beat: number, steps: number, beatsPerBar: number): number {
  return Math.round((beat * steps) / beatsPerBar);
}

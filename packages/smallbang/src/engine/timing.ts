export function stepDuration(bpm: number, steps: number, beats: number): number {
  return (60 / bpm) * beats / steps;
}

// Push off-beat (odd-indexed) steps later to create swing feel.
export function swingDelay(stepIndex: number, stepDur: number, swing: number): number {
  return stepIndex % 2 === 1 ? stepDur * swing : 0;
}

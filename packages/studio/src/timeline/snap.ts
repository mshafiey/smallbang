export function snapUnit(pxPerBeat: number): number {
  return pxPerBeat >= 96 ? 0.25 : pxPerBeat >= 48 ? 0.5 : 1;
}
export function snapBeat(beat: number, unit: number): number {
  return Math.max(0, Math.round(beat / unit) * unit);
}

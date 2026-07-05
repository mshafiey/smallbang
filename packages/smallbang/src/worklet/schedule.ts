export interface ScheduleWindow { start: number; end: number }
export function activeWindow(windows: ScheduleWindow[], pos: number): number {
  for (let i = 0; i < windows.length; i++)
    if (pos >= windows[i].start && pos < windows[i].end) return i;
  return -1;
}

// Where a track lands when the global position jumps to `pos`: the active window index and how many
// samples into that window's body the transport must fast-forward. Null when pos is outside every
// window — the track stays silent (cut) until playback reaches its next window.
export function seekSeat(windows: ScheduleWindow[], pos: number): { win: number; ff: number } | null {
  const w = activeWindow(windows, pos);
  return w < 0 ? null : { win: w, ff: pos - windows[w].start };
}

// Keep a project sample position in-range: non-finite/negative → 0, past-the-end wraps (live
// playback loops the whole project), always an integer sample.
export function clampProjectPos(p: number, projectLen: number | null): number {
  if (!Number.isFinite(p) || p < 0) return 0;
  if (projectLen != null && projectLen > 0 && p >= projectLen) return Math.floor(p % projectLen);
  return Math.floor(p);
}

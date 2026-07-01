export interface ScheduleWindow { start: number; end: number }
export function activeWindow(windows: ScheduleWindow[], pos: number): number {
  for (let i = 0; i < windows.length; i++)
    if (pos >= windows[i].start && pos < windows[i].end) return i;
  return -1;
}

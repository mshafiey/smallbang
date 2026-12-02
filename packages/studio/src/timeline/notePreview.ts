import { parseTrack, buildTimeline } from "smallbang-sound-engine";

export interface NotePreview { rows: string[]; cols: number; cells: [number, number][] }
export interface TrackAsset { lengthBeats: number; preview: NotePreview }

const MAX_ROWS = 6;
const MAX_COLS = 128;

// A note layer's timeline block: musical length in beats (frames × beats-per-step, matching the
// engine's songLengthSamples semantics) + a compact dot-grid of which instrument fires when.
export function deriveTrackAsset(text: string): TrackAsset | null {
  const { ir, errors } = parseTrack(text);
  if (!ir || errors.length) return null;
  const frames = buildTimeline(ir);
  const beatsPerStep = ir.beats / ir.steps;
  const lengthBeats = Math.max(beatsPerStep, frames.length * beatsPerStep);
  const stride = Math.max(1, Math.ceil(frames.length / MAX_COLS));
  const cols = Math.ceil(frames.length / stride);
  const rows: string[] = [];
  const cells: [number, number][] = [];
  const seen = new Set<string>();
  frames.forEach((f, fi) => {
    for (const t of f.triggers) {
      let r = rows.indexOf(t.name);
      if (r === -1) {
        if (rows.length >= MAX_ROWS) continue;
        rows.push(t.name);
        r = rows.length - 1;
      }
      const col = Math.floor(fi / stride);
      const key = `${r}:${col}`;
      if (!seen.has(key)) { seen.add(key); cells.push([r, col]); }
    }
  });
  return { lengthBeats, preview: { rows, cols, cells } };
}

// A small fixed palette of dark-theme-legible hues (H,S,L). Cycled by lane slot index — reordering
// a lane changes its slot color, which matches the positional layer model.
export interface LaneHSL { h: number; s: number; l: number }
export const LANE_PALETTE: LaneHSL[] = [
  { h: 205, s: 70, l: 62 }, // blue
  { h: 145, s: 60, l: 55 }, // green
  { h: 275, s: 60, l: 66 }, // violet
  { h: 35,  s: 80, l: 60 }, // amber
  { h: 330, s: 62, l: 64 }, // pink
  { h: 185, s: 62, l: 55 }, // teal
  { h: 15,  s: 72, l: 62 }, // orange
  { h: 95,  s: 55, l: 58 }, // lime
];
export function laneColor(index: number): LaneHSL {
  const i = Number.isFinite(index) && index >= 0 ? Math.floor(index) % LANE_PALETTE.length : 0;
  return LANE_PALETTE[i];
}

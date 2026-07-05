// True when a block's horizontal span [left, left+width] intersects the visible window widened by
// `overscan` on both sides. Off-screen blocks skip their (expensive) canvas draw.
export function visibleBlock(leftPx: number, widthPx: number, scrollLeft: number, viewportW: number, overscan: number): boolean {
  const lo = scrollLeft - overscan, hi = scrollLeft + viewportW + overscan;
  return leftPx + widthPx >= lo && leftPx <= hi;
}

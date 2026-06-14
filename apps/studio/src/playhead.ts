import type { Studio } from "@track/studio";

// Highlight the playing column in the grid: for the active section, mark cell (pos % rowLen) per row.
export function highlightGrid(studio: Studio, gridEl: HTMLElement, section: string, pos: number): void {
  gridEl.querySelectorAll("button.now").forEach((b) => b.classList.remove("now"));
  const g = studio.grid();
  const si = g.sections.findIndex((s) => s.name === section);
  if (si < 0) return;
  g.sections[si].rows.forEach((row, ri) => {
    if (row.cells.length === 0) return;
    const ci = pos % row.cells.length;
    gridEl.querySelector(`button[data-c="${si}.${ri}.${ci}"]`)?.classList.add("now");
  });
}
export function clearGrid(gridEl: HTMLElement): void {
  gridEl.querySelectorAll("button.now").forEach((b) => b.classList.remove("now"));
}

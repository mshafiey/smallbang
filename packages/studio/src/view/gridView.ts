// packages/studio/src/view/gridView.ts
import type { Studio } from "../studio";
// Thin DOM: one button per cell; click toggles, right-click cycles velocity. Re-render on demand.
export function mountGrid(el: HTMLElement, studio: Studio): void {
  const render = (): void => {
    el.innerHTML = "";
    studio.grid().sections.forEach((sec, si) => {
      sec.rows.forEach((row, ri) => {
        const rowEl = document.createElement("div"); rowEl.className = "sb-row";
        row.cells.forEach((cell, ci) => {
          const b = document.createElement("button");
          b.setAttribute("data-cell", `${si}.${ri}.${ci}`);
          b.textContent = cell.editable ? (cell.display || "·") : "✎";
          b.disabled = !cell.editable;
          b.onclick = () => { studio.toggleCell(si, ri, ci); /* host re-feeds setText; demo can re-render */ };
          b.oncontextmenu = (ev) => { ev.preventDefault(); studio.cycleVelocity(si, ri, ci); };
          rowEl.appendChild(b);
        });
        el.appendChild(rowEl);
      });
    });
  };
  render();
}

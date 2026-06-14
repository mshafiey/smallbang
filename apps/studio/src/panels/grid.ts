import type { Studio } from "@track/studio";

export function mountGrid(el: HTMLElement, studio: Studio): { render(): void } {
  function render(): void {
    const g = studio.grid();
    const cols = g.steps;
    el.innerHTML = g.sections.map((sec, si) =>
      `<div class="secname rname">[${sec.name}]</div>` +
      sec.rows.map((row, ri) =>
        `<div class="row"><div class="rname">${row.name}</div>` +
        `<div class="cells" style="grid-template-columns:repeat(${cols},1fr)">` +
        row.cells.map((c, ci) => {
          const cls = c.editable ? c.value : "locked";
          const label = c.editable ? (c.display || "·") : "✎";
          return `<button class="${cls}" data-c="${si}.${ri}.${ci}" ${c.editable ? "" : "disabled"}>${label}</button>`;
        }).join("") + `</div></div>`,
      ).join(""),
    ).join("");
  }
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button[data-c]") as HTMLButtonElement | null;
    if (!b) return;
    const [si, ri, ci] = b.dataset.c!.split(".").map(Number);
    studio.toggleCell(si, ri, ci);
  });
  el.addEventListener("contextmenu", (e) => {
    const b = (e.target as HTMLElement).closest("button[data-c]") as HTMLButtonElement | null;
    if (!b) return;
    e.preventDefault();
    const [si, ri, ci] = b.dataset.c!.split(".").map(Number);
    studio.cycleVelocity(si, ri, ci);
  });
  return { render };
}

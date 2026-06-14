import type { Studio } from "@track/studio";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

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
          if (c.editable) {
            return `<button class="${c.value}" data-c="${si}.${ri}.${ci}">${c.display || "·"}</button>`;
          }
          // Read-only cell (chord / hold / roll / cycle): show the verbatim source token so it's
          // clear what's there and that it's edited in code, not by clicking.
          const tok = (c.source ?? "").trim();
          const label = tok || "✎";
          return `<button class="locked" data-c="${si}.${ri}.${ci}" disabled title="read-only — edit in code: ${esc(tok || c.value)}">${esc(label)}</button>`;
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

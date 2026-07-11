import type { Studio } from "../../studio";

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
  type Drag = { si: number; ri: number; from: number; to: number; mode: "on" | "off"; moved: boolean };
  let drag: Drag | null = null;

  function cellAt(t: EventTarget | null): { si: number; ri: number; ci: number; el: HTMLButtonElement } | null {
    const b = (t as HTMLElement)?.closest?.("button[data-c]") as HTMLButtonElement | null;
    if (!b || b.disabled) return null;
    const [si, ri, ci] = b.dataset.c!.split(".").map(Number);
    return { si, ri, ci, el: b };
  }

  // The window pointerup listener is added per-drag (on pointerdown) and removed as soon as it
  // fires — mirroring timeline.ts's drag lifecycle — so it never accumulates across mounts/gestures.
  function onPointerUp(): void {
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved) studio.paintRow(d.si, d.ri, d.from, d.to, d.mode);
    else studio.toggleCell(d.si, d.ri, d.from);
  }

  // A cancelled pointer (touch scroll steal, window blur) must discard the drag entirely —
  // otherwise the armed state + window listener would commit a stale paint on a LATER pointerup.
  function onPointerCancel(): void {
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    drag = null;
  }

  el.addEventListener("pointerdown", (e) => {
    if ((e as PointerEvent).button !== 0) return; // right/middle press: contextmenu handles it
    const hit = cellAt(e.target);
    if (!hit) return;
    const cell = studio.grid().sections[hit.si]?.rows[hit.ri]?.cells[hit.ci];
    const mode: "on" | "off" = cell && cell.value === "rest" ? "on" : "off";
    drag = { si: hit.si, ri: hit.ri, from: hit.ci, to: hit.ci, mode, moved: false };
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const hit = cellAt(e.target);
    if (!hit || hit.si !== drag.si || hit.ri !== drag.ri) return; // stay within the row being painted
    if (hit.ci !== drag.to) { drag.to = hit.ci; drag.moved = true; }
  });
  el.addEventListener("contextmenu", (e) => {
    const hit = cellAt(e.target);
    if (!hit) return;
    e.preventDefault();
    studio.cycleVelocity(hit.si, hit.ri, hit.ci);
  });
  return { render };
}

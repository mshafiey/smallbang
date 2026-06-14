import type { Studio } from "@track/studio";

// Section blocks reordered by drag-and-drop: dropping the dragged block onto a target inserts it
// immediately before that target and rewrites the arrange line via reorderSections.
export function mountArrangement(el: HTMLElement, studio: Studio): { render(): void } {
  let dragName: string | null = null;
  function render(): void {
    const a = studio.arrangement();
    el.innerHTML = `<div class="blocks">` + a.order.map((o) =>
      `<div class="block" draggable="true" data-name="${o.name}"><span class="g">⠿</span> ${o.name}</div>`).join("") +
      `</div><div class="phint">Drag a block onto another to reorder</div>`;
  }
  el.addEventListener("dragstart", (e) => {
    dragName = ((e.target as HTMLElement).closest(".block") as HTMLElement | null)?.dataset.name ?? null;
  });
  el.addEventListener("dragover", (e) => { if (dragName) e.preventDefault(); });
  el.addEventListener("drop", (e) => {
    const target = ((e.target as HTMLElement).closest(".block") as HTMLElement | null)?.dataset.name;
    const dragged = dragName; dragName = null;
    if (!dragged || !target || dragged === target) return;
    e.preventDefault();
    const names = studio.arrangement().order.map((o) => o.name).filter((n) => n !== dragged);
    names.splice(names.indexOf(target), 0, dragged); // insert before the drop target
    studio.reorderSections(names);
  });
  return { render };
}

import type { Studio } from "@track/studio";

// Section blocks in play order; ◀/▶ buttons move a block, rewriting the arrange line via reorderSections.
export function mountArrangement(el: HTMLElement, studio: Studio): { render(): void } {
  function render(): void {
    const a = studio.arrangement();
    el.innerHTML = `<div class="blocks">` + a.order.map((o, i) =>
      `<div class="block">${o.name}` +
      `<button data-mv="${i}.-1" ${i === 0 ? "disabled" : ""}>◀</button>` +
      `<button data-mv="${i}.1" ${i === a.order.length - 1 ? "disabled" : ""}>▶</button></div>`,
    ).join("") + `</div>`;
  }
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button[data-mv]") as HTMLButtonElement | null;
    if (!b) return;
    const [iStr, dStr] = b.dataset.mv!.split(".");
    const i = Number(iStr), d = Number(dStr), j = i + d;
    const order = studio.arrangement().order.map((o) => o.name);
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    studio.reorderSections(order);
  });
  return { render };
}

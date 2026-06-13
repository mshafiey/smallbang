// packages/studio/src/view/arrangementView.ts
import type { Studio } from "../studio";
// Thin DOM: section chips with up/down buttons that call studio.reorderSections(...).
export function mountArrangement(el: HTMLElement, studio: Studio): void {
  el.innerHTML = "";
  const names = studio.arrangement().order.map((o) => o.name);
  names.forEach((name, i) => {
    const chip = document.createElement("div"); chip.className = "sb-chip";
    chip.setAttribute("data-section", name);
    const label = document.createElement("span"); label.textContent = name; chip.appendChild(label);

    const up = document.createElement("button"); up.textContent = "↑"; up.disabled = i === 0;
    up.onclick = () => { const next = [...names]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; studio.reorderSections(next); };
    chip.appendChild(up);

    const down = document.createElement("button"); down.textContent = "↓"; down.disabled = i === names.length - 1;
    down.onclick = () => { const next = [...names]; [next[i + 1], next[i]] = [next[i], next[i + 1]]; studio.reorderSections(next); };
    chip.appendChild(down);

    el.appendChild(chip);
  });
}

// packages/studio/src/view/pianoView.ts
import type { Studio } from "../studio";
// Thin DOM: a block per note; click removes. (Pitch drag / add wired by E5's richer view.)
export function mountPiano(el: HTMLElement, studio: Studio): void {
  el.innerHTML = "";
  studio.piano().sections.forEach((sec, si) => {
    sec.notes.forEach((n, ni) => {
      const b = document.createElement("button");
      b.setAttribute("data-note", `${si}.${ni}`);
      b.textContent = `${n.pitch}@${n.step}`;
      b.disabled = !n.editable;
      b.onclick = () => studio.removeNote(si, ni);
      el.appendChild(b);
    });
  });
}

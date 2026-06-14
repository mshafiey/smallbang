import type { Studio } from "@track/studio";

// A compact pitch grid: rows are MIDI pitches present in the section, columns are steps. Click a
// note block then use ↑/↓ via the +/- controls to change pitch (setNotePitch); click ✕ to remove.
export function mountPiano(el: HTMLElement, studio: Studio): { render(): void } {
  function render(): void {
    const p = studio.piano();
    el.innerHTML = p.sections.map((sec, si) => {
      if (sec.notes.length === 0) return `<div class="rname">[${sec.name}] — no pitched notes</div>`;
      const rows = sec.notes.map((n, ni) =>
        `<div class="prow"><span class="rname">${n.row} @${n.step}</span>` +
        `<span class="pnote ${n.editable ? "" : "locked"}">midi ${n.pitch}</span>` +
        (n.editable
          ? `<button data-p="${si}.${ni}.up">▲</button><button data-p="${si}.${ni}.dn">▼</button><button data-p="${si}.${ni}.rm">✕</button>`
          : `<span class="chip">✎ edit in code</span>`) +
        `</div>`).join("");
      return `<div class="rname">[${sec.name}]</div>${rows}`;
    }).join("");
  }
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button[data-p]") as HTMLButtonElement | null;
    if (!b) return;
    const [si, ni, op] = b.dataset.p!.split(".");
    const s = Number(si), n = Number(ni);
    const note = studio.piano().sections[s].notes[n];
    if (op === "up") studio.setNotePitch(s, n, note.pitch + 1);
    else if (op === "dn") studio.setNotePitch(s, n, note.pitch - 1);
    else if (op === "rm") studio.removeNote(s, n);
  });
  return { render };
}

import type { Studio } from "../../studio";

// Section building + play order. Top: one card per section (repeat stepper, duplicate, delete —
// delete hidden on the last section) and an add button. Bottom: the play-order strip — blocks are
// index-keyed (the same section may play several times), drag-reorders, ✕ removes an entry, and
// ＋ play opens a section picker that appends one more pass.
export function mountArrangement(el: HTMLElement, studio: Studio): { render(): void } {
  let dragIdx: number | null = null;
  let pickOpen = false;
  function render(): void {
    const a = studio.arrangement();
    const last = a.sections.length <= 1;
    el.innerHTML =
      `<div class="seccards">` + a.sections.map((s, i) =>
        `<div class="seccard"><span class="scname">${s.name}</span>` +
        `<span class="rep"><button class="rminus" data-i="${i}">−</button><span class="rval">x${s.repeat}</span><button class="rplus" data-i="${i}">+</button></span>` +
        `<button class="sdup" data-i="${i}" title="duplicate section">⧉</button>` +
        (last ? "" : `<button class="sdel" data-i="${i}" title="delete section">✕</button>`) +
        `</div>`).join("") +
      `<button class="saddsec">＋ Section</button></div>` +
      `<div class="blocks">` + a.order.map((o, i) =>
        `<div class="block" draggable="true" data-i="${i}"><span class="g">⠿</span> ${o.name}<button class="bdel" data-i="${i}" title="remove from order">✕</button></div>`).join("") +
      (pickOpen
        ? `<span class="addpick">` + a.sections.map((s) => `<button class="apick" data-name="${s.name}">${s.name}</button>`).join("") + `</span>`
        : `<button class="badd">＋ play…</button>`) +
      `</div><div class="phint">Sections: xN = plays N times · ⧉ duplicate · ✕ delete — Order: drag to reorder · ✕ remove · ＋ play adds another pass</div>`;
  }
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const i = Number(t.dataset.i ?? -1);
    const secs = () => studio.arrangement().sections;
    if (t.classList.contains("rminus")) { const s = secs()[i]; if (s) studio.setSectionRepeat(i, s.repeat - 1); }
    else if (t.classList.contains("rplus")) { const s = secs()[i]; if (s) studio.setSectionRepeat(i, s.repeat + 1); }
    else if (t.classList.contains("sdup")) studio.duplicateSection(i);
    else if (t.classList.contains("sdel")) studio.removeSection(i);
    else if (t.classList.contains("saddsec")) studio.addSection();
    else if (t.classList.contains("bdel")) studio.removePlay(i);
    else if (t.classList.contains("badd")) { pickOpen = true; render(); }
    else if (t.classList.contains("apick")) { pickOpen = false; studio.addPlay(t.dataset.name!); }
  });
  el.addEventListener("dragstart", (e) => {
    const b = (e.target as HTMLElement).closest(".block") as HTMLElement | null;
    dragIdx = b ? Number(b.dataset.i) : null;
  });
  el.addEventListener("dragover", (e) => { if (dragIdx != null) e.preventDefault(); });
  el.addEventListener("drop", (e) => {
    const b = (e.target as HTMLElement).closest(".block") as HTMLElement | null;
    const from = dragIdx; dragIdx = null;
    if (from == null || !b) return;
    const to = Number(b.dataset.i);
    if (to === from) return;
    e.preventDefault();
    const names = studio.arrangement().order.map((o) => o.name);
    const [moved] = names.splice(from, 1);
    names.splice(to > from ? to - 1 : to, 0, moved); // insert before the drop target
    studio.reorderSections(names);
  });
  return { render };
}

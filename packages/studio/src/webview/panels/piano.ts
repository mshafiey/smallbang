import type { Studio } from "../../studio";
import { midiToName } from "../../util/noteName";

// Pitch-grid: rows are semitones (min..max of the section's notes, padded), columns are steps.
// A note is a filled cell at (its pitch, its step). Click an empty cell in a note's step column to
// move that note's pitch; click a note's own cell to remove it. (No add — matches prior behavior.)
export function mountPiano(el: HTMLElement, studio: Studio): { render(): void } {
  let sectionIdx = 0;
  function render(): void {
    const p = studio.piano();
    if (p.sections.length === 0) { el.innerHTML = `<div class="rname">No sections</div>`; return; }
    if (sectionIdx >= p.sections.length) sectionIdx = 0;
    const sec = p.sections[sectionIdx];
    const tabs = `<div class="insts">` + p.sections.map((s, i) =>
      `<span class="chip ${i === sectionIdx ? "sel" : ""}" data-sec="${i}">${s.name}</span>`).join("") + `</div>`;
    if (sec.notes.length === 0) { el.innerHTML = `${tabs}<div class="rname">No pitched notes in [${sec.name}].</div>`; return; }
    const steps = p.steps;
    const pitches = sec.notes.map((n) => n.pitch);
    const lo = Math.min(...pitches) - 2, hi = Math.max(...pitches) + 2;
    const rows: string[] = [];
    for (let m = hi; m >= lo; m--) {
      const cells = Array.from({ length: steps }, (_v, s) => {
        const note = sec.notes.find((n) => n.step === s && n.pitch === m);
        const cls = note ? (note.editable ? "on" : "on locked") : "";
        return `<div class="pc ${cls}" data-cell="${s}.${m}"></div>`;
      }).join("");
      const name = midiToName(m);
      rows.push(`<div class="prow"><span class="pk ${name.includes("#") ? "sharp" : ""}">${name}</span>` +
        `<div class="plane" style="grid-template-columns:repeat(${steps},1fr)">${cells}</div></div>`);
    }
    el.innerHTML = `${tabs}<div class="proll">${rows.join("")}</div>` +
      `<div class="phint">Click an empty cell in a note's column to move its pitch · click a note to remove it</div>`;
  }
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const tab = t.closest("[data-sec]") as HTMLElement | null;
    if (tab) { sectionIdx = Number(tab.dataset.sec); render(); return; }
    const cell = t.closest(".pc[data-cell]") as HTMLElement | null;
    if (!cell) return;
    const [stepStr, midiStr] = cell.dataset.cell!.split(".");
    const step = Number(stepStr), midi = Number(midiStr);
    const sec = studio.piano().sections[sectionIdx];
    const ni = sec.notes.findIndex((n) => n.step === step && n.editable);
    if (ni < 0) return; // no editable note in this column (no add in v1)
    if (sec.notes[ni].pitch === midi) studio.removeNote(sectionIdx, ni);
    else studio.setNotePitch(sectionIdx, ni, midi);
  });
  return { render };
}

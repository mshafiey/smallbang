import type { Studio } from "../../studio";
import type { GridCell } from "../../model/gridModel";
import { midiToName, noteNameToMidi } from "../../util/noteName";

// Row-scoped piano roll: one pitched row is "active" at a time (picked via row chips), rendered as
// a full pitch lane (rows = semitones, columns = steps) driven directly by studio.grid(). Click an
// editable rest to add a note, click a note's own cell to delete it, click a different pitch in an
// occupied step to move it. An empty row still renders a drawable window (centered on the scale
// root) instead of a dead "no notes" message.
export function mountPiano(el: HTMLElement, studio: Studio): { render(): void } {
  let sectionIdx = 0;
  let rowKey: number | null = null; // real grid row index of the active pitched row; null = default (first)
  let activeRealRow = 0; // kept in sync with the last render so the click handler maps to the right row

  // A hold ("_") cell visually extends the nearest preceding note cell. Returns that note's pitch,
  // or undefined if there is no preceding note (malformed/unreachable in practice).
  function tiePitchAt(cells: GridCell[], step: number): number | undefined {
    for (let j = step - 1; j >= 0; j--) {
      if (cells[j].value === "note" && cells[j].pitch != null) return cells[j].pitch;
    }
    return undefined;
  }

  function render(): void {
    const g = studio.grid();
    if (g.sections.length === 0) { el.innerHTML = `<div class="rname">No sections</div>`; return; }
    if (sectionIdx >= g.sections.length) sectionIdx = 0;
    const sec = g.sections[sectionIdx];
    const tabs = `<div class="insts">` + g.sections.map((s, i) =>
      `<span class="chip ${i === sectionIdx ? "sel" : ""}" data-sec="${i}">${s.name}</span>`).join("") + `</div>`;

    const pitchedRows = sec.rows.map((r, i) => ({ r, i })).filter((x) => x.r.kind === "pitched");
    if (pitchedRows.length === 0) {
      el.innerHTML = `${tabs}<div class="rname">No pitched rows in [${sec.name}].</div>`;
      return;
    }
    const active = pitchedRows.find((x) => x.i === rowKey) ?? pitchedRows[0];
    activeRealRow = active.i;
    const row = active.r;

    const rowChips = `<div class="insts">` + pitchedRows.map((x) =>
      `<span class="chip ${x.i === active.i ? "sel" : ""}" data-row="${x.i}">${x.r.name}</span>`).join("") + `</div>`;

    const steps = g.steps;
    const pitches = row.cells.filter((c) => c.value === "note" && c.pitch != null).map((c) => c.pitch as number);
    let lo: number, hi: number;
    if (pitches.length > 0) { lo = Math.min(...pitches) - 2; hi = Math.max(...pitches) + 2; }
    else {
      const root = g.scale ? noteNameToMidi(g.scale.root, 3) : 60;
      lo = root - 12; hi = root + 12;
    }

    const lanes: string[] = [];
    for (let m = hi; m >= lo; m--) {
      const cells = Array.from({ length: steps }, (_v, s) => {
        const cell = row.cells[s];
        let cls = "pc";
        let handle = "";
        if (cell.value === "note" && cell.pitch === m) {
          cls += cell.editable ? " on" : " on locked";
          if (cell.editable) handle = `<span class="pc-h"></span>`;
        } else if (cell.display === "_" && tiePitchAt(row.cells, s) === m) {
          cls += " on tie";
        }
        return `<div class="${cls}" data-cell="${s}.${m}">${handle}</div>`;
      }).join("");
      const name = midiToName(m);
      lanes.push(`<div class="prow"><span class="pk ${name.includes("#") ? "sharp" : ""}">${name}</span>` +
        `<div class="plane" style="grid-template-columns:repeat(${steps},1fr)">${cells}</div></div>`);
    }
    el.innerHTML = `${tabs}${rowChips}<div class="proll">${lanes.join("")}</div>` +
      `<div class="phint">Click empty = add · click a note = remove · click another pitch in a note's step = move · drag right edge = length</div>`;
  }

  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const secChip = t.closest("[data-sec]") as HTMLElement | null;
    if (secChip) { sectionIdx = Number(secChip.dataset.sec); rowKey = null; render(); return; }
    const rowChip = t.closest("[data-row]") as HTMLElement | null;
    if (rowChip) { rowKey = Number(rowChip.dataset.row); render(); return; }
    const cellEl = t.closest(".pc[data-cell]") as HTMLElement | null;
    if (!cellEl) return;
    const [stepStr, midiStr] = cellEl.dataset.cell!.split(".");
    const step = Number(stepStr), midi = Number(midiStr);
    const g = studio.grid();
    const cell = g.sections[sectionIdx]?.rows[activeRealRow]?.cells[step];
    if (!cell) return;
    if (cell.value === "rest" && cell.editable) { studio.addNote(sectionIdx, activeRealRow, step, midi); return; }
    if (cell.value === "note" && cell.editable && cell.pitch === midi) { studio.toggleCell(sectionIdx, activeRealRow, step); return; }
    if (cell.value === "note" && cell.editable && cell.pitch !== midi) { studio.setCellPitch(sectionIdx, activeRealRow, step, midi); return; }
    // locked note, hold cell, or anything else: no-op.
  });
  return { render };
}

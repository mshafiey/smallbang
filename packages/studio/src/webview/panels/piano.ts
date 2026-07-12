import type { Studio } from "../../studio";
import type { GridCell } from "../../model/gridModel";
import { midiToName, noteNameToMidi } from "../../util/noteName";
import { inScale, rootPc, scalePcs, snapToScale } from "../../util/harmony";

// Row-scoped piano roll: one pitched row is "active" at a time (picked via row chips), rendered as
// a full pitch lane (rows = semitones, columns = steps) driven directly by studio.grid(). Click an
// editable rest to add a note, click a note's own cell to delete it, click a different pitch in an
// occupied step to move it. An empty row still renders a drawable window (centered on the scale
// root) instead of a dead "no notes" message.
export function mountPiano(el: HTMLElement, studio: Studio): { render(): void } {
  let sectionIdx = 0;
  let rowKey: number | null = null; // real grid row index of the active pitched row; null = default (first)
  let activeRealRow = 0; // kept in sync with the last render so the click handler maps to the right row
  let snapOn = true;                       // snap-to-scale; only meaningful with a usable scale
  let brush: "note" | "chord" = "note";    // what a click paints

  // Stable pitch window per (section,row): recomputing min/max on every edit made lanes pop in and
  // out under the cursor (adds near an edge grew the window, deletes shrank it). Computed once per
  // row visit — content ±2 headroom, widened to at least an octave around the scale root (or C4) so
  // the root lanes and in-key tinting are always on screen — then only ever EXPANDED (never shrunk)
  // when a pitch lands outside it (e.g. an external text edit).
  const winByRow = new Map<string, { lo: number; hi: number }>();

  // A hold ("_") cell visually extends the nearest preceding note cell — ALL of its pitches
  // (a chord's hold extends the whole chord). Empty array when there is no preceding note.
  function tiePitchesAt(cells: GridCell[], step: number): number[] {
    for (let j = step - 1; j >= 0; j--) {
      if (cells[j].value === "note") return cells[j].pitches ?? (cells[j].pitch != null ? [cells[j].pitch!] : []);
    }
    return [];
  }

  function render(): void {
    const g = studio.grid();
    if (g.sections.length === 0) { el.innerHTML = `<div class="rname">No sections</div>`; return; }
    if (sectionIdx >= g.sections.length) sectionIdx = 0;
    const sec = g.sections[sectionIdx];
    const tabs = `<div class="insts">` + g.sections.map((s, i) =>
      `<span class="chip ${i === sectionIdx ? "sel" : ""}" data-sec="${i}">${s.name}</span>`).join("") + `</div>`;

    // Content-based row kind means a fresh all-rest row classifies "drum" — but if its instrument
    // is synth-voiced it belongs here (that's where the user will draw its first notes).
    const synthNames = new Set(studio.inspector().instruments.filter((i) => i.source !== "sample").map((i) => i.name));
    const pitchedRows = sec.rows.map((r, i) => ({ r, i })).filter((x) => x.r.kind === "pitched" || synthNames.has(x.r.name));
    if (pitchedRows.length === 0) {
      el.innerHTML = `${tabs}<div class="rname">No pitched rows in [${sec.name}].</div>`;
      return;
    }
    const active = pitchedRows.find((x) => x.i === rowKey) ?? pitchedRows[0];
    activeRealRow = active.i;
    const row = active.r;

    const rowChips = `<div class="insts">` + pitchedRows.map((x) =>
      `<span class="chip ${x.i === active.i ? "sel" : ""}" data-row="${x.i}">${x.r.name}</span>`).join("") + `</div>`;
    const scaleUsable = scalePcs(g.scale) !== null;
    const toolbar = `<div class="insts ptools">` +
      `<span class="chip ${brush === "note" ? "sel" : ""}" data-brush="note">Note</span>` +
      `<span class="chip ${brush === "chord" ? "sel" : ""}" data-brush="chord">Chord</span>` +
      (scaleUsable ? `<span class="chip ${snapOn ? "sel" : ""}" data-snap>Snap</span>` : "") +
      (g.scale ? `<span class="chip key">${g.scale.root} ${g.scale.flavour}</span>` : "") +
      `</div>`;

    const steps = g.steps;
    const pitches = row.cells.flatMap((c) => (c.value === "note" ? c.pitches ?? (c.pitch != null ? [c.pitch] : []) : []));
    const anchor = g.scale ? noteNameToMidi(g.scale.root, 3) : 60;
    const winKey = `${sectionIdx}.${active.i}`;
    let win = winByRow.get(winKey);
    if (!win) {
      win = pitches.length > 0
        ? { lo: Math.min(Math.min(...pitches) - 2, anchor - 12), hi: Math.max(Math.max(...pitches) + 2, anchor + 12) }
        : { lo: anchor - 12, hi: anchor + 12 };
      winByRow.set(winKey, win);
    } else if (pitches.length > 0) {
      win.lo = Math.min(win.lo, Math.min(...pitches));
      win.hi = Math.max(win.hi, Math.max(...pitches));
    }
    const lo = win.lo, hi = win.hi;

    const lanes: string[] = [];
    const pcs = scalePcs(g.scale);
    const root = rootPc(g.scale);
    for (let m = hi; m >= lo; m--) {
      const laneIn = pcs !== null && inScale(m, g.scale);
      const laneRoot = root !== null && ((m % 12) + 12) % 12 === root;
      const laneCls = laneIn ? (laneRoot ? " ins rt" : " ins") : "";
      const cells = Array.from({ length: steps }, (_v, s) => {
        const cell = row.cells[s];
        let cls = "pc" + laneCls;
        let handle = "";
        let title = "";
        const chord = cell.value === "note" && (cell.pitches?.length ?? 0) > 1;
        if (chord && cell.pitches!.includes(m)) {
          cls += cell.chordEditable ? " on chord" : " on locked chord";
        } else if (!chord && cell.value === "note" && cell.pitch === m) {
          cls += cell.editable ? " on" : " on locked";
          if (cell.editable) handle = `<span class="pc-h"></span>`;
        } else if (cell.display === "_" && tiePitchesAt(row.cells, s).includes(m)) {
          cls += " on tie";
        } else if (cell.value === "hit" || cell.value === "accent" || cell.value === "ghost") {
          // A drum hit painted onto this (synth-voiced) row via the Step grid: it has no pitch, so
          // it renders blank in every lane and the click handler no-ops by design. Mark it so it
          // doesn't look like a dead/broken cell — editing it stays in the Step grid.
          cls += " beat";
          title = ` title="beat hit — edit in the Step grid"`;
        }
        return `<div class="${cls}" data-cell="${s}.${m}"${title}>${handle}</div>`;
      }).join("");
      const name = midiToName(m);
      lanes.push(`<div class="prow"><span class="pk ${name.includes("#") ? "sharp" : ""}${laneCls}">${name}</span>` +
        `<div class="plane" style="grid-template-columns:repeat(${steps},1fr)">${cells}</div></div>`);
    }
    el.innerHTML = `${tabs}${rowChips}${toolbar}<div class="proll">${lanes.join("")}</div>` +
      `<div class="phint">${brush === "chord"
        ? "Chord brush: click empty = triad · click a note = make it a chord · click a chord = remove it"
        : "Click empty = add · click a note = remove · click another pitch in a note's step = move · drag right edge = length"}</div>`;
  }

  // In-flight pointer drag on a note: "move" (drag the body vertically to re-pitch) or "resize"
  // (drag the .pc-h right-edge handle to extend/shrink the gate). pointer-move only tracks the
  // dropped-onto data-cell; the ONE studio call is made on pointer-up. `moved` reflects whether the
  // tracked value currently differs from the gesture's start — mirrors grid.ts / timeline.ts.
  interface DragState { kind: "move" | "resize"; si: number; ri: number; step: number; startMidi: number; dropMidi: number; dropStep: number; moved: boolean }
  let drag: DragState | null = null;
  // A drag that commits (moved) must not ALSO let its trailing click re-run the click handler's own
  // add/delete/move logic — one action per gesture. One-shot flag consumed by the click handler;
  // also released on a timer so a stray commit-without-a-following-click can't wedge it permanently.
  let suppressClick = false;

  // The one place snap policy lives: pass a candidate pitch through the scale when Snap is on.
  function placed(midi: number): number {
    const scale = studio.grid().scale;
    return snapOn && scalePcs(scale) !== null ? snapToScale(midi, scale) : midi;
  }

  function cellAt(t: EventTarget | null): { step: number; midi: number } | null {
    const c = (t as HTMLElement)?.closest?.(".pc[data-cell]") as HTMLElement | null;
    if (!c) return null;
    const [s, m] = c.dataset.cell!.split(".");
    return { step: Number(s), midi: Number(m) };
  }

  function onPointerMove(e: Event): void {
    if (!drag) return;
    const hit = cellAt((e as MouseEvent).target);
    if (!hit) return;
    if (drag.kind === "move") { drag.dropMidi = hit.midi; drag.moved = hit.midi !== drag.startMidi; }
    else { drag.dropStep = hit.step; drag.moved = hit.step !== drag.step; }
  }

  function detachDragListeners(): void {
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
  }

  function onPointerUp(): void {
    detachDragListeners();
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) return; // sub-threshold gesture: let the trailing click run the Task 8 behavior.
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    if (d.kind === "resize") { studio.setGate(d.si, d.ri, d.step, Math.max(1, d.dropStep - d.step + 1)); return; }
    const drop = placed(d.dropMidi);
    if (drop !== d.startMidi) studio.setCellPitch(d.si, d.ri, d.step, drop);
  }

  // A cancelled pointer (touch scroll steal, window blur) must discard the drag entirely — otherwise
  // the armed state + window listeners would commit a stale edit on a LATER unrelated pointerup.
  function onPointerCancel(): void {
    detachDragListeners();
    drag = null;
  }

  el.addEventListener("pointerdown", (e) => {
    if ((e as PointerEvent).button !== 0) return; // only a primary press arms a drag
    if (brush === "chord") return; // chord brush has no drag semantics
    const t = e.target as HTMLElement;
    const cellEl = t.closest(".pc.on[data-cell]") as HTMLElement | null;
    if (!cellEl) return;
    const [stepStr, midiStr] = cellEl.dataset.cell!.split(".");
    const step = Number(stepStr), midi = Number(midiStr);
    const g = studio.grid();
    const cell = g.sections[sectionIdx]?.rows[activeRealRow]?.cells[step];
    // Only an editable NOTE cell can be dragged — a locked note or a tied "_" continuation (which
    // also renders with the "on" class) must not arm a drag.
    if (!cell || !cell.editable || cell.value !== "note") return;
    const kind: "move" | "resize" = t.closest(".pc-h") ? "resize" : "move";
    drag = { kind, si: sectionIdx, ri: activeRealRow, step, startMidi: midi, dropMidi: midi, dropStep: step, moved: false };
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
  });
  // Listened on `el` (not window): the pointer only needs tracking while over the roll's own cells,
  // and bubbling within el's subtree works even when el is detached from the document (tests don't
  // append it) — unlike window-level listeners, which require real document attachment to receive
  // bubbled events from a child.
  el.addEventListener("pointermove", onPointerMove);

  el.addEventListener("click", (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const t = e.target as HTMLElement;
    const secChip = t.closest("[data-sec]") as HTMLElement | null;
    if (secChip) { sectionIdx = Number(secChip.dataset.sec); rowKey = null; render(); return; }
    const rowChip = t.closest("[data-row]") as HTMLElement | null;
    if (rowChip) { rowKey = Number(rowChip.dataset.row); render(); return; }
    const brushChip = t.closest("[data-brush]") as HTMLElement | null;
    if (brushChip) { brush = brushChip.dataset.brush as "note" | "chord"; render(); return; }
    if (t.closest("[data-snap]")) { snapOn = !snapOn; render(); return; }
    const cellEl = t.closest(".pc[data-cell]") as HTMLElement | null;
    if (!cellEl) return;
    const [stepStr, midiStr] = cellEl.dataset.cell!.split(".");
    const step = Number(stepStr), midi = Number(midiStr);
    const g = studio.grid();
    const cell = g.sections[sectionIdx]?.rows[activeRealRow]?.cells[step];
    if (!cell) return;
    if (brush === "chord") {
      if (cell.value === "rest" && cell.editable) { studio.addChord(sectionIdx, activeRealRow, step, placed(midi)); return; }
      if (cell.value === "note" && cell.editable) { studio.chordizeNote(sectionIdx, activeRealRow, step); return; }
      if (cell.chordEditable) { studio.removeChord(sectionIdx, activeRealRow, step); return; }
      return; // chord brush: locked/tie/beat cells stay inert
    }
    if (cell.value === "rest" && cell.editable) { studio.addNote(sectionIdx, activeRealRow, step, placed(midi)); return; }
    if (cell.value === "note" && cell.editable && cell.pitch === midi) { studio.toggleCell(sectionIdx, activeRealRow, step); return; }
    if (cell.value === "note" && cell.editable && cell.pitch !== midi) {
      // Snap can collapse the target back onto the note's own pitch — that's a no-op, not an edit.
      const p = placed(midi);
      if (p !== cell.pitch) studio.setCellPitch(sectionIdx, activeRealRow, step, p);
      return;
    }
    // locked note, hold cell, or anything else: no-op.
  });
  return { render };
}

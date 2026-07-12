// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountPiano } from "./piano";
import { createStudio } from "../../studio";

const studioFromText = (text: string) => {
  const s = createStudio({ onEdit: () => {} });
  s.setText(text);
  return s;
};

// lead row: C4 note, rest, E4 note, rest (steps 0..3). All editable.
function leadRow(overrides: Partial<{ editable: boolean }> = {}) {
  const editable = overrides.editable ?? true;
  return {
    name: "lead", kind: "pitched" as const,
    cells: [
      { value: "note", display: "", editable, pitch: 60 }, // C4
      { value: "rest", display: ".", editable: true },
      { value: "note", display: "", editable, pitch: 64 }, // E4
      { value: "rest", display: ".", editable: true },
    ],
  };
}

function fakeStudio(overrides: Partial<any> = {}) {
  return {
    grid: () => ({ steps: 4, sections: [{ name: "a", rows: [leadRow()] }] }),
    inspector: () => ({ instruments: [] }),
    addNote: vi.fn(), toggleCell: vi.fn(), setCellPitch: vi.fn(), setGate: vi.fn(),
    ...overrides,
  } as any;
}

describe("mountPiano row-scoped roll", () => {
  it("clicking an empty cell adds a note at that pitch and step", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountPiano(el, s).render();
    // step 1 is a rest; midi 62 (D4) falls within the C4..E4 +/-2 window.
    (el.querySelector(`.pc[data-cell="1.62"]`) as HTMLElement).click();
    expect(s.addNote).toHaveBeenCalledWith(0, 0, 1, 62);
    expect(s.toggleCell).not.toHaveBeenCalled();
    expect(s.setCellPitch).not.toHaveBeenCalled();
  });

  it("clicking a note deletes it (toggleCell)", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountPiano(el, s).render();
    (el.querySelector(`.pc.on[data-cell="0.60"]`) as HTMLElement).click();
    expect(s.toggleCell).toHaveBeenCalledWith(0, 0, 0);
    expect(s.addNote).not.toHaveBeenCalled();
    expect(s.setCellPitch).not.toHaveBeenCalled();
  });

  it("clicking a different pitch in an occupied step moves the note (setCellPitch)", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountPiano(el, s).render();
    // step 0 holds C4 (60); click a different pitch (64) in the same step column.
    (el.querySelector(`.pc[data-cell="0.64"]`) as HTMLElement).click();
    expect(s.setCellPitch).toHaveBeenCalledWith(0, 0, 0, 64);
    expect(s.addNote).not.toHaveBeenCalled();
    expect(s.toggleCell).not.toHaveBeenCalled();
  });

  it("renders a drawable window for an empty row centered on the scale root", () => {
    const el = document.createElement("div");
    const emptyRow = { name: "lead", kind: "pitched" as const, cells: [
      { value: "rest", display: ".", editable: true },
      { value: "rest", display: ".", editable: true },
    ] };
    const s = fakeStudio({
      grid: () => ({ steps: 2, scale: { root: "A", flavour: "minor" },
        sections: [{ name: "a", rows: [emptyRow] }] }),
    });
    mountPiano(el, s).render();
    // root = noteNameToMidi("A", 3) = 57
    expect(el.querySelector(`.pc[data-cell="0.57"]`)).toBeTruthy();
    expect(el.querySelector(`.pc[data-cell="1.57"]`)).toBeTruthy();
    expect(el.textContent).not.toContain("No pitched notes");
    expect(el.textContent).not.toContain("No pitched rows");
  });

  it("the row picker switches the active pitched row", () => {
    const el = document.createElement("div");
    const bassRow = { name: "bass", kind: "pitched" as const, cells: [
      { value: "note", display: "", editable: true, pitch: 43 }, // G2
      { value: "rest", display: ".", editable: true },
      { value: "rest", display: ".", editable: true },
      { value: "rest", display: ".", editable: true },
    ] };
    const s = fakeStudio({
      grid: () => ({ steps: 4, sections: [{ name: "a", rows: [
        { name: "kick", kind: "drum" as const, cells: [] },
        leadRow(),
        bassRow,
      ] }] }),
    });
    mountPiano(el, s).render();
    // real row indices: kick=0 (excluded), lead=1, bass=2.
    expect(el.querySelector(`[data-row="1"]`)).toBeTruthy();
    expect(el.querySelector(`[data-row="2"]`)).toBeTruthy();
    expect(el.querySelector(`.pc.on[data-cell="0.60"]`)).toBeTruthy(); // lead active by default
    (el.querySelector(`[data-row="2"]`) as HTMLElement).click();
    expect(el.querySelector(`[data-row="2"]`)!.classList.contains("sel")).toBe(true);
    expect(el.querySelector(`.pc.on[data-cell="0.43"]`)).toBeTruthy(); // bass now active
    (el.querySelector(`.pc.on[data-cell="0.43"]`) as HTMLElement).click();
    expect(s.toggleCell).toHaveBeenCalledWith(0, 2, 0); // clicked against the real row index
  });

  it("shows a message and nothing else when the section has no pitched rows", () => {
    const el = document.createElement("div");
    const s = fakeStudio({
      grid: () => ({ steps: 4, sections: [{ name: "drums", rows: [
        { name: "kick", kind: "drum" as const, cells: [{ value: "hit", display: "x", editable: true }] },
      ] }] }),
    });
    mountPiano(el, s).render();
    expect(el.textContent).toContain("No pitched rows in [drums]");
    expect(el.querySelector(".pc")).toBeNull();
  });

  it("renders a hold cell as a tied continuation of the nearest preceding note", () => {
    const el = document.createElement("div");
    const row = { name: "lead", kind: "pitched" as const, cells: [
      { value: "note", display: "", editable: true, pitch: 60 },
      { value: "other", display: "_", editable: false },
      { value: "rest", display: ".", editable: true },
    ] };
    const s = fakeStudio({ grid: () => ({ steps: 3, sections: [{ name: "a", rows: [row] }] }) });
    mountPiano(el, s).render();
    const tieCell = el.querySelector(`.pc[data-cell="1.60"]`) as HTMLElement;
    expect(tieCell.classList.contains("on")).toBe(true);
    expect(tieCell.classList.contains("tie")).toBe(true);
  });

  it("does not act on a locked note cell", () => {
    const el = document.createElement("div");
    const row = leadRow({ editable: false });
    const s = fakeStudio({ grid: () => ({ steps: 4, sections: [{ name: "a", rows: [row] }] }) });
    mountPiano(el, s).render();
    const cell = el.querySelector(`.pc[data-cell="0.60"]`) as HTMLElement;
    expect(cell.classList.contains("locked")).toBe(true);
    cell.click();
    expect(s.toggleCell).not.toHaveBeenCalled();
    (el.querySelector(`.pc[data-cell="0.64"]`) as HTMLElement).click();
    expect(s.setCellPitch).not.toHaveBeenCalled();
  });

  it("includes a resize handle on editable note cells only", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountPiano(el, s).render();
    const noteCell = el.querySelector(`.pc.on[data-cell="0.60"]`) as HTMLElement;
    expect(noteCell.querySelector(".pc-h")).toBeTruthy();
    const emptyCell = el.querySelector(`.pc[data-cell="1.62"]`) as HTMLElement;
    expect(emptyCell.querySelector(".pc-h")).toBeNull();
  });

  it("an empty row with NO scale centers the window on C4 (48..72)", () => {
    const el = document.createElement("div");
    const emptyRow = { name: "lead", kind: "pitched" as const, cells: [
      { value: "rest", display: ".", editable: true },
    ] };
    const s = fakeStudio({ grid: () => ({ steps: 1, sections: [{ name: "a", rows: [emptyRow] }] }) });
    mountPiano(el, s).render();
    expect(el.querySelector(`.pc[data-cell="0.48"]`)).toBeTruthy(); // lo = 60-12
    expect(el.querySelector(`.pc[data-cell="0.72"]`)).toBeTruthy(); // hi = 60+12
    expect(el.querySelector(`.pc[data-cell="0.47"]`)).toBeNull();
    expect(el.querySelector(`.pc[data-cell="0.73"]`)).toBeNull();
  });

  it("clicking a tie cell does nothing", () => {
    const el = document.createElement("div");
    const row = { name: "lead", kind: "pitched" as const, cells: [
      { value: "note", display: "", editable: true, pitch: 60 },
      { value: "other", display: "_", editable: false },
      { value: "rest", display: ".", editable: true },
    ] };
    const s = fakeStudio({ grid: () => ({ steps: 3, sections: [{ name: "a", rows: [row] }] }) });
    mountPiano(el, s).render();
    (el.querySelector(`.pc.tie[data-cell="1.60"]`) as HTMLElement).click();
    expect(s.addNote).not.toHaveBeenCalled();
    expect(s.toggleCell).not.toHaveBeenCalled();
    expect(s.setCellPitch).not.toHaveBeenCalled();
  });

  it("switching sections resets the active row to the new section's first pitched row", () => {
    const el = document.createElement("div");
    const bassRow = { name: "bass", kind: "pitched" as const, cells: [
      { value: "note", display: "", editable: true, pitch: 43 },
    ] };
    const otherRow = { name: "pad", kind: "pitched" as const, cells: [
      { value: "note", display: "", editable: true, pitch: 70 },
    ] };
    const s = fakeStudio({
      grid: () => ({ steps: 1, sections: [
        { name: "a", rows: [leadRow(), bassRow] },   // rows 0,1 pitched
        { name: "b", rows: [otherRow] },             // row 0 pitched
      ] }),
    });
    mountPiano(el, s).render();
    (el.querySelector(`[data-row="1"]`) as HTMLElement).click();          // activate bass (row 1) in section a
    expect(el.querySelector(`.pc.on[data-cell="0.43"]`)).toBeTruthy();
    (el.querySelector(`[data-sec="1"]`) as HTMLElement).click();          // switch to section b
    expect(el.querySelector(`.pc.on[data-cell="0.70"]`)).toBeTruthy();    // pad active (stale rowKey=1 discarded)
    (el.querySelector(`.pc.on[data-cell="0.70"]`) as HTMLElement).click();
    expect(s.toggleCell).toHaveBeenCalledWith(1, 0, 0);                   // section 1, REAL row 0
  });

  // jsdom has no PointerEvent; dispatch plain MouseEvents under the pointer-event names, same trick
  // as grid.test.ts / timeline.test.ts.
  describe("pointer drag: move pitch and resize duration", () => {
    it("a right-button drag does not arm — no edit on release", () => {
      const el = document.createElement("div");
      const s = fakeStudio();
      mountPiano(el, s).render();
      const body = el.querySelector(`.pc.on[data-cell="0.60"]`) as HTMLElement;
      const target = el.querySelector(`.pc[data-cell="0.63"]`) as HTMLElement;
      body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 2 }));
      target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 2 }));
      expect(s.setCellPitch).not.toHaveBeenCalled();
      expect(s.setGate).not.toHaveBeenCalled();
      expect(s.toggleCell).not.toHaveBeenCalled();
    });

    it("dragging a note vertically to another pitch row commits setCellPitch to the drop pitch", () => {
      const el = document.createElement("div");
      const s = fakeStudio();
      mountPiano(el, s).render();
      const body = el.querySelector(`.pc.on[data-cell="0.60"]`) as HTMLElement;
      const target = el.querySelector(`.pc[data-cell="0.63"]`) as HTMLElement;
      body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      expect(s.setCellPitch).toHaveBeenCalledWith(0, 0, 0, 63);
      expect(s.toggleCell).not.toHaveBeenCalled();
      expect(s.addNote).not.toHaveBeenCalled();
    });

    it("dragging a note's right-edge handle extends its gate to the drop step", () => {
      const el = document.createElement("div");
      const s = fakeStudio();
      mountPiano(el, s).render();
      const handle = el.querySelector(`.pc.on[data-cell="0.60"] .pc-h`) as HTMLElement;
      const target = el.querySelector(`.pc[data-cell="2.60"]`) as HTMLElement;
      handle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      expect(s.setGate).toHaveBeenCalledWith(0, 0, 0, 3);
      expect(s.setCellPitch).not.toHaveBeenCalled();
    });

    it("dragging the handle LEFT past the note clamps the gate to 1", () => {
      const el = document.createElement("div");
      const s = fakeStudio();
      mountPiano(el, s).render();
      // E4 note sits at step 2; drag its handle left onto step 0's column.
      const handle = el.querySelector(`.pc.on[data-cell="2.64"] .pc-h`) as HTMLElement;
      const target = el.querySelector(`.pc[data-cell="0.64"]`) as HTMLElement;
      handle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      expect(s.setGate).toHaveBeenCalledWith(0, 0, 2, 1); // 0-2+1 = -1 → clamped to 1
    });

    it("a press without movement falls through to the click behavior (delete via toggleCell)", () => {
      const el = document.createElement("div");
      const s = fakeStudio();
      mountPiano(el, s).render();
      const body = el.querySelector(`.pc.on[data-cell="0.60"]`) as HTMLElement;
      body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      // Real browsers fire a trailing click after pointerup for the same gesture; jsdom doesn't
      // synthesize one from dispatched pointer events, so simulate it explicitly.
      body.click();
      expect(s.toggleCell).toHaveBeenCalledWith(0, 0, 0);
      expect(s.setCellPitch).not.toHaveBeenCalled();
      expect(s.setGate).not.toHaveBeenCalled();
    });

    it("a cancelled drag discards state — a later stray pointerup commits nothing", () => {
      const el = document.createElement("div");
      const s = fakeStudio();
      mountPiano(el, s).render();
      const body = el.querySelector(`.pc.on[data-cell="0.60"]`) as HTMLElement;
      const target = el.querySelector(`.pc[data-cell="0.63"]`) as HTMLElement;
      body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointercancel", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true })); // unrelated later pointerup
      expect(s.setCellPitch).not.toHaveBeenCalled();
      expect(s.toggleCell).not.toHaveBeenCalled();
      expect(s.setGate).not.toHaveBeenCalled();
    });
  });

  it("an all-rest row for a synth-voiced instrument appears in the row picker", () => {
    // row "pad . . . ." parses as kind=drum (no pitched steps) but inst pad is synth-voiced
    const s = studioFromText("steps 4\n\ninst pad = preset softpad\n\n[a]\npad . . . .");
    const el = document.createElement("div");
    mountPiano(el, s).render();
    const chips = [...el.querySelectorAll("[data-row]")].map((c) => c.textContent);
    expect(chips).toContain("pad");
  });
  it("a sample-voiced instrument's drum row stays out of the row picker", () => {
    const s = studioFromText("steps 4\n\ninst kick = preset kick808\ninst lead = saw\n\n[a]\nkick x . x .\nlead C3 . . .");
    const el = document.createElement("div");
    mountPiano(el, s).render();
    const chips = [...el.querySelectorAll("[data-row]")].map((c) => c.textContent);
    expect(chips).toContain("lead");
    expect(chips).not.toContain("kick");
  });

  it("a drum-hit cell on a synth-voiced row shows the beat affordance in every pitch lane", () => {
    // "lead x . C3 ." — step 0 is a drum hit painted onto the synth row via the Step grid.
    const s = studioFromText("steps 4\n\ninst lead = saw\n\n[a]\nlead x . C3 .");
    const el = document.createElement("div");
    mountPiano(el, s).render();
    const step0Cells = [...el.querySelectorAll('.pc[data-cell^="0."]')] as HTMLElement[];
    expect(step0Cells.length).toBeGreaterThan(0);
    for (const c of step0Cells) {
      expect(c.classList.contains("beat")).toBe(true);
      expect(c.getAttribute("title")).toBe("beat hit — edit in the Step grid");
    }
    const step1Cells = [...el.querySelectorAll('.pc[data-cell^="1."]')] as HTMLElement[];
    expect(step1Cells.length).toBeGreaterThan(0);
    for (const c of step1Cells) {
      expect(c.classList.contains("beat")).toBe(false);
      expect(c.hasAttribute("title")).toBe(false);
    }
  });

  describe("harmony rendering", () => {
    it("in-key lanes get ins, the root lane rt (A minor)", () => {
      const s = studioFromText("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      const el = document.createElement("div");
      mountPiano(el, s).render();
      const pk = (name: string) => [...el.querySelectorAll(".pk")].find((k) => k.textContent === name)!;
      expect(pk("A4").classList.contains("ins")).toBe(true);
      expect(pk("A4").classList.contains("rt")).toBe(true);
      expect(pk("B4").classList.contains("ins")).toBe(true);
      expect(pk("A#4").classList.contains("ins")).toBe(false);
      // cells on the root lane are marked too
      expect(el.querySelector('.pc.rt[data-cell="1.69"]')).toBeTruthy();
    });
    it("no scale -> no ins/rt anywhere", () => {
      const s = studioFromText("steps 4\n\n[a]\nlead A4 . . .");
      const el = document.createElement("div");
      mountPiano(el, s).render();
      expect(el.querySelector(".ins")).toBeNull();
      expect(el.querySelector(".rt")).toBeNull();
    });
    it("a chord renders every pitch as on chord, and its tie extends all pitches", () => {
      const s = studioFromText("steps 4\n\n[a]\nlead C4+E4+G4 _ . .");
      const el = document.createElement("div");
      mountPiano(el, s).render();
      for (const m of [60, 64, 67]) {
        expect(el.querySelector(`.pc.on.chord[data-cell="0.${m}"]`)).toBeTruthy();
        expect(el.querySelector(`.pc.on.tie[data-cell="1.${m}"]`)).toBeTruthy();
      }
      // chords have no resize handle in this slice
      expect(el.querySelector(".pc.chord .pc-h")).toBeNull();
    });
    it("a rolled chord renders locked", () => {
      const s = studioFromText("steps 4\n\n[a]\nlead C4+E4+G4*2 . . .");
      const el = document.createElement("div");
      mountPiano(el, s).render();
      expect(el.querySelector('.pc.on.locked.chord[data-cell="0.64"]')).toBeTruthy();
    });
    it("the pitch window spans all chord pitches", () => {
      const s = studioFromText("steps 4\n\n[a]\nlead C4+E4+G4 . . .");
      const el = document.createElement("div");
      mountPiano(el, s).render();
      const names = [...el.querySelectorAll(".pk")].map((k) => k.textContent);
      expect(names).toContain("G4"); // 67 + 2 headroom = 69 top; G4 must be visible
      expect(names).toContain("A4");
    });
  });

  describe("stable pitch window", () => {
    it("lane set is stable across an in-window edit", () => {
      const s = studioFromText("steps 4\nscale A minor\n\n[a]\nlead C4 . . .");
      const el = document.createElement("div");
      const m = mountPiano(el, s);
      m.render();
      const before = [...el.querySelectorAll(".pk")].map((k) => k.textContent);
      s.setText("steps 4\nscale A minor\n\n[a]\nlead C4 . E4 .");
      m.render();
      const after = [...el.querySelectorAll(".pk")].map((k) => k.textContent);
      expect(after).toEqual(before);
    });

    it("lane set does not shrink when an extreme note is removed", () => {
      const s = studioFromText("steps 4\nscale A minor\n\n[a]\nlead C4 . E4 .");
      const el = document.createElement("div");
      const m = mountPiano(el, s);
      m.render();
      const before = [...el.querySelectorAll(".pk")].map((k) => k.textContent);
      s.setText("steps 4\nscale A minor\n\n[a]\nlead C4 . . .");
      m.render();
      const after = [...el.querySelectorAll(".pk")].map((k) => k.textContent);
      expect(after).toEqual(before);
    });

    it("window expands (top) when a pitch lands outside it", () => {
      const s = studioFromText("steps 4\nscale A minor\n\n[a]\nlead C4 . . .");
      const el = document.createElement("div");
      const m = mountPiano(el, s);
      m.render();
      s.setText("steps 4\nscale A minor\n\n[a]\nlead C4 . C6 .");
      m.render();
      const names = [...el.querySelectorAll(".pk")].map((k) => k.textContent);
      expect(names).toContain("C6");
    });

    it("window always covers an octave around the scale root", () => {
      const s = studioFromText("steps 4\nscale A minor\n\n[a]\nlead C4 . . .");
      const el = document.createElement("div");
      const m = mountPiano(el, s);
      m.render();
      const names = [...el.querySelectorAll(".pk")].map((k) => k.textContent);
      expect(names).toContain("A3");
      expect(names).toContain("A4");
    });
  });

  describe("harmony toolbar + routing", () => {
    const roll = (text: string) => {
      const s: any = studioFromText(text);
      const el = document.createElement("div");
      const m = mountPiano(el, s);
      m.render();
      return { s, el, m };
    };
    it("toolbar renders brush chips + Snap + key chip when a scale exists", () => {
      const { el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      expect(el.querySelector('[data-brush="note"]')).toBeTruthy();
      expect(el.querySelector('[data-brush="chord"]')).toBeTruthy();
      expect(el.querySelector("[data-snap]")).toBeTruthy();
      expect(el.querySelector(".chip.key")?.textContent).toBe("A minor");
    });
    it("no scale -> no Snap chip, no key chip, brush still there", () => {
      const { el } = roll("steps 4\n\n[a]\nlead A4 . . .");
      expect(el.querySelector("[data-snap]")).toBeNull();
      expect(el.querySelector(".chip.key")).toBeNull();
      expect(el.querySelector('[data-brush="chord"]')).toBeTruthy();
    });
    it("snap ON (default) redirects a click-add on an out-of-key lane to the nearest in-key pitch", () => {
      const { s, el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      s.addNote = vi.fn();
      (el.querySelector('.pc[data-cell="1.70"]') as HTMLElement).click(); // A#4 -> A4 (69)
      expect(s.addNote).toHaveBeenCalledWith(0, 0, 1, 69);
    });
    it("snap toggled OFF passes the raw pitch", () => {
      const { s, el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      s.addNote = vi.fn();
      (el.querySelector("[data-snap]") as HTMLElement).click();
      (el.querySelector('.pc[data-cell="1.70"]') as HTMLElement).click();
      expect(s.addNote).toHaveBeenCalledWith(0, 0, 1, 70);
    });
    it("chord brush: rest click -> addChord with the snapped root", () => {
      const { s, el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      s.addChord = vi.fn();
      (el.querySelector('[data-brush="chord"]') as HTMLElement).click();
      (el.querySelector('.pc[data-cell="1.70"]') as HTMLElement).click();
      expect(s.addChord).toHaveBeenCalledWith(0, 0, 1, 69);
    });
    it("chord brush: single-note click -> chordizeNote; chord click -> removeChord", () => {
      const { s, el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 C4+E4+G4 . .");
      s.chordizeNote = vi.fn(); s.removeChord = vi.fn();
      (el.querySelector('[data-brush="chord"]') as HTMLElement).click();
      (el.querySelector('.pc[data-cell="0.69"]') as HTMLElement).click();
      expect(s.chordizeNote).toHaveBeenCalledWith(0, 0, 0);
      (el.querySelector('.pc.on.chord[data-cell="1.64"]') as HTMLElement).click();
      expect(s.removeChord).toHaveBeenCalledWith(0, 0, 1);
    });
    it("chord brush never arms a drag", () => {
      const { s, el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      s.setCellPitch = vi.fn();
      (el.querySelector('[data-brush="chord"]') as HTMLElement).click();
      const from = el.querySelector('.pc.on[data-cell="0.69"]') as HTMLElement;
      const to = el.querySelector('.pc[data-cell="0.71"]') as HTMLElement; // brief specified 0.72, but the
      // rendered window's top for a single A4 note (scale A minor) is 71 (pitch + 2 headroom; the
      // scale-root octave widens the bottom, not the top) — 72 doesn't exist in the DOM. 71 preserves
      // the test's intent (a different in-range pitch) without dereferencing a null element.
      from.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      to.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      expect(s.setCellPitch).not.toHaveBeenCalled();
    });
    it("click-move that snaps back onto the note's own pitch is a no-op", () => {
      const { s, el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      s.setCellPitch = vi.fn();
      (el.querySelector('.pc[data-cell="0.70"]') as HTMLElement).click(); // A#4 snaps down to A4 = own pitch
      expect(s.setCellPitch).not.toHaveBeenCalled();
    });
    it("drag-move drop pitch is snapped when Snap is on", () => {
      const { s, el } = roll("steps 4\nscale A minor\n\n[a]\nlead A4 . . .");
      s.setCellPitch = vi.fn();
      const from = el.querySelector('.pc.on[data-cell="0.69"]') as HTMLElement;
      const to = el.querySelector('.pc[data-cell="0.70"]') as HTMLElement; // A#4
      from.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      to.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
      // A#4 snaps DOWN to A4 = the start pitch -> snapped drop equals start; the panel must
      // treat that as a no-move (no call) OR call with 69 — assert the pitch is never 70:
      for (const call of (s.setCellPitch as any).mock.calls) expect(call[3]).not.toBe(70);
    });
  });
});

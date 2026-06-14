// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountPiano } from "./piano";

function fakeStudio() {
  return {
    piano: () => ({ steps: 4, sections: [{ name: "a", notes: [
      { row: "bass", step: 0, gateSteps: 1, pitch: 60, editable: true },
    ] }] }),
    setNotePitch: vi.fn(), removeNote: vi.fn(),
  } as any;
}

describe("mountPiano pitch-grid", () => {
  it("renders a pitch row per semitone with the note cell filled", () => {
    const el = document.createElement("div");
    mountPiano(el, fakeStudio()).render();
    expect(el.querySelector(`.pc.on[data-cell="0.60"]`)).toBeTruthy();
    expect(el.querySelectorAll(".prow").length).toBeGreaterThan(1);
  });
  it("clicking an empty cell in the note's column moves its pitch", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountPiano(el, s).render();
    (el.querySelector(`.pc[data-cell="0.62"]`) as HTMLElement).click();
    expect(s.setNotePitch).toHaveBeenCalledWith(0, 0, 62);
  });
  it("clicking the note cell removes it", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountPiano(el, s).render();
    (el.querySelector(`.pc.on[data-cell="0.60"]`) as HTMLElement).click();
    expect(s.removeNote).toHaveBeenCalledWith(0, 0);
  });
});

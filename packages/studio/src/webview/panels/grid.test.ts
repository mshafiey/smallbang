// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountGrid } from "./grid";

function fakeStudio(overrides: Partial<any> = {}) {
  return {
    grid: () => ({ steps: 16, sections: [{ name: "a", rows: [
      { name: "kick", kind: "drum", cells: [
        { value: "hit", display: "x", editable: true },
        { value: "rest", display: ".", editable: true },
      ] },
    ] }] }),
    toggleCell: vi.fn(),
    cycleVelocity: vi.fn(),
    paintRow: vi.fn(),
    ...overrides,
  } as any;
}

describe("mountGrid", () => {
  it("renders one button per cell with value classes", () => {
    const el = document.createElement("div");
    mountGrid(el, fakeStudio()).render();
    const btns = el.querySelectorAll(".cells button");
    expect(btns.length).toBe(2);
    expect(btns[0].classList.contains("hit")).toBe(true);
  });
  it("left-click calls toggleCell with section/row/cell indices", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountGrid(el, s).render();
    // jsdom's synthetic .click() fires a "click" event, not pointer events — painting is driven by
    // pointerdown/up, so a plain click-without-movement gesture is simulated the same way.
    const b = el.querySelector('.cells button[data-c="0.0.1"]') as HTMLButtonElement;
    b.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    expect(s.toggleCell).toHaveBeenCalledWith(0, 0, 1);
  });
  it("dragging across cells paints one row edit, not per-cell toggles", () => {
    const el = document.createElement("div");
    const s = fakeStudio({ paintRow: vi.fn(), toggleCell: vi.fn(),
      grid: () => ({ steps: 3, sections: [{ name: "a", rows: [
        { name: "kick", kind: "drum", cells: [
          { value: "rest", display: ".", editable: true },
          { value: "rest", display: ".", editable: true },
          { value: "rest", display: ".", editable: true },
        ] } ] }] }) });
    mountGrid(el, s).render();
    const c0 = el.querySelector('button[data-c="0.0.0"]') as HTMLElement;
    const c2 = el.querySelector('button[data-c="0.0.2"]') as HTMLElement;
    c0.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    c2.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    expect(s.paintRow).toHaveBeenCalledWith(0, 0, 0, 2, "on");
    expect(s.toggleCell).not.toHaveBeenCalled();
  });
  it("a click without movement still toggles the single cell", () => {
    const el = document.createElement("div");
    const s = fakeStudio({ paintRow: vi.fn() });
    mountGrid(el, s).render();
    const c1 = el.querySelector('button[data-c="0.0.1"]') as HTMLElement;
    c1.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    expect(s.toggleCell).toHaveBeenCalledWith(0, 0, 1);
    expect(s.paintRow).not.toHaveBeenCalled();
  });
  it("a right-click only cycles velocity — it must not ALSO toggle the cell", () => {
    const el = document.createElement("div");
    const s = fakeStudio({ paintRow: vi.fn() });
    mountGrid(el, s).render();
    const c0 = el.querySelector('button[data-c="0.0.0"]') as HTMLElement;
    // A real right-click delivers pointerdown(button 2) + contextmenu (+ pointerup).
    c0.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 2 }));
    c0.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 2 }));
    expect(s.cycleVelocity).toHaveBeenCalledWith(0, 0, 0);
    expect(s.toggleCell).not.toHaveBeenCalled();
    expect(s.paintRow).not.toHaveBeenCalled();
  });
  it("a cancelled pointer discards the drag — a later pointerup commits nothing", () => {
    const el = document.createElement("div");
    const s = fakeStudio({ paintRow: vi.fn() });
    mountGrid(el, s).render();
    const c1 = el.querySelector('button[data-c="0.0.1"]') as HTMLElement;
    c1.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointercancel", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true })); // unrelated later pointerup
    expect(s.toggleCell).not.toHaveBeenCalled();
    expect(s.paintRow).not.toHaveBeenCalled();
  });
});

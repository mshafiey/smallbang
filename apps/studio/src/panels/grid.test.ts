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
    (el.querySelector('.cells button[data-c="0.0.1"]') as HTMLButtonElement).click();
    expect(s.toggleCell).toHaveBeenCalledWith(0, 0, 1);
  });
});

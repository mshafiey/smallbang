// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountArrangement } from "./arrangement";

function fakeStudio() {
  return {
    arrangement: () => ({ order: [{ name: "a" }, { name: "b" }, { name: "c" }] }),
    reorderSections: vi.fn(),
  } as any;
}

describe("mountArrangement drag", () => {
  it("renders a draggable block per section", () => {
    const el = document.createElement("div");
    mountArrangement(el, fakeStudio()).render();
    const blocks = el.querySelectorAll('.block[draggable="true"]');
    expect(blocks.length).toBe(3);
  });
  it("dragging a onto c reorders to [b, a, c]", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountArrangement(el, s).render();
    const blocks = el.querySelectorAll(".block");
    blocks[0].dispatchEvent(new Event("dragstart", { bubbles: true }));
    blocks[2].dispatchEvent(new Event("drop", { bubbles: true }));
    expect(s.reorderSections).toHaveBeenCalledWith(["b", "a", "c"]);
  });
});

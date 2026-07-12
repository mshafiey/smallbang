// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountArrangement } from "./arrangement";

function fakeStudio(over: Partial<{ order: { name: string }[]; sections: { name: string; repeat: number }[] }> = {}) {
  return {
    arrangement: () => ({
      order: over.order ?? [{ name: "a" }, { name: "b" }, { name: "c" }],
      sections: over.sections ?? [{ name: "a", repeat: 1 }, { name: "b", repeat: 2 }, { name: "c", repeat: 1 }],
      hasArrangeLine: true,
    }),
    reorderSections: vi.fn(), setSectionRepeat: vi.fn(), addSection: vi.fn(), duplicateSection: vi.fn(),
    removeSection: vi.fn(), addPlay: vi.fn(), removePlay: vi.fn(),
  } as any;
}
const mount = (s = fakeStudio()) => {
  const el = document.createElement("div");
  mountArrangement(el, s).render();
  return { el, s };
};

describe("mountArrangement drag", () => {
  it("renders a draggable block per order entry", () => {
    const { el } = mount();
    expect(el.querySelectorAll('.block[draggable="true"]').length).toBe(3);
  });
  it("dragging a onto c reorders to [b, a, c]", () => {
    const { el, s } = mount();
    const blocks = el.querySelectorAll(".block");
    blocks[0].dispatchEvent(new Event("dragstart", { bubbles: true }));
    blocks[2].dispatchEvent(new Event("drop", { bubbles: true }));
    expect(s.reorderSections).toHaveBeenCalledWith(["b", "a", "c"]);
  });
  it("reorders by INDEX so duplicate names move one entry only", () => {
    const { el, s } = mount(fakeStudio({ order: [{ name: "a" }, { name: "a" }, { name: "b" }] }));
    const blocks = el.querySelectorAll(".block");
    blocks[0].dispatchEvent(new Event("dragstart", { bubbles: true }));
    blocks[2].dispatchEvent(new Event("drop", { bubbles: true }));
    expect(s.reorderSections).toHaveBeenCalledWith(["a", "a", "b"]); // a moved before b: [a,a,b] stays
  });
});

describe("section cards", () => {
  it("renders a card per section with its repeat", () => {
    const { el } = mount();
    expect(el.querySelectorAll(".seccard").length).toBe(3);
    expect(el.querySelectorAll(".seccard .rval")[1].textContent).toBe("x2");
  });
  it("stepper +/− emit setSectionRepeat around the current value", () => {
    const { el, s } = mount();
    (el.querySelectorAll(".rplus")[1] as HTMLElement).click();
    expect(s.setSectionRepeat).toHaveBeenCalledWith(1, 3);
    (el.querySelectorAll(".rminus")[1] as HTMLElement).click();
    expect(s.setSectionRepeat).toHaveBeenCalledWith(1, 1);
  });
  it("duplicate / delete / add-section wire through", () => {
    const { el, s } = mount();
    (el.querySelectorAll(".sdup")[0] as HTMLElement).click();
    expect(s.duplicateSection).toHaveBeenCalledWith(0);
    (el.querySelectorAll(".sdel")[2] as HTMLElement).click();
    expect(s.removeSection).toHaveBeenCalledWith(2);
    (el.querySelector(".saddsec") as HTMLElement).click();
    expect(s.addSection).toHaveBeenCalled();
  });
  it("hides delete on the last remaining section", () => {
    const { el } = mount(fakeStudio({ order: [{ name: "a" }], sections: [{ name: "a", repeat: 1 }] }));
    expect(el.querySelector(".sdel")).toBeNull();
  });
});

describe("song order editing", () => {
  it("block ✕ removes that entry index", () => {
    const { el, s } = mount();
    (el.querySelectorAll(".bdel")[1] as HTMLElement).click();
    expect(s.removePlay).toHaveBeenCalledWith(1);
  });
  it("＋ play opens a picker; picking a section appends it", () => {
    const { el, s } = mount();
    (el.querySelector(".badd") as HTMLElement).click();
    const picks = el.querySelectorAll(".apick");
    expect(picks.length).toBe(3);
    (picks[1] as HTMLElement).click();
    expect(s.addPlay).toHaveBeenCalledWith("b");
  });
});

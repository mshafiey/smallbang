// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountInspector } from "./inspector";

function fakeStudio() {
  return {
    inspector: () => ({ instruments: [
      { name: "lead", source: "preset", presetOrWave: "brightlead", params: [
        { name: "cutoff", value: 3000, present: true, unit: "Hz" },
        { name: "attack", value: 0.01, present: true, unit: "s" },
        { name: "pan", value: -0.2, present: true, unit: "" },
      ] },
    ] }),
    setParam: vi.fn(),
  } as any;
}

describe("mountInspector grouped", () => {
  it("renders group headers (Filter/Envelope/Shape)", () => {
    const el = document.createElement("div");
    mountInspector(el, fakeStudio()).render();
    const heads = [...el.querySelectorAll(".grp h4")].map((h) => h.textContent);
    expect(heads).toContain("Filter");
    expect(heads).toContain("Envelope");
    expect(heads).toContain("Shape");
  });
  it("a param slider change calls setParam", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountInspector(el, s).render();
    const inp = el.querySelector('input[data-pm="cutoff"]') as HTMLInputElement;
    inp.value = "2000"; inp.dispatchEvent(new Event("change", { bubbles: true }));
    expect(s.setParam).toHaveBeenCalledWith("lead", "cutoff", 2000);
  });
});

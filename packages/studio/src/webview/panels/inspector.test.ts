// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountInspector } from "./inspector";

function fakeStudio() {
  return {
    inspector: () => ({ instruments: [
      { name: "lead", source: "preset", presetOrWave: "brightlead", sourceText: "preset brightlead",
        sourceLoc: { line: 1, startCol: 12, endCol: 29 }, params: [
        { name: "cutoff", value: 3000, present: true, unit: "Hz" },
        { name: "attack", value: 0.01, present: true, unit: "s" },
        { name: "pan", value: -0.2, present: true, unit: "" },
      ] },
    ] }),
    setParam: vi.fn(),
    setSound: vi.fn(),
    addInstrument: vi.fn(() => "supersaw"),
  } as any;
}

describe("mountInspector grouped", () => {
  it("renders group headers (Filter/Envelope/Shape)", () => {
    const el = document.createElement("div");
    mountInspector(el, fakeStudio(), { onAudition: vi.fn() }).render();
    const heads = [...el.querySelectorAll(".grp h4")].map((h) => h.textContent);
    expect(heads).toContain("Filter");
    expect(heads).toContain("Envelope");
    expect(heads).toContain("Shape");
  });
  it("a param slider change calls setParam", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountInspector(el, s, { onAudition: vi.fn() }).render();
    const inp = el.querySelector('input[data-pm="cutoff"]') as HTMLInputElement;
    inp.value = "2000"; inp.dispatchEvent(new Event("change", { bubbles: true }));
    expect(s.setParam).toHaveBeenCalledWith("lead", "cutoff", 2000);
  });
});

describe("sound browser", () => {
  const mountWith = (s: any) => {
    const el = document.createElement("div");
    const onAudition = vi.fn();
    const m = mountInspector(el, s, { onAudition });
    m.render();
    return { el, onAudition };
  };
  it("renders wave + category cards and marks the current sound", () => {
    const { el } = mountWith(fakeStudio());
    expect(el.querySelector('.scard[data-src="sine"]')).toBeTruthy();
    expect(el.querySelector('.scard[data-src="preset pluck"]')).toBeTruthy();
    expect(el.querySelector('.scard.cur')?.getAttribute("data-src")).toBe("preset brightlead");
  });
  it("clicking a card auditions it and arms Use; Use applies setSound", () => {
    const s = fakeStudio();
    const { el, onAudition } = mountWith(s);
    (el.querySelector('.scard[data-src="preset reese"]') as HTMLElement).click();
    expect(onAudition).toHaveBeenCalledWith("preset reese", "synth");
    const use = el.querySelector('[data-use]') as HTMLElement;
    expect(use).toBeTruthy();
    use.click();
    expect(s.setSound).toHaveBeenCalledWith("lead", "preset reese");
  });
  it("drum preset auditions with the sample voice", () => {
    const { el, onAudition } = mountWith(fakeStudio());
    (el.querySelector('.scard[data-src="preset kick808"]') as HTMLElement).click();
    expect(onAudition).toHaveBeenCalledWith("preset kick808", "sample");
  });
  it("+ New: pick a sound, Use calls addInstrument (not setSound)", () => {
    const s = fakeStudio();
    const { el } = mountWith(s);
    (el.querySelector("[data-new]") as HTMLElement).click();
    (el.querySelector('.scard[data-src="preset supersaw"]') as HTMLElement).click();
    (el.querySelector("[data-use]") as HTMLElement).click();
    expect(s.addInstrument).toHaveBeenCalledWith("preset supersaw");
    expect(s.setSound).not.toHaveBeenCalled();
  });
  it("zero instruments: browser still renders in + New mode", () => {
    const s = fakeStudio();
    s.inspector = () => ({ instruments: [] });
    const { el } = mountWith(s);
    expect(el.querySelector("[data-new]")).toBeTruthy();
    expect(el.querySelector('.scard[data-src="sine"]')).toBeTruthy();
  });
  it("marks the current-sound card via wave alias — sourceText 'saw' matches data-src sawtooth", () => {
    const s = fakeStudio();
    s.inspector = () => ({ instruments: [
      { name: "lead", source: "sawtooth", presetOrWave: undefined, sourceText: "saw",
        sourceLoc: { line: 1, startCol: 12, endCol: 15 }, params: [] },
    ] });
    const { el } = mountWith(s);
    expect(el.querySelector('.scard.cur')?.getAttribute("data-src")).toBe("sawtooth");
  });
});

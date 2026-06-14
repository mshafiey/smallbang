// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountProjectPanel } from "./projectPanel";

function fakeStudio() {
  return {
    model: () => ({
      layers: [
        { name: "drums", kind: "note", file: "drums.track", gain: 0, pan: 0 },
        { name: "vox", kind: "clip", file: "vox.wav", gain: -3, pan: 0.2 },
      ],
      master: -1, bpm: 120, headerLines: [], valid: true,
    }),
    setGain: vi.fn(), setPan: vi.fn(), setMaster: vi.fn(),
    addLayer: vi.fn(), removeLayer: vi.fn(), reorderLayers: vi.fn(),
  } as any;
}

describe("mountProjectPanel", () => {
  it("renders a row per layer with type + file", () => {
    const el = document.createElement("div");
    mountProjectPanel(el, fakeStudio(), { pickLayerFile: vi.fn(), readProjectFile: vi.fn(async () => null) } as any).render();
    expect(el.querySelectorAll(".lrow").length).toBe(2);
    expect(el.textContent).toContain("drums");
    expect(el.textContent).toContain("vox.wav");
  });
  it("a gain slider input calls setGain with the layer name", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountProjectPanel(el, s, { pickLayerFile: vi.fn(), readProjectFile: vi.fn(async () => null) } as any).render();
    const slider = el.querySelector('input[data-gain="vox"]') as HTMLInputElement;
    slider.value = "-6"; slider.dispatchEvent(new Event("change", { bubbles: true }));
    expect(s.setGain).toHaveBeenCalledWith("vox", -6);
  });
});

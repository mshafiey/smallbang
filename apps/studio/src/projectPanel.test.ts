// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountProjectPanel } from "./projectPanel";

function fakeStudio(text = "") {
  return {
    text: () => text,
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
const noPacks = { pickLayerFile: vi.fn(), readProjectFile: vi.fn(async () => null), checkPacks: vi.fn(async () => []) };

describe("mountProjectPanel", () => {
  it("renders a row per layer with type + file", () => {
    const el = document.createElement("div");
    mountProjectPanel(el, fakeStudio(), { ...noPacks } as any).render();
    expect(el.querySelectorAll(".lrow").length).toBe(2);
    expect(el.textContent).toContain("drums");
    expect(el.textContent).toContain("vox.wav");
  });
  it("a gain slider change calls setGain with the layer name", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountProjectPanel(el, s, { ...noPacks } as any).render();
    const slider = el.querySelector('input[data-gain="vox"]') as HTMLInputElement;
    slider.value = "-6"; slider.dispatchEvent(new Event("change", { bubbles: true }));
    expect(s.setGain).toHaveBeenCalledWith("vox", -6);
  });
  it("shows a 'loaded' badge for a referenced pack that resolves", async () => {
    const el = document.createElement("div");
    const bridge = {
      pickLayerFile: vi.fn(),
      readProjectFile: vi.fn(async () => 'inst v = sample "violin"\nsteps 4\nv A4 _ _ _'),
      checkPacks: vi.fn(async () => [{ id: "violin", ok: true }]),
    };
    mountProjectPanel(el, fakeStudio("bpm 120\n"), bridge as any).render();
    await new Promise((r) => setTimeout(r, 0)); // let renderAssets' awaits settle
    expect(bridge.checkPacks).toHaveBeenCalledWith("bpm 120\n");
    expect(el.querySelector(".tag.loaded")?.textContent).toBe("loaded");
    expect(el.textContent).toContain("violin");
  });
});

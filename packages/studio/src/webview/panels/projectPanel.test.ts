// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountProjectPanel } from "./projectPanel";

const SB = `bpm 120\nlayer drums = "drums.track"\nlayer vox = clip "vox.wav"\nmix\n  drums gain 0dB pan 0\n  vox gain -3dB pan 0.2\nmaster limit -1dB\n`;
function fakeStudio(text = SB) {
  return {
    text: () => text,
    model: () => ({ layers: [
      { name: "drums", kind: "note", file: "drums.track", gain: 0, pan: 0 },
      { name: "vox", kind: "clip", file: "vox.wav", gain: -3, pan: 0.2 },
    ], master: -1, bpm: 120, headerLines: [], valid: true }),
    setGain: vi.fn(), setPan: vi.fn(), setMaster: vi.fn(),
    addLayer: vi.fn(), removeLayer: vi.fn(), reorderLayers: vi.fn(),
  } as any;
}
const bridge = () => ({
  pickLayerFile: vi.fn(), readProjectFile: vi.fn(async () => null),
  readProjectBytes: vi.fn(async () => null), checkPacks: vi.fn(async () => []),
});

describe("mountProjectPanel", () => {
  it("renders a timeline lane per layer (rows replaced) + the bottom bar", () => {
    const el = document.createElement("div");
    mountProjectPanel(el, fakeStudio(), bridge() as any).render();
    expect(el.querySelectorAll(".tl-lane").length).toBe(2);
    expect(el.querySelector(".pp-bottom [data-add]")).toBeTruthy();
    expect(el.querySelector(".pp-bottom [data-master]")).toBeTruthy();
  });
  it("a lane-header gain change calls setGain", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountProjectPanel(el, s, bridge() as any).render();
    const slider = el.querySelector('input[data-gain="vox"]') as HTMLInputElement;
    slider.value = "-6"; slider.dispatchEvent(new Event("change", { bubbles: true }));
    expect(s.setGain).toHaveBeenCalledWith("vox", -6);
  });
  it("shows a 'loaded' badge for a referenced pack that resolves", async () => {
    const el = document.createElement("div");
    const b = { ...bridge(),
      readProjectFile: vi.fn(async () => 'inst v = sample "violin"\nsteps 4\nv A4 _ _ _'),
      checkPacks: vi.fn(async () => [{ id: "violin", ok: true }]) };
    mountProjectPanel(el, fakeStudio(), b as any).render();
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector(".tag.loaded")?.textContent).toBe("loaded");
  });
  it("fileChanged invalidates the asset and re-renders", async () => {
    const el = document.createElement("div");
    const b = bridge();
    const panel = mountProjectPanel(el, fakeStudio(), b as any);
    panel.render();
    await new Promise((r) => setTimeout(r, 0));       // let the first loads settle (missing)
    const calls = b.readProjectBytes.mock.calls.length;
    panel.fileChanged("vox.wav");
    panel.render();
    expect(b.readProjectBytes.mock.calls.length).toBeGreaterThan(calls); // reloaded after invalidate
  });
});

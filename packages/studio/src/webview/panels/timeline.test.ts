// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountTimeline } from "./timeline";
import type { AssetEntry } from "../../timeline/timelineModel";

const SB = [
  `bpm 120`,
  `layer vox = clip "vox.wav"`,
  `  at 0`,
  `  at 8 gain -3`,
  `layer drums = "drums.track"`,
  `mix`,
  `  vox gain -6dB pan 0`,
  `  drums gain 0dB pan 0`,
].join("\n") + "\n";

const entries: Record<string, AssetEntry> = {
  "vox.wav": { status: "ok", kind: "clip", durationSec: 2, peaks: new Float32Array([-0.5, 0.5]) }, // 4 beats
  "drums.track": { status: "ok", kind: "note", lengthBeats: 8, preview: { rows: ["kick"], cols: 8, cells: [[0, 0]] } },
};
const fakeAssets = (over: Record<string, AssetEntry> = {}) => ({
  get: (rel: string) => over[rel] ?? entries[rel] ?? { status: "loading" as const },
  invalidate: vi.fn(),
});
const fakeStudio = (text = SB) => ({
  text: () => text, model: () => ({} as any), hasError: () => false, setText() {},
  setGain: vi.fn(), setPan: vi.fn(), setMaster: vi.fn(), addLayer: vi.fn(), removeLayer: vi.fn(), reorderLayers: vi.fn(),
}) as any;

function mount(text = SB, assets = fakeAssets(), opts = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const tl = mountTimeline(el, fakeStudio(text), assets as any, opts);
  tl.render();
  return { el, tl };
}

describe("mountTimeline", () => {
  it("renders one lane per layer and one block per placement with beat-scaled geometry", () => {
    const { el } = mount();
    expect(el.querySelectorAll(".tl-lane").length).toBe(2);
    const blocks = el.querySelectorAll('.tl-lane[data-lane="vox"] .tl-block') as NodeListOf<HTMLElement>;
    expect(blocks.length).toBe(2);
    expect(blocks[0].style.left).toBe("0px");        // at 0, 24 px/beat default
    expect(blocks[0].style.width).toBe("96px");      // 4 beats × 24
    expect(blocks[1].style.left).toBe("192px");      // at 8
  });
  it("loading assets shimmer; missing files hatch", () => {
    const { el } = mount(SB, fakeAssets({ "vox.wav": { status: "loading" }, "drums.track": { status: "missing" } }));
    expect(el.querySelector('.tl-lane[data-lane="vox"] .tl-block.shimmer')).toBeTruthy();
    expect(el.querySelector('.tl-lane[data-lane="drums"] .tl-block.hatched')).toBeTruthy();
  });
  it("zoom buttons rescale blocks", () => {
    const { el } = mount();
    (el.querySelector("[data-zin]") as HTMLButtonElement).click();
    const b = el.querySelector('.tl-lane[data-lane="vox"] .tl-block') as HTMLElement;
    expect(b.style.width).toBe("120px"); // 4 beats × 24 × 1.25
  });
  it("gain slider in a lane header drives the existing gesture", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const s = fakeStudio();
    mountTimeline(el, s, fakeAssets() as any).render();
    const slider = el.querySelector('input[data-gain="vox"]') as HTMLInputElement;
    slider.value = "-9"; slider.dispatchEvent(new Event("change", { bubbles: true }));
    expect(s.setGain).toHaveBeenCalledWith("vox", -9);
  });
  it("M/S toggles report audition state", () => {
    const seen: any[] = [];
    const { el } = mount(SB, fakeAssets(), { onAudition: (a: any) => seen.push({ muted: [...a.muted], solo: [...a.solo] }) });
    (el.querySelector('button[data-mute="vox"]') as HTMLButtonElement).click();
    expect(seen.at(-1)).toEqual({ muted: ["vox"], solo: [] });
    (el.querySelector('button[data-solo="drums"]') as HTMLButtonElement).click();
    expect(seen.at(-1)).toEqual({ muted: ["vox"], solo: ["drums"] });
  });
  it("setPlayheadBeat positions/hides the playhead", () => {
    const { el, tl } = mount();
    tl.setPlayheadBeat(4);
    const ph = el.querySelector(".tl-playhead") as HTMLElement;
    expect(ph.hidden).toBe(false);
    expect(ph.style.left).toBe("96px");
    tl.setPlayheadBeat(null);
    expect(ph.hidden).toBe(true);
  });
  it("a valid zero-layer project shows the empty state, not a bare ruler", () => {
    const { el } = mount("bpm 120\n");
    expect(el.querySelector(".tl-empty")).toBeTruthy();
    expect(el.querySelector(".tl-lane")).toBeNull();
  });
  it("an unparseable text keeps the last good render", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    let text = SB;
    const s = { ...fakeStudio(), text: () => text };
    const tl = mountTimeline(el, s as any, fakeAssets() as any);
    tl.render();
    text = "layer broken = ???";
    tl.render();
    expect(el.querySelectorAll(".tl-lane").length).toBe(2); // unchanged
  });
});

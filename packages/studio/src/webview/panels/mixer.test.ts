// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountMixer } from "./mixer";

function fakeStudio(muted = new Set<string>(), solo = new Set<string>()) {
  return {
    mixer: () => ({ strips: [{ name: "kick", pan: 0, duck: 0 }, { name: "bass", pan: -0.1, duck: 0.5 }], fx: [{ bus: "reverb", key: "wet", value: 0.35 }] }),
    setPan: vi.fn(), setDuck: vi.fn(), setFx: vi.fn(),
    setMute: vi.fn(), setSolo: vi.fn(), mutedSet: () => muted, soloSet: () => solo,
  } as any;
}

describe("mountMixer rows", () => {
  it("renders one row per strip + an FX line", () => {
    const el = document.createElement("div");
    mountMixer(el, fakeStudio()).render();
    expect(el.querySelectorAll(".mrow").length).toBe(2);
    expect(el.querySelector(".fxbar")).toBeTruthy();
  });
  it("a pan slider change calls setPan; M click calls setMute", () => {
    const el = document.createElement("div");
    const s = fakeStudio();
    mountMixer(el, s).render();
    const pan = el.querySelector('input[data-pan="bass"]') as HTMLInputElement;
    pan.value = "0.5"; pan.dispatchEvent(new Event("change", { bubbles: true }));
    expect(s.setPan).toHaveBeenCalledWith("bass", 0.5);
    (el.querySelector('[data-m="kick"]') as HTMLElement).click();
    expect(s.setMute).toHaveBeenCalledWith("kick", true);
  });
});

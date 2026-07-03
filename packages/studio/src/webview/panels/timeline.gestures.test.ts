// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountTimeline } from "./timeline";
import type { AssetEntry } from "../../timeline/timelineModel";
import { applyEdit } from "../../edit/edits";
import { parseProject } from "smallbang"; // same specifier as timeline.ts uses

const SB = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0', '  at 8 gain -3'].join("\n") + "\n";
const entries: Record<string, AssetEntry> = {
  "v.wav": { status: "ok", kind: "clip", durationSec: 2, peaks: new Float32Array([-0.5, 0.5]) },
};
const fakeAssets = () => ({ get: (rel: string) => entries[rel] ?? { status: "loading" as const }, invalidate: vi.fn() });
const fakeStudio = (text = SB) => ({
  text: () => text, model: () => ({} as any), hasError: () => false, setText() {},
  setGain: vi.fn(), setPan: vi.fn(), setMaster: vi.fn(), addLayer: vi.fn(), removeLayer: vi.fn(), reorderLayers: vi.fn(),
}) as any;

function mount(text = SB) {
  const onEdit = vi.fn();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const tl = mountTimeline(el, fakeStudio(text), fakeAssets() as any, { onEdit });
  tl.render();
  return { el, tl, onEdit };
}
const block = (el: HTMLElement, lane: string, idx: number) =>
  el.querySelector(`.tl-lane[data-lane="${lane}"] .tl-block[data-idx="${idx}"]`) as HTMLElement;
const key = (el: HTMLElement, k: string, init: KeyboardEventInit = {}) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));

describe("selection + keyboard", () => {
  it("click selects a block; selection survives re-render", () => {
    const { el, tl } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(block(el, "vox", 1).classList.contains("sel")).toBe(true);
    tl.render();
    expect(block(el, "vox", 1).classList.contains("sel")).toBe(true);
  });
  it("Delete emits the delete edit for the selected block", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "Delete");
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 8 gain -3'].join("\n") + "\n");
  });
  it("ArrowRight nudges by one snap unit (1 beat at default zoom)", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowRight");
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 9 gain -3");
  });
  it("ArrowLeft floors at 0", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowLeft");
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0\n"); // unchanged value written back is acceptable; asserting no negative
    expect(out).not.toContain("at -");
  });
  it("Ctrl+D duplicates right after the source block", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "d", { ctrlKey: true });
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    // source: at 8, length 4 beats (2s clip @120) → copy at 12
    expect(out).toContain("  at 12 gain -3");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("Cmd+D (metaKey) duplicates right after the source block", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "d", { metaKey: true });
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 12 gain -3");
  });
  it("Backspace is an alias for Delete", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "Backspace");
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toBe(['bpm 120', 'layer vox = clip "v.wav"', '  at 8 gain -3'].join("\n") + "\n");
  });
  it("a rapid second keydown does NOT emit a second edit before the round-trip re-renders", () => {
    // Regression for the stale-lastModel corruption: without the pending-edit lock the second
    // ArrowRight recomputes from the same pre-edit span and would double the nudge/corrupt text.
    const { el, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowRight");
    key(el, "ArrowRight"); // no render()/round-trip in between → must be ignored
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
  it("a re-render (round-trip) unlocks the next gesture", () => {
    const { el, tl, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowRight");
    tl.render(); // simulates the debounced text push arriving → model re-derived
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowRight");
    expect(onEdit).toHaveBeenCalledTimes(2);
  });
  it("ignores auto-repeat keydowns (e.repeat)", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowRight", { repeat: true });
    expect(onEdit).not.toHaveBeenCalled();
  });
  it("a null gesture (default-form placement Delete) posts nothing", () => {
    // A layer with no `at` lines gets a synthetic default placement (no source span); Delete on it
    // returns a null edit, so nothing must be posted.
    const solo = ['bpm 120', 'layer solo = clip "v.wav"'].join("\n") + "\n";
    const { el, onEdit } = mount(solo);
    block(el, "solo", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "Delete");
    expect(onEdit).not.toHaveBeenCalled();
  });
  it("clears the selection after a delete gesture (a follow-up Delete can't hit a sibling)", () => {
    const { el, tl, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "Delete");
    expect(onEdit).toHaveBeenCalledTimes(1);
    tl.render(); // round-trip; text is static in the test so both placements still exist
    expect(el.querySelector(".tl-block.sel")).toBeNull(); // selection dropped, not re-targeted
    key(el, "Delete"); // no selection → no edit
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
  it("a keydown originating from a lane-head slider does not move the placement", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true })); // sel is set
    const slider = el.querySelector('input[data-gain="vox"]') as HTMLElement;
    slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(onEdit).not.toHaveBeenCalled();
  });
  it("no edits while the studio has a parse error", () => {
    const { onEdit } = mount();
    const studioErr = fakeStudio(); studioErr.hasError = () => true;
    // re-mount with erroring studio
    const el2 = document.createElement("div"); document.body.appendChild(el2);
    const onEdit2 = vi.fn();
    const tl2 = mountTimeline(el2, studioErr, fakeAssets() as any, { onEdit: onEdit2 });
    tl2.render();
    block(el2, "vox", 0)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el2, "Delete");
    expect(onEdit2).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
  });
});

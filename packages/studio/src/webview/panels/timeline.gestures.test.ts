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
const fakeStudio = (text = SB) => {
  let cur = text;
  return {
    text: () => cur, model: () => ({} as any), hasError: () => false, setText(t: string) { cur = t; },
    setGain: vi.fn(), setPan: vi.fn(), setMaster: vi.fn(), addLayer: vi.fn(), removeLayer: vi.fn(), reorderLayers: vi.fn(),
  } as any;
};

function mount(text = SB) {
  const onEdit = vi.fn();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const studio = fakeStudio(text);
  const tl = mountTimeline(el, studio, fakeAssets() as any, { onEdit });
  tl.render();
  return { el, tl, onEdit, studio };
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
  it("focus lands on the stable root after click+render, so a keydown from activeElement still emits", () => {
    // Regression for the CRITICAL finding: tabindex used to live on `.tl-scroll`, which render()
    // destroys wholesale, dropping focus to <body> (an ancestor of `el`) in a real browser — later
    // keydowns then never bubble to `el`'s listener. With tabindex on the stable root + an explicit
    // el.focus() in the click path, focus stays on `el`. Dispatch from document.activeElement (NOT
    // `el`) to exercise the real-browser bubbling path.
    const { el, onEdit } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const active = document.activeElement as HTMLElement;
    expect(active === el || el.contains(active)).toBe(true);
    key(active, "ArrowRight");
    expect(onEdit).toHaveBeenCalledTimes(1);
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
  it("ArrowLeft on a placement already at 0 is a no-op (nothing posted, gestures stay live)", () => {
    // Floors at 0: max(0, 0-1) = 0 → the edit writes "0" over "0", byte-identical text. The no-op
    // guard skips posting AND leaves the lock clear, so the keyboard stays live for the next gesture.
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowLeft");
    expect(onEdit).not.toHaveBeenCalled();
    key(el, "ArrowRight"); // still selected, still unlocked → this one moves
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(applyEdit(SB, onEdit.mock.calls[0][0])).toContain("  at 1\n");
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
  it("only the text round-trip render unlocks the next gesture — same-text renders keep the lock", () => {
    // Regression for the IMPORTANT finding: render() is also fired by zoom / mute-solo / ctrl-wheel /
    // the async asset-load callback, all with UNCHANGED text. Those must NOT release the lock (the
    // model is still pre-edit), or a second nudge recomputes against stale spans (at 99 → at 1000).
    // Only the debounced round-trip, which carries the edited text, may unlock. Proven with NO
    // intervening click so the unlock is attributable solely to the text change.
    const { el, tl, onEdit, studio } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    key(el, "ArrowRight");
    expect(onEdit).toHaveBeenCalledTimes(1);
    const edited = applyEdit(SB, onEdit.mock.calls[0][0]); // "at 8" → "at 9"
    // A same-text render (zoom/mute/asset-load) keeps the lock.
    tl.render();
    key(el, "ArrowRight"); // no click, no text change → still locked
    expect(onEdit).toHaveBeenCalledTimes(1);
    // The round-trip: the extension pushes the edited text, then render() runs → lock released.
    studio.setText(edited);
    tl.render();
    key(el, "ArrowRight"); // selection survived the render; unlocked → emits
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

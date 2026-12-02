// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mountTimeline } from "./timeline";
import type { AssetEntry } from "../../timeline/timelineModel";
import { applyEdit } from "../../edit/edits";
import { parseProject } from "smallbang-sound-engine"; // same specifier as timeline.ts uses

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
  const onSeek = vi.fn();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const studio = fakeStudio(text);
  const tl = mountTimeline(el, studio, fakeAssets() as any, { onEdit, onSeek });
  tl.render();
  return { el, tl, onEdit, onSeek, studio };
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

// jsdom has no PointerEvent constructor; the handlers only read clientX/altKey, which plain
// MouseEvents named "pointerdown"/"pointermove"/"pointerup" carry just fine.
function drag(target: HTMLElement, fromX: number, toX: number, init: MouseEventInit = {}) {
  target.dispatchEvent(new MouseEvent("pointerdown", { clientX: fromX, bubbles: true, ...init }));
  window.dispatchEvent(new MouseEvent("pointermove", { clientX: toX, bubbles: true, ...init }));
  window.dispatchEvent(new MouseEvent("pointerup", { clientX: toX, bubbles: true, ...init }));
}
const handle = (el: HTMLElement, lane: string, idx: number, sel: string) =>
  block(el, lane, idx).querySelector(sel) as HTMLElement;

describe("drags", () => {
  it("body drag moves the block, snapped to the beat grid (24px/beat default → 1 beat unit)", () => {
    const { el, onEdit } = mount();
    drag(block(el, "vox", 0), 0, 100); // 100px ≈ 4.17 beats → snaps to 4
    expect(onEdit).toHaveBeenCalledTimes(1); // exactly ONE edit per drag
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 4\n");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("Alt held only at pointer-up disables snap (still a move, lands unsnapped)", () => {
    // Two DIFFERENT Alt reads: Alt at pointer-DOWN chooses duplicate mode; Alt at pointer-UP
    // disables snap. Explicit sequence: down/move without Alt, up with Alt → plain move, no snap.
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("pointerdown", { clientX: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 100, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 100, bubbles: true, altKey: true }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    const { spec, errors } = parseProject(out);
    expect(errors).toEqual([]);
    const at = spec!.layers[0].placements[0].atBeat; // was the "at 0" line
    expect(at).toBeCloseTo(100 / 24, 3); // ≈ 4.1667 — NOT snapped to 4
    expect(at).not.toBe(4);
  });
  it("alt-started drag duplicates at the unsnapped drop position", () => {
    const { el, onEdit } = mount();
    drag(block(el, "vox", 1), 0, 96, { altKey: true }); // at 8 + 4 beats = at 12
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 8 gain -3");  // original survives
    expect(out).toContain("  at 12 gain -3"); // copy
    expect(parseProject(out).errors).toEqual([]); // duplicate output round-trips
  });
  it("sub-4px drag is only a selection", () => {
    const { el, onEdit } = mount();
    drag(block(el, "vox", 0), 10, 12);
    expect(onEdit).not.toHaveBeenCalled();
    expect(block(el, "vox", 0).classList.contains("sel")).toBe(true);
  });
  it("body drag leaves the block selected and the root focused", () => {
    const { el, onEdit } = mount();
    drag(block(el, "vox", 0), 0, 100);
    expect(onEdit).toHaveBeenCalledTimes(1); // the trailing click must not double-handle
    expect(block(el, "vox", 0).classList.contains("sel")).toBe(true);
    const active = document.activeElement as HTMLElement;
    expect(active === el || el.contains(active)).toBe(true);
  });
  it("right-edge drag sets the trim end", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-eh.r"), 96, 72); // body 4 beats = 96px → end 3
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 trim 0 3");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("right-edge drag past the body end inserts loop (trim untouched)", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-eh.r"), 96, 200);
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 loop");
    expect(out).not.toContain("trim");
  });
  it("right-edge drag clamps the end to start + MIN_TRIM_BEATS and round-trips", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-eh.r"), 96, 0); // raw end 0 → clamped to 0.25
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 trim 0 0.25");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("right-edge drag shrinks a trim whose start is > 0 (bound is full source length, not window length)", () => {
    const SBT = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 trim 2 4'].join("\n") + "\n";
    const { el, onEdit } = mount(SBT);
    drag(handle(el, "vox", 0, ".tl-eh.r"), 48, 24); // window 2 beats = 48px; −1 beat → end 3
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SBT, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 trim 2 3");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("left-edge drag sets the trim start (block stays anchored at its at-beat)", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-eh.l"), 0, 24); // → start 1
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 trim 1 4");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("left-edge drag clamps the start to end − MIN_TRIM_BEATS and round-trips", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-eh.l"), 0, 500); // way past the end → 4 − 0.25 = 3.75
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 trim 3.75 4");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("right-edge drag on a looping block back inside one body window removes the loop", () => {
    const SBL = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 loop'].join("\n") + "\n";
    const { el, onEdit } = mount(SBL);
    drag(handle(el, "vox", 0, ".tl-eh.r"), 96, 48); // loop spans 4 beats here; cut back to 2
    expect(onEdit).toHaveBeenCalledTimes(1);
    const out = applyEdit(SBL, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0\n");
    expect(out).not.toContain("loop");
  });
  it("growing a looping block's right edge is a no-op (loop already runs to next placement/end)", () => {
    const SBL = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 loop'].join("\n") + "\n";
    const { el, onEdit } = mount(SBL);
    drag(handle(el, "vox", 0, ".tl-eh.r"), 96, 200);
    expect(onEdit).not.toHaveBeenCalled();
  });
  it("fade-in handle drag inserts a fade in seconds", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-fh.in"), 0, 24); // 24px = 1 beat = 0.5s @120
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 fade in 0.5");
    expect(parseProject(out).errors).toEqual([]);
  });
  it("fade-out handle drag grows leftward (negative dx = longer fade)", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-fh.out"), 96, 72);
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 fade out 0.5");
  });
  it("fade seconds clamp to the block length", () => {
    const { el, onEdit } = mount();
    drag(handle(el, "vox", 0, ".tl-fh.in"), 0, 500); // ~10.4s → clamped to 2s (4 beats @120)
    const out = applyEdit(SB, onEdit.mock.calls[0][0]);
    expect(out).toContain("  at 0 fade in 2");
  });
  it("a second drag before the round-trip does not emit (pending-edit lock)", () => {
    const { el, tl, onEdit, studio } = mount();
    drag(block(el, "vox", 0), 0, 100);
    expect(onEdit).toHaveBeenCalledTimes(1);
    drag(block(el, "vox", 1), 0, 48); // lock held → pointerdown bails, no second edit
    expect(onEdit).toHaveBeenCalledTimes(1);
    // The round-trip releases the lock; drags are live again.
    studio.setText(applyEdit(SB, onEdit.mock.calls[0][0]));
    tl.render();
    drag(block(el, "vox", 1), 0, 48);
    expect(onEdit).toHaveBeenCalledTimes(2);
  });
  it("no drag edits while the studio has a parse error", () => {
    const studioErr = fakeStudio(); studioErr.hasError = () => true;
    const el2 = document.createElement("div"); document.body.appendChild(el2);
    const onEdit2 = vi.fn();
    const tl2 = mountTimeline(el2, studioErr, fakeAssets() as any, { onEdit: onEdit2 });
    tl2.render();
    drag(block(el2, "vox", 0), 0, 100);
    expect(onEdit2).not.toHaveBeenCalled();
  });
  it("note lanes render no edge or fade handles", () => {
    const t = ['bpm 120', 'layer d = "d.track"', '  at 0'].join("\n") + "\n";
    const entriesN: Record<string, AssetEntry> = { "d.track": { status: "ok", kind: "note", lengthBeats: 8, preview: { rows: ["k"], cols: 8, cells: [[0, 0]] } } };
    const el = document.createElement("div"); document.body.appendChild(el);
    const tl = mountTimeline(el, fakeStudio(t), { get: () => entriesN["d.track"], invalidate: vi.fn() } as any, {});
    tl.render();
    const b = el.querySelector(".tl-block") as HTMLElement;
    expect(b.querySelector(".tl-eh")).toBeNull();
    expect(b.querySelector(".tl-fh")).toBeNull();
  });
  it("a default-form clip placement (no at line) renders no handles", () => {
    const solo = ['bpm 120', 'layer solo = clip "v.wav"'].join("\n") + "\n";
    const { el } = mount(solo);
    const b = block(el, "solo", 0);
    expect(b.querySelector(".tl-eh")).toBeNull();
    expect(b.querySelector(".tl-fh")).toBeNull();
  });
  it("a keyboard gesture posted mid-drag blocks the drag commit (one edit per round-trip)", () => {
    // The entry checks (keydown/pointerdown) each test the lock, but a drag STARTED unlocked can
    // interleave with a keyboard post; the pointer-up commit was computed against pre-edit line
    // numbers and would land on a shifted line. postEdit itself must refuse while locked.
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));       // sel = block 0
    block(el, "vox", 1).dispatchEvent(new MouseEvent("pointerdown", { clientX: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 100, bubbles: true }));
    key(el, "Delete");                                     // posts block 0's delete, takes the lock
    expect(onEdit).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 100, bubbles: true }));
    expect(onEdit).toHaveBeenCalledTimes(1);               // the drag's commit must NOT post
  });
  it("a rightward (grow) drag on a gap-capped loop keeps the loop flag", () => {
    // lengthBeats is capped to the gap (2) while the body window is 4; without the direction check
    // the grow drag still satisfies length+dx <= window and spuriously removes the loop.
    const SBC = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 loop', '  at 2'].join("\n") + "\n";
    const { el, onEdit } = mount(SBC);
    drag(handle(el, "vox", 0, ".tl-eh.r"), 48, 72);        // +1 beat, rightward
    expect(onEdit).not.toHaveBeenCalled();
  });
  it("a tiny leftward drag on a gap-capped loop does NOT drop the loop flag", () => {
    // lengthBeats is capped to the gap (2) while the body window is 4 — this block never actually
    // spans a full window on screen. Comparing the DRAGGED length against the window (as the naive
    // fix does) still removes the loop on any small leftward nudge; removal must require the
    // STARTING length to already reach one window.
    const SBC = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 loop', '  at 2'].join("\n") + "\n";
    const { el, onEdit } = mount(SBC);
    drag(handle(el, "vox", 0, ".tl-eh.r"), 48, 44);        // rendered right edge at 2 beats = 48px; nudge 4px left
    expect(onEdit).not.toHaveBeenCalled();
  });
  it("pointercancel discards the drag without posting and re-arms gestures", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("pointerdown", { clientX: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 100, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointercancel", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 100, bubbles: true }));  // stale up after cancel
    expect(onEdit).not.toHaveBeenCalled();
    drag(block(el, "vox", 0), 0, 100);                     // a fresh drag still commits
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
  it("selection follows the moved placement across the round-trip reorder", () => {
    const { el, tl, onEdit, studio } = mount();            // placements at 0 and at 8
    drag(block(el, "vox", 0), 0, 240);                     // at 0 → at 10, past its sibling
    expect(onEdit).toHaveBeenCalledTimes(1);
    studio.setText(applyEdit(SB, onEdit.mock.calls[0][0]));
    tl.render();                                           // round-trip: placements re-sort, moved block is now idx 1
    const selEl = el.querySelector(".tl-block.sel") as HTMLElement;
    expect(selEl.dataset.idx).toBe("1");                   // still the dragged block (at 10), not the sibling (at 8)
  });
  it("shows a snapped-target ghost during a move drag and removes it on drop", () => {
    const { el } = mount(); // existing helper mounting the timeline with the fake studio
    const b = block(el, "vox", 0);
    b.dispatchEvent(new MouseEvent("pointerdown", { clientX: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 48, bubbles: true })); // +2 beats @24ppb
    const ghost = el.querySelector(".tl-ghost") as HTMLElement;
    expect(ghost).toBeTruthy();
    expect(ghost.hidden).toBe(false);
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 48, bubbles: true }));
    expect((el.querySelector(".tl-ghost") as HTMLElement | null)?.hidden ?? true).toBe(true);
  });
  it("a click during the pending round-trip wins over gesture re-targeting", async () => {
    // Re-targeting only applies while the selection is still the exact object the gesture posted
    // against; a click meanwhile (here: another lane) must win. bass has a placement near the
    // gesture's destination beat (12 ≈ 10), so a wrongly-applied retarget would visibly move sel.
    const TWO = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0', '  at 8',
      'layer bass = clip "v.wav"', '  at 0', '  at 12'].join("\n") + "\n";
    const { el, tl, onEdit, studio } = mount(TWO);
    drag(block(el, "vox", 0), 0, 240);                     // vox at 0 → at 10 (posts, locks)
    await new Promise((r) => setTimeout(r, 0));            // the drag's one-shot click suppression expires
    block(el, "bass", 0).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    studio.setText(applyEdit(TWO, onEdit.mock.calls[0][0]));
    tl.render();                                           // unlock: retarget must be skipped
    const selEl = el.querySelector(".tl-block.sel") as HTMLElement;
    expect((selEl.closest(".tl-lane") as HTMLElement).dataset.lane).toBe("bass");
    expect(selEl.dataset.idx).toBe("0");                   // not re-targeted to bass's at-12 block
  });
});

const status = (el: HTMLElement) => (el.querySelector(".tl-status") as HTMLElement).textContent;

describe("edit-lock watchdog + status readout", () => {
  it("a lost round-trip unlocks after the watchdog fires; gestures work again and the status says so", () => {
    // Regression for the "bricked gestures" bug the watchdog exists to fix: an edit posts, the
    // editor never responds (no text round-trip), and without the timer every later gesture is
    // eaten by the lock until the panel is closed. After 1.5s the lock must fail open.
    vi.useFakeTimers();
    try {
      const { el, onEdit } = mount();
      block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      key(el, "ArrowRight");                               // posts, locks
      expect(onEdit).toHaveBeenCalledTimes(1);
      expect(status(el)).toBe("✎ waiting for editor…");
      key(el, "ArrowRight");                               // still locked → eaten
      expect(onEdit).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1500);                        // no round-trip ever arrives
      expect(status(el)).toBe("⚠ editor did not respond — unlocked");
      key(el, "ArrowRight");                               // fail-open: gestures are live again
      expect(onEdit).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it("a round-trip that lands in time disarms the watchdog (no spurious timeout warning later)", () => {
    vi.useFakeTimers();
    try {
      const { el, tl, onEdit, studio } = mount();
      block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      key(el, "ArrowRight");
      studio.setText(applyEdit(SB, onEdit.mock.calls[0][0]));
      tl.render();                                         // round-trip lands → unlock + disarm
      expect(status(el)).toBe("✓ edit applied");
      vi.advanceTimersByTime(1500);                        // stale timer must NOT fire a warning
      expect(status(el)).toBe("✓ edit applied");
    } finally {
      vi.useRealTimers();
    }
  });
  it("a no-op drag resets the live readout instead of leaving it on screen", () => {
    // Regression: growing a looping block's right edge posts nothing, but onDragMove already wrote
    // "trim end → …" into the status. It must not stay there implying an edit that never happened.
    const SBL = ['bpm 120', 'layer vox = clip "v.wav"', '  at 0 loop'].join("\n") + "\n";
    const { el, onEdit } = mount(SBL);
    drag(handle(el, "vox", 0, ".tl-eh.r"), 96, 200);       // rightward grow → documented no-op
    expect(onEdit).not.toHaveBeenCalled();
    expect(status(el)).toMatch(/^editing /);               // back to the idle build stamp
  });
  it("a cancelled drag resets the live readout too", () => {
    const { el, onEdit } = mount();
    block(el, "vox", 0).dispatchEvent(new MouseEvent("pointerdown", { clientX: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 100, bubbles: true }));
    expect(status(el)).toMatch(/^move → /);                // live readout during the drag
    window.dispatchEvent(new MouseEvent("pointercancel", { bubbles: true }));
    expect(onEdit).not.toHaveBeenCalled();
    expect(status(el)).toMatch(/^editing /);
  });
});

describe("ruler seek", () => {
  it("clicking the ruler reports the snapped beat and moves the playhead optimistically", () => {
    const { el, onSeek } = mount();
    const ruler = el.querySelector(".tl-ruler") as HTMLElement;
    // jsdom rects are all-zero, so clientX maps 1:1 to ruler-local px. 100px @ 24px/beat ≈ 4.17 → snaps to 4.
    ruler.dispatchEvent(new MouseEvent("click", { clientX: 100, bubbles: true }));
    expect(onSeek).toHaveBeenCalledWith(4);
    expect((el.querySelector(".tl-playhead") as HTMLElement).style.left).toBe(`${4 * 24}px`);
    expect((el.querySelector(".tl-playhead") as HTMLElement).hidden).toBe(false);
  });
  it("Alt-click seeks unsnapped; clicks left of beat 0 clamp to 0", () => {
    const { el, onSeek } = mount();
    const ruler = el.querySelector(".tl-ruler") as HTMLElement;
    ruler.dispatchEvent(new MouseEvent("click", { clientX: 100, altKey: true, bubbles: true }));
    expect(onSeek.mock.calls[0][0]).toBeCloseTo(100 / 24, 5);
    ruler.dispatchEvent(new MouseEvent("click", { clientX: -30, bubbles: true }));
    expect(onSeek.mock.calls[1][0]).toBe(0);
  });
  it("a ruler click does not disturb the block selection", () => {
    const { el, onSeek } = mount();
    block(el, "vox", 1).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    (el.querySelector(".tl-ruler") as HTMLElement).dispatchEvent(new MouseEvent("click", { clientX: 50, bubbles: true }));
    // 50px @ 24px/beat ≈ 2.08 → snaps to 2 (same snapping the sibling ruler tests above exercise).
    // Requires the ruler branch to actually run, not just leave the prior selection untouched by
    // being a no-op — a no-op ruler click would trivially pass the selection-only assertion below.
    expect(onSeek).toHaveBeenCalledWith(2);
    expect(block(el, "vox", 1).classList.contains("sel")).toBe(true);
  });
});

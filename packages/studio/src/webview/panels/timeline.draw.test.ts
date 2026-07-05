// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { mountTimeline } from "./timeline";
import type { AssetEntry } from "../../timeline/timelineModel";

// A recordable mock 2D context. vitest.setup installs it via globalThis.__canvasMockFactory, which
// getContext("2d") consults; each canvas gets its own recorder so we can read a specific lane's draws.
interface Rect { x: number; y: number; w: number; h: number; alpha: number }
interface Rec { canvas: HTMLCanvasElement; rects: Rect[] }
const recorders: Rec[] = [];
function installMock(): void {
  recorders.length = 0;
  (globalThis as { __canvasMockFactory?: (c: HTMLCanvasElement) => unknown }).__canvasMockFactory = (canvas) => {
    const rec: Rec = { canvas, rects: [] };
    recorders.push(rec);
    return {
      globalAlpha: 1,
      fillStyle: "",
      fillRect(this: { globalAlpha: number }, x: number, y: number, w: number, h: number): void {
        rec.rects.push({ x, y, w, h, alpha: this.globalAlpha });
      },
    };
  };
}
afterEach(() => { delete (globalThis as { __canvasMockFactory?: unknown }).__canvasMockFactory; });

// vox.wav: 2s clip @ 120bpm → full body = 4 beats; 4 buckets, each with a distinct peak so a drawn
// column's y reveals its source bucket. drums.track: an 8-beat note grid with two triggered cells.
const entries: Record<string, AssetEntry> = {
  "vox.wav": { status: "ok", kind: "clip", durationSec: 2, peaks: new Float32Array([-0.1, 0.1, -0.2, 0.2, -0.3, 0.3, -0.4, 0.4]) },
  "drums.track": { status: "ok", kind: "note", lengthBeats: 8, preview: { rows: ["kick"], cols: 8, cells: [[0, 0], [0, 4]] } },
};
const fakeAssets = () => ({ get: (rel: string) => entries[rel] ?? { status: "loading" as const }, invalidate: vi.fn() });
const fakeStudio = (text: string) => ({
  text: () => text, model: () => ({} as any), hasError: () => false, setText() {},
  setGain: vi.fn(), setPan: vi.fn(), setMaster: vi.fn(), addLayer: vi.fn(), removeLayer: vi.fn(), reorderLayers: vi.fn(),
}) as any;

// trimclip: at 0 trim 1 3 (2-beat body of the 4-beat clip) — no loop.
// loopclip:  at 0 loop — tiles to endBeat (8, pushed by the note lane) past its 4-beat body.
// beat:      note lane, 8 beats, two cells.
const SB = [
  `bpm 120`,
  `layer trimclip = clip "vox.wav"`,
  `  at 0 trim 1 3`,
  `layer loopclip = clip "vox.wav"`,
  `  at 0 loop`,
  `layer beat = "drums.track"`,
  `  at 0`,
].join("\n") + "\n";

function mount() {
  installMock();
  const el = document.createElement("div");
  document.body.appendChild(el);
  mountTimeline(el, fakeStudio(SB), fakeAssets() as any).render();
  return el;
}
function recFor(el: HTMLElement, lane: string): Rec {
  const canvas = el.querySelector(`.tl-lane[data-lane="${lane}"] canvas`) as HTMLCanvasElement;
  const rec = recorders.find((r) => r.canvas === canvas);
  if (!rec) throw new Error(`no recorder for lane ${lane}`);
  return rec;
}

// H=48 (LANE_H-8) → mid=24, amp=22. mx = (mid - y)/amp; bucket = round(mx*10)-1 (peaks are (i+1)/10).
const bucketOf = (r: Rect): number => Math.round(((24 - r.y) / 22) * 10) - 1;

describe("timeline drawBlocks (recorded 2D context)", () => {
  it("clip peaks sample only the trim window of the FULL body", () => {
    // trim [1,3] of a 4-beat body → fraction range [0.25, 0.75); with 4 buckets that is {1,2} only.
    // (A bug using the 2-beat trimmed body as "full" would hit buckets {2,3}.)
    const rec = recFor(mount(), "trimclip");
    expect(rec.rects.length).toBeGreaterThan(0);
    const buckets = new Set(rec.rects.map(bucketOf));
    expect([...buckets].sort()).toEqual([1, 2]);
    expect(rec.rects.every((r) => r.alpha === 1)).toBe(true); // no loop → single body, full opacity
  });

  it("loop tiling past the first body draws at globalAlpha 0.35", () => {
    // The lane spans endBeat (8 beats, pushed by the note lane); the clip body is 4 of them,
    // so the first body ends at half the drawn canvas width regardless of px-per-beat.
    const rec = recFor(mount(), "loopclip");
    const bodyPx = rec.canvas.width / 2;
    const firstBody = rec.rects.filter((r) => r.x < bodyPx);
    const tiled = rec.rects.filter((r) => r.x >= bodyPx);
    expect(firstBody.length).toBeGreaterThan(0);
    expect(tiled.length).toBeGreaterThan(0);
    expect(firstBody.every((r) => r.alpha === 1)).toBe(true);
    expect(tiled.every((r) => r.alpha === 0.35)).toBe(true);
  });

  it("the note lane draws one rect per preview cell within the body px range", () => {
    // 8-beat body fills the whole lane (bodyPx = canvas width), no loop → a single tile of the 2 triggered cells.
    const rec = recFor(mount(), "beat");
    expect(rec.rects.length).toBe(2); // one per cell in entries["drums.track"].preview.cells
    expect(rec.rects.every((r) => r.x >= 0 && r.x < rec.canvas.width && r.alpha === 1)).toBe(true);
  });

  it("culls the off-screen block's canvas draw and redraws only the newly-visible set on scroll", () => {
    // near: at 0 (left 0px). far: at 50 (left 1200px @ default 24px/beat) — with a 500px viewport
    // and 400px overscan the visible window is [-400, 900], so `far` sits well outside it.
    const SB_CULL = [`bpm 120`, `layer near = clip "vox.wav"`, `  at 0`, `layer far = clip "vox.wav"`, `  at 50`].join("\n") + "\n";
    installMock();
    const el = document.createElement("div");
    document.body.appendChild(el);
    const tl = mountTimeline(el, fakeStudio(SB_CULL), fakeAssets() as any);
    tl.render();                                                  // initial render: jsdom clientWidth=0 → treated as all-visible, draws both
    const scroller = el.querySelector(".tl-scroll") as HTMLElement;
    Object.defineProperty(scroller, "clientWidth", { value: 500, configurable: true }); // now a real, finite viewport
    const nearCanvas = el.querySelector('.tl-lane[data-lane="near"] canvas') as HTMLCanvasElement;
    const farCanvas = el.querySelector('.tl-lane[data-lane="far"] canvas') as HTMLCanvasElement;
    const drawCount = (c: HTMLCanvasElement): number => recorders.filter((r) => r.canvas === c).length;
    const nearBefore = drawCount(nearCanvas), farBefore = drawCount(farCanvas);
    // Force the rAF-coalesced scroll redraw to fire synchronously so the assertion doesn't depend on timers.
    const origRaf = globalThis.requestAnimationFrame;
    (globalThis as unknown as { requestAnimationFrame: (cb: FrameRequestCallback) => number }).requestAnimationFrame = (cb) => { cb(0); return 0; };
    try {
      scroller.dispatchEvent(new Event("scroll"));
    } finally {
      (globalThis as unknown as { requestAnimationFrame: typeof origRaf }).requestAnimationFrame = origRaf;
    }
    expect(drawCount(nearCanvas)).toBeGreaterThan(nearBefore); // in-viewport block redrawn
    expect(drawCount(farCanvas)).toBe(farBefore);              // off-screen block culled — no new draw call
  });
});

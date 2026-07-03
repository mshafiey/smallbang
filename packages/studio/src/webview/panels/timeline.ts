import { parseProject } from "smallbang";
import type { ProjectStudio } from "../../project/projectStudio";
import type { AssetStore } from "../../timeline/assetStore";
import { deriveTimelineModel, type TimelineModel, type TimelineLane, type TimelinePlacement } from "../../timeline/timelineModel";
import { movePlacement, deletePlacement, duplicatePlacement } from "../../timeline/placementGestures";
import { snapUnit } from "../../timeline/snap";
import { applyEdit, type Edit } from "../../edit/edits";

export interface TimelineAudition { muted: Set<string>; solo: Set<string> }
export interface TimelineOptions { onAudition?: (a: TimelineAudition) => void; onEdit?: (edit: Edit) => void }
export interface Timeline { render(): void; setPlayheadBeat(beat: number | null): void }

const LANE_H = 56, RULER_H = 22, MIN_PPB = 4, MAX_PPB = 200, ZOOM_STEP = 1.25;
// Browsers silently blank a canvas whose backing width exceeds ~32,767px; stay well under it. The
// block div keeps its true CSS width — only the canvas backing store is capped (drawBlocks reads
// canvas.width, so it never draws past the cap).
const MAX_CANVAS_PX = 8192;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mountTimeline(el: HTMLElement, studio: ProjectStudio, assets: AssetStore, opts: TimelineOptions = {}): Timeline {
  let pxPerBeat = 24;
  let playheadBeat: number | null = null;
  let lastModel: TimelineModel | null = null;
  const muted = new Set<string>(), solo = new Set<string>();
  let sel: { lane: string; idx: number } | null = null;
  // One gesture edit per text round-trip. The keydown handler computes edits from `lastModel`/`sel`,
  // which only refresh when the extension's debounced text re-push arrives and triggers render().
  // Until then the spans are stale, so a second edit computed against them corrupts text. Set on
  // post; released in render() ONLY once the text differs from `pendingText` (the text the pending
  // edit was computed against) — the round-trip render carries new text, whereas zoom / mute-solo /
  // ctrl-wheel / async asset-load renders reuse the same text and must keep the lock.
  let pendingEdit = false;
  let pendingText = "";
  el.classList.add("tl");
  el.tabIndex = 0;                                              // stable focus target: survives innerHTML rebuilds
                                                               // (a per-render `.tl-scroll[tabindex]` is destroyed
                                                               // by render(), dropping focus to <body> in a real browser)

  function currentModel(): TimelineModel | null {
    const { spec, errors } = parseProject(studio.text(), { source: true });
    if (!spec || errors.length) return lastModel;               // mid-typing: keep the last good view
    return (lastModel = deriveTimelineModel(spec, (rel, kind) => assets.get(rel, kind)));
  }

  function blockHTML(p: TimelinePlacement, m: TimelineModel, lane: TimelineLane, idx: number): string {
    const left = p.atBeat * pxPerBeat, width = Math.max(2, p.lengthBeats * pxPerBeat);
    const selected = sel != null && sel.lane === lane.name && sel.idx === idx;
    const cls = ["tl-block", lane.status === "loading" ? "shimmer" : "", lane.status === "missing" || lane.status === "error" ? "hatched" : "", p.loop ? "loop" : "", selected ? "sel" : ""].filter(Boolean).join(" ");
    const fadePx = p.fade ? Math.min(width, p.fade.seconds * (m.bpm / 60) * pxPerBeat) : 0;
    const fade = p.fade ? `<div class="tl-fade ${p.fade.dir}" style="width:${fadePx}px"></div>` : "";
    const gainStr = p.gainDb != null ? p.gainDb.toFixed(1).replace(/\.0$/, "") : "";
    const badge = p.gainDb != null ? `<span class="tl-gain">${gainStr}dB</span>` : "";
    const title = `${lane.file} · at ${p.atBeat}${p.loop ? " loop" : ""}${lane.status !== "ok" ? ` (${lane.status})` : ""}`;
    const canvasW = Math.min(MAX_CANVAS_PX, Math.ceil(width));
    return `<div class="${cls}" data-idx="${idx}" style="left:${left}px;width:${width}px;height:${LANE_H - 8}px" title="${esc(title)}"><canvas width="${canvasW}" height="${LANE_H - 8}"></canvas>${fade}${badge}</div>`;
  }

  function headHTML(l: TimelineLane, i: number, count: number): string {
    const on = (set: Set<string>): string => (set.has(l.name) ? " on" : "");
    return `<div class="tl-head" data-lane="${esc(l.name)}" style="height:${LANE_H}px">` +
      `<div class="tl-headrow"><b>${esc(l.name)}</b><span class="tag">${l.kind}</span>` +
      `<button class="tl-ms${on(muted)}" data-mute="${esc(l.name)}" title="mute">M</button>` +
      `<button class="tl-ms${on(solo)}" data-solo="${esc(l.name)}" title="solo">S</button>` +
      `<button data-up="${esc(l.name)}"${i === 0 ? " disabled" : ""}>↑</button><button data-down="${esc(l.name)}"${i === count - 1 ? " disabled" : ""}>↓</button><button data-rm="${esc(l.name)}">✕</button></div>` +
      `<div class="tl-headrow"><input type="range" min="-24" max="6" step="0.5" value="${l.gainDb}" data-gain="${esc(l.name)}" title="gain ${l.gainDb}dB">` +
      `<input type="range" class="panr" min="-1" max="1" step="0.05" value="${l.pan}" data-pan="${esc(l.name)}" title="pan ${l.pan}"></div></div>`;
  }

  function render(): void {
    // Release the gesture lock only when the text has actually changed since the edit was posted:
    // the debounced round-trip render carries the edited text (new model → safe to unlock), while
    // zoom / mute-solo / ctrl-wheel / async asset-load renders reuse the pre-edit text and must
    // keep the lock so a second gesture can't recompute against still-stale spans.
    if (pendingEdit && studio.text() !== pendingText) pendingEdit = false;
    const m = currentModel();
    // Null model = no prior good view (empty/unparseable from the start); zero lanes = a valid but
    // layerless project. Both show the empty state rather than a bare ruler. (A parse failure with a
    // prior good model keeps that model — currentModel returns lastModel — so the view is retained.)
    if (!m || m.lanes.length === 0) { el.innerHTML = `<div class="tl-empty">no layers yet — add one below</div>`; return; }
    // A Delete shrinks the lane's placement list; drop a now-dangling selection so it can't
    // re-target a different block (or emit against a stale index) on the next gesture.
    if (sel) {
      const selLane = m.lanes.find((l) => l.name === sel!.lane);
      if (!selLane || sel.idx >= selLane.placements.length) sel = null;
    }
    const scroller = el.querySelector(".tl-scroll") as HTMLElement | null;
    const keepScroll = scroller ? scroller.scrollLeft : 0;
    const contentBeats = Math.max(m.endBeat, 16) + 4;
    const W = Math.ceil(contentBeats * pxPerBeat);
    const bars: string[] = [];
    for (let b = 0; b < contentBeats; b += 4) bars.push(`<span class="tl-bartick" style="left:${b * pxPerBeat}px">${b / 4 + 1}</span>`);
    el.innerHTML =
      `<div class="tl-bar"><button data-zout title="zoom out">−</button><button data-zin title="zoom in">+</button><span class="tl-zoomlabel">${Math.round(pxPerBeat)} px/beat</span></div>` +
      `<div class="tl-main"><div class="tl-heads"><div class="tl-corner"></div>` +
      m.lanes.map((l, i) => headHTML(l, i, m.lanes.length)).join("") +
      `</div><div class="tl-scroll"><div class="tl-canvas" style="width:${W}px;height:${RULER_H + m.lanes.length * LANE_H}px">` +
      `<div class="tl-ruler" style="width:${W}px">${bars.join("")}</div>` +
      m.lanes.map((l) => `<div class="tl-lane" data-lane="${esc(l.name)}" style="height:${LANE_H}px">${l.placements.map((p, pi) => blockHTML(p, m, l, pi)).join("")}</div>`).join("") +
      `<div class="tl-playhead" ${playheadBeat == null ? "hidden" : ""} style="left:${(playheadBeat ?? 0) * pxPerBeat}px"></div>` +
      `</div></div></div>`;
    const sc = el.querySelector(".tl-scroll") as HTMLElement;
    sc.scrollLeft = keepScroll;
    drawBlocks(m);
  }

  // Guarded 2D-canvas render of each block's body. Clips draw a min/max waveform column-per-pixel;
  // note layers draw a dot grid. Loops (lengthBeats > bodyBeats) tile the first body's drawing at
  // globalAlpha 0.35 until the block end. Trim windows the clip's peak buckets to the trimmed slice
  // of the FULL body — the bucket range [startBeat/fullBodyBeats, endBeat/fullBodyBeats), where
  // fullBodyBeats = durationSec × bpm/60 (from the cached asset entry).
  function drawBlocks(m: TimelineModel): void {
    const laneEls = el.querySelectorAll<HTMLElement>(".tl-lane");
    m.lanes.forEach((lane, li) => {
      const laneEl = laneEls[li];
      if (!laneEl) return;
      const blockEls = laneEl.querySelectorAll<HTMLElement>(".tl-block");
      lane.placements.forEach((p, pi) => {
        const blockEl = blockEls[pi];
        if (!blockEl) return;
        const canvas = blockEl.querySelector("canvas") as HTMLCanvasElement | null;
        if (!canvas) return;
        let ctx: CanvasRenderingContext2D | null = null;
        try { ctx = canvas.getContext?.("2d") ?? null; } catch { ctx = null; } // headless: unavailable
        if (!ctx) return;
        const W = canvas.width, H = canvas.height;
        const bodyPx = Math.max(1, p.bodyBeats * pxPerBeat);

        if (lane.kind === "clip" && lane.peaks && lane.peaks.length >= 2) {
          const peaks = lane.peaks;
          const bucketCount = peaks.length / 2;
          const entry = assets.get(lane.file, lane.kind);
          const fullBodyBeats = entry.status === "ok" && entry.kind === "clip" && entry.durationSec > 0
            ? entry.durationSec * (m.bpm / 60) : p.bodyBeats;
          const startFrac = p.trim && fullBodyBeats > 0 ? p.trim.startBeat / fullBodyBeats : 0;
          const endFrac = p.trim && fullBodyBeats > 0 ? p.trim.endBeat / fullBodyBeats : 1;
          const span = endFrac - startFrac;
          const mid = H / 2, amp = H / 2 - 2;
          ctx.fillStyle = "rgba(150,190,255,0.9)";
          for (let x = 0; x < W; x++) {
            ctx.globalAlpha = x < bodyPx ? 1 : 0.35;              // loop tiles dim past the first body
            const frac = (x / bodyPx) % 1;
            let bucket = Math.floor((startFrac + frac * span) * bucketCount);
            if (bucket < 0) bucket = 0; else if (bucket >= bucketCount) bucket = bucketCount - 1;
            const mn = peaks[bucket * 2], mx = peaks[bucket * 2 + 1];
            const y1 = mid - mx * amp, y2 = mid - mn * amp;
            ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
          }
          ctx.globalAlpha = 1;
        } else if (lane.kind === "note" && lane.preview && lane.preview.rows.length && lane.preview.cols > 0) {
          const { rows, cols, cells } = lane.preview;
          // Trim squeezes the whole dot grid into the trim window (bodyPx spans the trimmed slice,
          // not the full track) — plan-literal behavior; Phase 3 revisit for a windowed dot grid.
          const cellW = bodyPx / cols;
          const rowH = (H - 8) / rows.length;
          const inset = 2;
          ctx.fillStyle = "rgba(120,230,140,0.9)";
          for (let ox = 0; ox < W; ox += bodyPx) {                // tile the grid for loops
            ctx.globalAlpha = ox < bodyPx ? 1 : 0.35;
            for (const [r, c] of cells) {
              const x = ox + c * cellW + inset;
              if (x >= W) continue;
              const y = 4 + r * rowH + inset;
              ctx.fillRect(x, y, Math.max(1, cellW - inset * 2), Math.max(1, rowH - inset * 2));
            }
          }
          ctx.globalAlpha = 1;
        }
      });
    });
  }

  el.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.gain) studio.setGain(t.dataset.gain, Number(t.value));
    else if (t.dataset.pan) studio.setPan(t.dataset.pan, Number(t.value));
  });
  el.addEventListener("click", (e) => {
    const blk = (e.target as HTMLElement).closest(".tl-block") as HTMLElement | null;
    if (blk) {                                                  // click a block → select it
      const laneName = (blk.closest(".tl-lane") as HTMLElement | null)?.dataset.lane;
      const idx = Number(blk.dataset.idx);
      if (laneName != null && Number.isFinite(idx)) {
        sel = { lane: laneName, idx }; render();
        el.focus();                                             // keep focus on the stable root so keydowns
                                                               // bubble to this listener after render() rebuilt the DOM
      }
      return;
    }
    const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!b) return;
    const zin = b.hasAttribute("data-zin"), zout = b.hasAttribute("data-zout");
    if (zin || zout) {                                          // valueless data-* → presence, not value
      pxPerBeat = Math.min(MAX_PPB, Math.max(MIN_PPB, pxPerBeat * (zin ? ZOOM_STEP : 1 / ZOOM_STEP)));
      render(); return;
    }
    const toggle = (set: Set<string>, name: string): void => { set.has(name) ? set.delete(name) : set.add(name); opts.onAudition?.({ muted, solo }); render(); };
    if (b.dataset.mute) toggle(muted, b.dataset.mute);
    else if (b.dataset.solo) toggle(solo, b.dataset.solo);
    else if (b.dataset.rm) studio.removeLayer(b.dataset.rm);
    else if (b.dataset.up || b.dataset.down) {
      const name = (b.dataset.up ?? b.dataset.down)!;
      const order = (lastModel?.lanes ?? []).map((l) => l.name);
      const i = order.indexOf(name); const j = b.dataset.up ? i - 1 : i + 1;
      if (i === -1 || j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      studio.reorderLayers(order);
    }
  });
  el.addEventListener("wheel", (e) => {
    if (!(e as WheelEvent).ctrlKey) return;
    e.preventDefault();
    pxPerBeat = Math.min(MAX_PPB, Math.max(MIN_PPB, pxPerBeat * ((e as WheelEvent).deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP)));
    render();
  }, { passive: false });
  // Keyboard editing on the selected placement. Gestures are suppressed while the studio has a
  // parse error: the model shown is the last good one, so its source spans are stale and would
  // write edits against the wrong offsets — never emit against a stale span.
  el.addEventListener("keydown", (e) => {
    const s = sel;
    if (!s || !lastModel || studio.hasError() || !opts.onEdit) return;
    // Focus scoping: the listener lives on the whole timeline element, so a bubbled keydown from a
    // lane-head control (gain/pan `<input type=range>`, M/S/reorder buttons) would otherwise move
    // the placement and preventDefault the control. Only the timeline surface drives gestures.
    const tgt = e.target as HTMLElement | null;
    if (tgt && /^(INPUT|BUTTON|SELECT|TEXTAREA)$/.test(tgt.tagName)) return;
    // Auto-repeat (held key) and rapid double-taps re-fire this handler before the debounced text
    // round-trip refreshes `lastModel`/`sel`, so each extra edit is computed against the SAME stale
    // spans and corrupts text (`at 10` → `at 100`) or cascades deletes. Block repeats outright and
    // lock further gestures until render() re-derives the model.
    if (e.repeat || pendingEdit) return;
    const lane = lastModel.lanes.find((l) => l.name === s.lane);
    const p = lane?.placements[s.idx];
    if (!lane || !p) return;
    const ctx = { lane, p, bpm: lastModel.bpm };
    const unit = snapUnit(pxPerBeat);
    let edit: Edit | null = null;
    let isDelete = false;
    if (e.key === "Delete" || e.key === "Backspace") { edit = deletePlacement(ctx); isDelete = true; }
    else if (e.key === "ArrowLeft") edit = movePlacement(ctx, Math.max(0, p.atBeat - unit));
    else if (e.key === "ArrowRight") edit = movePlacement(ctx, p.atBeat + unit);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") edit = duplicatePlacement(ctx, p.atBeat + p.lengthBeats);
    else return;
    e.preventDefault();
    if (!edit) return;                                          // null gesture (e.g. default-form): no post
    // A gesture that produces byte-identical text (e.g. ArrowLeft on a placement already at 0) must be
    // a true no-op: don't post, don't lock, don't drop `sel`. Otherwise a suppressed change event would
    // never round-trip and the lock would stick permanently.
    const curText = studio.text();
    if (applyEdit(curText, edit) === curText) return;
    // The selected placement is being deleted; drop `sel` now so a follow-up Delete can't re-target
    // the sibling that shifts into this index (render()'s clamp only fires when idx goes out of range).
    if (isDelete) sel = null;
    pendingEdit = true;                                         // one edit per round-trip; released in render()
    pendingText = curText;                                      // the text this edit was computed against
    opts.onEdit(edit);
  });

  return {
    render,
    setPlayheadBeat(beat) {
      playheadBeat = beat;
      const ph = el.querySelector(".tl-playhead") as HTMLElement | null;
      if (!ph) return;
      ph.hidden = beat == null;
      if (beat != null) ph.style.left = `${beat * pxPerBeat}px`;
    },
  };
}

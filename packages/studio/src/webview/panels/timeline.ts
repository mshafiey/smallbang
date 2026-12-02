import { parseProject } from "smallbang-sound-engine";
import type { ProjectStudio } from "../../project/projectStudio";
import type { AssetStore } from "../../timeline/assetStore";
import { deriveTimelineModel, type TimelineModel, type TimelineLane, type TimelinePlacement } from "../../timeline/timelineModel";
import { movePlacement, deletePlacement, duplicatePlacement, setTrim, insertLoop, removeLoop, setFade, formOf, fmtNum, MIN_TRIM_BEATS } from "../../timeline/placementGestures";
import { snapUnit, snapBeat } from "../../timeline/snap";
import { applyEdit, type Edit } from "../../edit/edits";
import { laneColor } from "./laneColor";
import { visibleBlock } from "./cull";

export interface TimelineAudition { muted: Set<string>; solo: Set<string> }
export interface TimelineOptions { onAudition?: (a: TimelineAudition) => void; onEdit?: (edit: Edit) => void; onSeek?: (beat: number) => void }
export interface Timeline { render(): void; setPlayheadBeat(beat: number | null): void }

const LANE_H = 56, RULER_H = 22, MIN_PPB = 4, MAX_PPB = 200, ZOOM_STEP = 1.25;
// Off-screen blocks skip their canvas draw entirely; widened by OVERSCAN px on each side so a small
// scroll doesn't flash in a blank block before the scroll-redraw catches up.
const OVERSCAN = 400;
// Browsers silently blank a canvas whose backing width exceeds ~32,767px; stay well under it. The
// block div keeps its true CSS width — only the canvas backing store is capped (drawBlocks reads
// canvas.width, so it never draws past the cap).
const MAX_CANVAS_PX = 8192;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mountTimeline(el: HTMLElement, studio: ProjectStudio, assets: AssetStore, opts: TimelineOptions = {}): Timeline {
  let pxPerBeat = 24;
  let playheadBeat: number | null = null;
  let lastModel: TimelineModel | null = null;
  let scrollRaf = 0;                                            // coalesces scroll-redraws to one per frame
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
  // Move/duplicate destination of the last posted gesture. Placements are sorted by atBeat, so a
  // reordering move leaves an index-based selection on a SIBLING after the round-trip; when the
  // unlock render arrives, re-target `sel` to the placement nearest this beat — but only while the
  // selection is still the exact object the gesture posted against (a click meanwhile wins).
  let pendingSelBeat: number | null = null;
  let pendingSelRef: { lane: string; idx: number } | null = null;
  // Watchdog: the lock normally releases when the extension's debounced (180ms) re-push lands. If
  // that round-trip never arrives (apply failed host-side, message dropped), a stuck lock would
  // permanently brick every gesture — fail open instead. Worst case a late re-push races a fresh
  // gesture computed on pre-push text; the extension's stale-span guard turns that into a no-op
  // apply + resync rather than corruption.
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  // In-flight pointer drag. pointer-move only mutates inline styles (preview); the ONE edit is
  // computed and posted on pointer-up. `moved` flips once travel exceeds the 4px click threshold.
  interface DragState {
    kind: "move" | "dup" | "trim-l" | "trim-r" | "fade-in" | "fade-out";
    lane: string; idx: number; startX: number; el: HTMLElement; origLeft: number; origWidth: number; moved: boolean;
  }
  let drag: DragState | null = null;
  let suppressClick = false;                                    // a drag's trailing click must not re-run selection
  el.classList.add("tl");
  console.log("[smallbang-timeline] editing build active (beatbox rec, ext 1.7.4)");
  // On-screen pipeline status (build stamp + edit round-trip state + last JS error): lets a user
  // report exactly what the panel is doing without opening developer tools.
  const IDLE_STATUS = "editing v1.7.4";
  let statusMsg = IDLE_STATUS;
  function setStatus(s: string): void {
    statusMsg = s;
    const sp = el.querySelector(".tl-status");
    if (sp) sp.textContent = s;
  }
  window.addEventListener("error", (e) => setStatus(`⚠ error: ${e.message}`));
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
    // Edge (trim/loop) and fade handles only where the gestures can emit: clip lanes with a real
    // source line (setTrim/insertLoop/setFade bail on note lanes and default-form placements).
    const editable = lane.kind === "clip" && formOf(lane, p) !== "default";
    // Narrow blocks (a beat or less at low zoom) would be nothing BUT handles — keep the trim
    // edges (they're the point of a short slice) and drop the fade dots to leave a grabbable body.
    const narrow = width < 30;
    const handles = editable
      ? `<div class="tl-eh l" title="trim start"></div><div class="tl-eh r" title="trim end / loop"></div>` +
        (narrow ? "" : `<div class="tl-fh in" title="fade in"></div><div class="tl-fh out" title="fade out"></div>`)
      : "";
    return `<div class="${cls}" data-idx="${idx}" style="left:${left}px;width:${width}px;height:${LANE_H - 8}px" title="${esc(title)}"><canvas width="${canvasW}" height="${LANE_H - 8}"></canvas>${fade}${badge}${handles}</div>`;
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
    const unlocked = pendingEdit && studio.text() !== pendingText;
    if (unlocked) { pendingEdit = false; clearTimeout(pendingTimer); console.log("[smallbang-timeline] round-trip landed, unlocked"); statusMsg = "✓ edit applied"; }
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
    // The round-trip after a move/dup re-sorts placements; follow the gesture to its destination
    // beat so the highlight (and the next keyboard nudge) stays on the block the user moved.
    if (unlocked) {
      if (pendingSelBeat != null && sel !== null && sel === pendingSelRef) {
        const selLane = m.lanes.find((l) => l.name === sel!.lane);
        if (selLane && selLane.placements.length > 0) {
          let best = 0;
          selLane.placements.forEach((pp, i) => {
            if (Math.abs(pp.atBeat - pendingSelBeat!) < Math.abs(selLane.placements[best].atBeat - pendingSelBeat!)) best = i;
          });
          sel = { lane: sel.lane, idx: best };
        }
      }
      pendingSelBeat = null;
      pendingSelRef = null;
    }
    const scroller = el.querySelector(".tl-scroll") as HTMLElement | null;
    const keepScroll = scroller ? scroller.scrollLeft : 0;
    const contentBeats = Math.max(m.endBeat, 16) + 4;
    const W = Math.ceil(contentBeats * pxPerBeat);
    const bars: string[] = [];
    for (let b = 0; b < contentBeats; b += 4) bars.push(`<span class="tl-bartick" style="left:${b * pxPerBeat}px">${b / 4 + 1}</span>`);
    el.innerHTML =
      `<div class="tl-bar"><button data-zout title="zoom out">−</button><button data-zin title="zoom in">+</button><span class="tl-zoomlabel">${Math.round(pxPerBeat)} px/beat</span><span class="tl-status">${esc(statusMsg)}</span></div>` +
      `<div class="tl-main"><div class="tl-heads"><div class="tl-corner"></div>` +
      m.lanes.map((l, i) => headHTML(l, i, m.lanes.length)).join("") +
      `</div><div class="tl-scroll"><div class="tl-canvas" style="width:${W}px;height:${RULER_H + m.lanes.length * LANE_H}px">` +
      `<div class="tl-ruler" style="width:${W}px">${bars.join("")}</div>` +
      m.lanes.map((l, li) => {
        const c = laneColor(li);
        return `<div class="tl-lane" data-lane="${esc(l.name)}" style="height:${LANE_H}px;--lane-h:${c.h};--lane-s:${c.s}%;--lane-l:${c.l}%">${l.placements.map((p, pi) => blockHTML(p, m, l, pi)).join("")}</div>`;
      }).join("") +
      `<div class="tl-playhead" ${playheadBeat == null ? "hidden" : ""} style="left:${(playheadBeat ?? 0) * pxPerBeat}px"></div>` +
      `<div class="tl-ghost" hidden></div>` +
      `</div></div></div>`;
    const sc = el.querySelector(".tl-scroll") as HTMLElement;
    sc.scrollLeft = keepScroll;
    // The scroll window moved; redraw with the (unchanged) last-good model. Deliberately NOT
    // currentModel() — that re-parses studio.text() and rebuilds the model on every scroll frame,
    // which is wasted work here since scrolling never changes the text. lastModel is already fresh
    // (this very render() just set it via currentModel() above).
    sc.addEventListener("scroll", () => {
      if (scrollRaf) return;
      scrollRaf = (globalThis.requestAnimationFrame ?? ((f: FrameRequestCallback) => setTimeout(() => f(0), 16)))(() => {
        scrollRaf = 0;
        if (lastModel) drawBlocks(lastModel);
      });
    }, { passive: true });
    drawBlocks(m);
  }

  // Guarded 2D-canvas render of each block's body. Clips draw a min/max waveform column-per-pixel;
  // note layers draw a dot grid. Loops (lengthBeats > bodyBeats) tile the first body's drawing at
  // globalAlpha 0.35 until the block end. Trim windows the clip's peak buckets to the trimmed slice
  // of the FULL body — the bucket range [startBeat/fullBodyBeats, endBeat/fullBodyBeats), where
  // fullBodyBeats = durationSec × bpm/60 (from the cached asset entry).
  function drawBlocks(m: TimelineModel): void {
    const scroller = el.querySelector(".tl-scroll") as HTMLElement | null;
    const scrollLeft = scroller?.scrollLeft ?? 0;
    const viewportW = scroller?.clientWidth ?? Infinity; // jsdom clientWidth=0 → treat as all-visible
    const vw = viewportW || Infinity;
    const laneEls = el.querySelectorAll<HTMLElement>(".tl-lane");
    m.lanes.forEach((lane, li) => {
      const laneEl = laneEls[li];
      if (!laneEl) return;
      // jsdom returns "" for custom props (no CSSOM cascade) — the fallbacks keep draw.test.ts green.
      const laneHue = getComputedStyle(laneEl).getPropertyValue("--lane-h").trim() || "205";
      const laneSat = getComputedStyle(laneEl).getPropertyValue("--lane-s").trim() || "70%";
      const blockEls = laneEl.querySelectorAll<HTMLElement>(".tl-block");
      lane.placements.forEach((p, pi) => {
        const blockEl = blockEls[pi];
        if (!blockEl) return;
        const left = parseFloat(blockEl.style.left) || 0, width = parseFloat(blockEl.style.width) || 0;
        if (!visibleBlock(left, width, scrollLeft, vw, OVERSCAN)) return; // off-screen: skip the draw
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
          ctx.fillStyle = `hsla(${laneHue},${laneSat},78%,0.9)`;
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

  // Single posting path for keyboard AND drag gestures. A gesture that produces byte-identical text
  // (e.g. ArrowLeft on a placement already at 0, or a snapped drag back onto its own beat) must be a
  // true no-op: don't post, don't lock, don't touch `sel` — otherwise a suppressed change event would
  // never round-trip and the lock would stick permanently. Returns whether the edit was posted.
  function postEdit(edit: Edit | null): boolean {
    if (!edit || !opts.onEdit) return false;
    // Enforce one in-flight edit at the choke point, not just at the entry checks: keydown and
    // pointerdown each test the lock on ENTRY, which misses the interleave where a drag starts
    // unlocked and a keyboard gesture posts mid-drag — the pointer-up commit was computed against
    // pre-edit line numbers and would land on the wrong (shifted) line after the first edit applies.
    if (pendingEdit) return false;
    const curText = studio.text();
    if (applyEdit(curText, edit) === curText) return false;
    pendingEdit = true;                                         // one edit per round-trip; released in render()
    pendingText = curText;                                      // the text this edit was computed against
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      if (!pendingEdit) return;
      console.log("[smallbang-timeline] edit round-trip timed out — unlocking (was the edit applied?)");
      setStatus("⚠ editor did not respond — unlocked");
      pendingEdit = false;
      render();
    }, 1500);
    console.log("[smallbang-timeline] posted edit", JSON.stringify(edit));
    setStatus("✎ waiting for editor…");
    opts.onEdit(edit);
    return true;
  }

  el.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.gain) studio.setGain(t.dataset.gain, Number(t.value));
    else if (t.dataset.pan) studio.setPan(t.dataset.pan, Number(t.value));
  });
  el.addEventListener("click", (e) => {
    // A click always trails pointer-up; when the pointer-up path already handled this gesture
    // (selection for sub-threshold drags, edit+selection for real ones) the trailing click must not
    // re-select/re-render/re-focus. One-shot flag, also cleared on the next tick.
    if (suppressClick) { suppressClick = false; return; }
    const ruler = (e.target as HTMLElement).closest(".tl-ruler") as HTMLElement | null;
    if (ruler) {                                                // click the ruler → seek / set start
      const rect = ruler.getBoundingClientRect();               // ruler spans the full beat width, so
      const raw = Math.max(0, (e.clientX - rect.left) / pxPerBeat); // scroll offset is already baked in
      const beat = e.altKey ? raw : snapBeat(raw, snapUnit(pxPerBeat));
      playheadBeat = beat;                                      // optimistic: the engine's pos feed
      const ph = el.querySelector(".tl-playhead") as HTMLElement | null; // overwrites within ~23ms
      if (ph) { ph.hidden = false; ph.style.left = `${beat * pxPerBeat}px`; }
      opts.onSeek?.(beat);
      return;
    }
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
    let targetBeat: number | null = null;                       // move/dup destination, for sel re-targeting
    if (e.key === "Delete" || e.key === "Backspace") { edit = deletePlacement(ctx); isDelete = true; }
    else if (e.key === "ArrowLeft") { targetBeat = Math.max(0, p.atBeat - unit); edit = movePlacement(ctx, targetBeat); }
    else if (e.key === "ArrowRight") { targetBeat = p.atBeat + unit; edit = movePlacement(ctx, targetBeat); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") { targetBeat = p.atBeat + p.lengthBeats; edit = duplicatePlacement(ctx, targetBeat); }
    else return;
    e.preventDefault();
    // Null gestures (e.g. default-form) and byte-identical no-ops post nothing and keep `sel`.
    if (!postEdit(edit)) return;
    // The selected placement is being deleted; drop `sel` now so a follow-up Delete can't re-target
    // the sibling that shifts into this index (render()'s clamp only fires when idx goes out of range).
    if (isDelete) sel = null;
    else if (targetBeat != null) { pendingSelBeat = targetBeat; pendingSelRef = sel; }
  });

  // ---- Pointer drags: body move / Alt-duplicate / trim & loop edges / fade handles. ----
  // Same stale-span rules as keydown: never START a drag against an erroring studio (the visible
  // model is the last good one — its spans are stale) or while an edit is pending its round-trip.
  el.addEventListener("pointerdown", (e) => {
    if (studio.hasError() || pendingEdit || !opts.onEdit) return; // click-select still works via the click handler
    const t = e.target as HTMLElement;
    const blockEl = t.closest(".tl-block") as HTMLElement | null;
    const laneName = (t.closest(".tl-lane") as HTMLElement | null)?.dataset.lane;
    if (!blockEl || laneName == null) return;
    // Alt read #1 (pointer-DOWN): an alt-STARTED body drag is a duplicate-drag. Independent of the
    // Alt read at pointer-up, which only controls snapping.
    const kind = t.classList.contains("tl-eh") ? (t.classList.contains("l") ? "trim-l" : "trim-r")
      : t.classList.contains("tl-fh") ? (t.classList.contains("in") ? "fade-in" : "fade-out")
      : e.altKey ? "dup" : "move";
    drag = {
      kind, lane: laneName, idx: Number(blockEl.dataset.idx), startX: e.clientX,
      el: blockEl, origLeft: parseFloat(blockEl.style.left), origWidth: parseFloat(blockEl.style.width), moved: false,
    };
    window.addEventListener("pointermove", onDragMove);
    window.addEventListener("pointerup", onDragUp);
    window.addEventListener("pointercancel", onDragCancel);
  });

  // A canceled pointer (browser gesture takeover, pointer released outside the window) never fires
  // pointerup — without this the drag state and preview styles dangle until the next pointerdown.
  // Discard the drag without committing anything; render() restores the true geometry.
  function onDragCancel(): void {
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragUp);
    window.removeEventListener("pointercancel", onDragCancel);
    if (drag) {
      drag = null;
      // The drag readout ("move → at 12" …) previewed a gesture that is now discarded — put the
      // status back so it doesn't keep implying an edit. A round-trip already in flight keeps its
      // truthful "waiting" message instead.
      setStatus(pendingEdit ? "✎ waiting for editor…" : IDLE_STATUS);
      const gh = el.querySelector(".tl-ghost") as HTMLElement | null; if (gh) gh.hidden = true;
      render();
    }
  }

  // NOTE: handlers read only clientX/altKey (MouseEvent fields) — jsdom has no PointerEvent, and the
  // tests dispatch plain MouseEvents under pointer-event names.
  function onDragMove(e: MouseEvent): void {
    const d = drag;
    if (!d) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 3) d.moved = true;                       // < 4px total travel = click
    // Live readout: show what this drag will write, so the gesture is legible before commit.
    // Mirrors the pointer-up math (snap for move/dup, clamps for trim, seconds for fades).
    const rl = lastModel?.lanes.find((l) => l.name === d.lane);
    const rp = rl?.placements[d.idx];
    if (d.moved && lastModel && rl && rp) {
      const dxBeats = dx / pxPerBeat;
      if (d.kind === "move" || d.kind === "dup") {
        setStatus(`${d.kind === "dup" ? "copy" : "move"} → at ${fmtNum(snapBeat(rp.atBeat + dxBeats, snapUnit(pxPerBeat)))}`);
      } else if (d.kind === "trim-l") {
        const end = rp.trim?.endBeat ?? rp.bodyBeats;
        setStatus(`trim start → ${fmtNum(Math.min(end - MIN_TRIM_BEATS, Math.max(0, (rp.trim?.startBeat ?? 0) + dxBeats)))}`);
      } else if (d.kind === "trim-r") {
        setStatus(`trim end → ${fmtNum(Math.max((rp.trim?.startBeat ?? 0) + MIN_TRIM_BEATS, (rp.trim?.endBeat ?? rp.bodyBeats) + dxBeats))}`);
      } else {
        const dir = d.kind === "fade-in" ? "in" : "out";
        const orig = rp.fade?.dir === dir ? rp.fade.seconds : 0;
        const dSec = dxBeats * (60 / lastModel.bpm) * (dir === "in" ? 1 : -1);
        setStatus(`fade ${dir} → ${Math.max(0, +(orig + dSec).toFixed(2))}s`);
      }
    }
    // A render mid-drag (async asset load) rebuilt the DOM and detached d.el; skip the preview —
    // pointer-up still commits correctly, it reads lastModel, never d.el.
    if (!d.el.isConnected) return;
    if (d.kind === "move" || d.kind === "dup") {
      d.el.style.left = `${d.origLeft + dx}px`;
      if (d.kind === "dup") d.el.style.opacity = "0.6";         // ghost: the original stays put on commit
    } else if (d.kind === "trim-r") {
      d.el.style.width = `${Math.max(2, d.origWidth + dx)}px`;
    } else if (d.kind === "trim-l") {
      // Trim-start cuts CONTENT, not position: the block stays anchored at its at-beat, so the
      // left-handle preview only narrows the width (counterintuitive but matches the text semantics).
      d.el.style.width = `${Math.max(2, d.origWidth - dx)}px`;
    }                                                           // fades: no geometry preview
    // Snapped-target ghost: shows the destination beat (post-snap for move/dup, clamped edge for
    // trim) before release, so the landing spot is visible while the dragged block itself just
    // follows the raw pointer. Fades have no spatial destination, so no ghost for those.
    const ghost = el.querySelector(".tl-ghost") as HTMLElement | null;
    if (ghost && d.moved && lastModel && rl && rp) {
      const dxBeats = dx / pxPerBeat;
      let gLeft: number | null = null, gWidth = rp.lengthBeats * pxPerBeat;
      if (d.kind === "move" || d.kind === "dup") {
        const tb = e.altKey ? Math.max(0, rp.atBeat + dxBeats) : snapBeat(rp.atBeat + dxBeats, snapUnit(pxPerBeat));
        gLeft = tb * pxPerBeat;
      } else if (d.kind === "trim-r") { gLeft = rp.atBeat * pxPerBeat; gWidth = Math.max(2, d.origWidth + dx); }
      else if (d.kind === "trim-l") { gLeft = rp.atBeat * pxPerBeat; gWidth = Math.max(2, d.origWidth - dx); }
      if (gLeft != null) {
        ghost.hidden = false;
        ghost.style.left = `${gLeft}px`; ghost.style.width = `${gWidth}px`;
        ghost.style.top = (d.el.parentElement as HTMLElement).offsetTop + 4 + "px";
        ghost.style.height = `${LANE_H - 8}px`;
      }
    }
  }

  function onDragUp(e: MouseEvent): void {
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragUp);
    window.removeEventListener("pointercancel", onDragCancel);
    const d = drag;
    drag = null;
    const gh = el.querySelector(".tl-ghost") as HTMLElement | null; if (gh) gh.hidden = true;
    if (!d) return;
    suppressClick = true;                                       // pointer-up owns this gesture end-to-end
    setTimeout(() => { suppressClick = false; }, 0);            // don't let the one-shot leak past this gesture
    const lane = lastModel?.lanes.find((l) => l.name === d.lane);
    const p = lane?.placements[d.idx];
    if (!lastModel || !lane || !p) { render(); return; }
    sel = { lane: d.lane, idx: d.idx };                         // dragging (or clicking) a block selects it
    if (!d.moved) { render(); el.focus(); return; }             // sub-threshold drag = click: select only
    const ctx = { lane, p, bpm: lastModel.bpm };
    const dxBeats = (e.clientX - d.startX) / pxPerBeat;
    const unit = snapUnit(pxPerBeat);
    // Alt read #2 (pointer-UP): disables grid snapping for the drop, whatever the drag kind.
    const noSnap = e.altKey;
    const snap = (b: number): number => (noSnap ? Math.max(0, b) : snapBeat(b, unit));
    let edit: Edit | null = null;
    let targetBeat: number | null = null;                       // move/dup destination, for sel re-targeting
    if (d.kind === "move") { targetBeat = snap(p.atBeat + dxBeats); edit = movePlacement(ctx, targetBeat); }
    else if (d.kind === "dup") { targetBeat = snap(p.atBeat + dxBeats); edit = duplicatePlacement(ctx, targetBeat); }
    else if (d.kind === "trim-l") {
      // setTrim is deliberately unguarded — the caller owns clamping. Clamp BOTH before and after
      // snapping so the snap can't re-create an inverted/degenerate window (start > end − MIN).
      const end = p.trim?.endBeat ?? p.bodyBeats;               // no trim yet → window ends at the body end
      const clampL = (b: number): number => Math.min(end - MIN_TRIM_BEATS, Math.max(0, b));
      edit = setTrim(ctx, clampL(snap(clampL((p.trim?.startBeat ?? 0) + dxBeats))), end);
    } else if (d.kind === "trim-r") {
      if (p.loop) {
        // Loop length isn't stored in text (it runs to the next placement or song end), so the right
        // edge of a looping block only supports pulling the cut-point back inside one body window,
        // which drops the `loop` flag. Growing it is a no-op — dxBeats must be leftward. Removal also
        // requires the STARTING length to already reach one full window: a loop gap-capped by an
        // adjacent placement can render shorter than one window (lengthBeats < winLen) without ever
        // visually repeating, so a small leftward nudge on it must not drop the loop flag — comparing
        // only the dragged length (lengthBeats + dxBeats) would incorrectly fire in that case.
        const winLen = (p.trim?.endBeat ?? p.bodyBeats) - (p.trim?.startBeat ?? 0);
        if (dxBeats < 0 && p.lengthBeats >= winLen && p.lengthBeats + dxBeats < winLen) edit = removeLoop(ctx);
      } else {
        // Bounds are in FULL-SOURCE beats: p.bodyBeats is the trim WINDOW length, so a trimmed
        // placement (start > 0) needs the real source length or shrinking would read as "past end".
        const entry = assets.get(lane.file, lane.kind);
        const fullBody = entry.status === "ok" && entry.kind === "clip" && entry.durationSec > 0
          ? entry.durationSec * (lastModel.bpm / 60)
          : (p.trim ? Math.max(p.trim.endBeat, p.bodyBeats) : p.bodyBeats);
        const start = p.trim?.startBeat ?? 0;
        const rawEnd = (p.trim?.endBeat ?? p.bodyBeats) + dxBeats;
        if (rawEnd > fullBody) edit = insertLoop(ctx);          // dragged past the source end → loop, trim untouched
        else {
          const clampR = (b: number): number => Math.max(start + MIN_TRIM_BEATS, Math.min(fullBody, b));
          edit = setTrim(ctx, start, clampR(snap(clampR(rawEnd))));
        }
      }
    } else {
      const dir = d.kind === "fade-in" ? "in" : "out";
      const orig = p.fade?.dir === dir ? p.fade.seconds : 0;
      // Fade-out grows leftward from the right edge — hence the sign flip. Fades never snap.
      const dSec = dxBeats * (60 / lastModel.bpm) * (dir === "in" ? 1 : -1);
      const maxSec = p.lengthBeats * (60 / lastModel.bpm);
      edit = setFade(ctx, dir, Math.min(maxSec, Math.max(0, +(orig + dSec).toFixed(4))));
    }
    render();                                                   // drop the preview styles; the edit lands via the round-trip
    el.focus();                                                 // keep keydowns flowing to the stable root
    const posted = postEdit(edit);
    if (posted && targetBeat != null) { pendingSelBeat = targetBeat; pendingSelRef = sel; }
    // Nothing posted (no-op gesture, byte-identical text, or the lock ate it): the drag readout
    // ("trim end → 5" …) would otherwise stay on screen forever, implying an edit that never
    // happened. Restore the truthful state — "waiting" if another edit is still in flight.
    if (!posted) setStatus(pendingEdit ? "✎ waiting for editor…" : IDLE_STATUS);
  }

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
